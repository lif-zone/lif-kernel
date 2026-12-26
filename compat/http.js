// NodeJS HTTP client over lifnet http/out. The out node makes the
// connection, including TLS for https. It sees the headers and the body.
import stream from 'stream';
import {http_connect, tcpip_opt} from '../net/tcpip.js';

export class IncomingMessage extends stream.Readable {
  constructor(req, {status, status_text, headers}){
    super();
    this.req = req;
    this.statusCode = status;
    this.statusMessage = status_text;
    this.headers = headers;
    this.url = req.url;
    this.method = req.method;
    this.complete = false;
  }
  _read(){}
  _destroy(err, cb){
    if (!this.complete)
      this.req.destroy();
    cb(err);
  }
}

function options(input, opt, protocol){
  if (typeof input=='string' || input instanceof URL){
    let u = new URL(input);
    opt = {protocol: u.protocol, hostname: u.hostname, port: u.port,
      path: u.pathname+u.search, auth: u.username||u.password, ...opt};
  } else
    opt = {...input, ...opt};
  if (opt.protocol && opt.protocol!=protocol)
    throw TypeError('expected '+protocol+', got '+opt.protocol);
  if (protocol=='https:' && (opt.secure ?? tcpip_opt.secure))
    throw Error('http/out does not support end-to-end TLS');
  if (opt.auth)
    throw Error('credentials are not supported over http/out');
  return opt;
}

export class ClientRequest extends stream.Writable {
  constructor(input, opt, cb, protocol='http:'){
    super({autoDestroy: false});
    if (typeof opt=='function')
      [opt, cb] = [undefined, opt];
    opt = options(input, opt, protocol);
    this.protocol = protocol;
    this.host = opt.hostname||opt.host||'localhost';
    this.path = opt.path||'/';
    this.method = (opt.method||'GET').toUpperCase();
    let port = opt.port || opt.defaultPort;
    let u = new URL(protocol+'//'+this.host+(port ? ':'+port : ''));
    if (!this.path.startsWith('/'))
      throw TypeError('expected an absolute path');
    this.url = u.origin+this.path;
    this.headersSent = false;
    this.aborted = false;
    this._headers = Object.create(null);
    this.setHeader('host', u.host);
    for (let [name, value] of Object.entries(opt.headers||{}))
      this.setHeader(name, value);
    if (cb)
      this.once('response', cb);
    if (opt.timeout)
      this.setTimeout(opt.timeout);
  }
  setHeader(name, value){
    if (this.headersSent)
      throw Error('headers already sent');
    name = name.toLowerCase();
    if (['authorization', 'proxy-authorization', 'cookie'].includes(name))
      throw Error('credentials are not supported over http/out');
    this._headers[name] = value;
    return this;
  }
  getHeader(name){ return this._headers[name.toLowerCase()]; }
  getHeaders(){ return {...this._headers}; }
  getHeaderNames(){ return Object.keys(this._headers); }
  hasHeader(name){ return this.getHeader(name)!==undefined; }
  removeHeader(name){
    if (this.headersSent)
      throw Error('headers already sent');
    delete this._headers[name.toLowerCase()];
  }
  setTimeout(ms, cb){
    if (cb)
      this.once('timeout', cb);
    this._timeout = ms;
    this._touch();
    return this;
  }
  _touch(){
    clearTimeout(this._timer);
    if (this._timeout && !this.destroyed){
      this._timer = setTimeout(()=>this.emit('timeout'), this._timeout);
    }
  }
  flushHeaders(){
    if (this.headersSent || this.destroyed)
      return;
    this.headersSent = true;
    this._opening = this._open();
  }
  async _open(){
    let {url, method} = this;
    let headers = this.getHeaders();
    // In browser builds clients such as simple-get omit their decoder.
    headers['accept-encoding'] = 'identity';
    let conn = await http_connect({url, method, headers}, {
      response: info=>{
        if (this.destroyed)
          return;
        this._touch();
        this.res = new IncomingMessage(this, info);
        this.emit('response', this.res);
      },
      data: bytes=>{
        if (this.destroyed)
          return;
        if (!this.res)
          return void this.destroy(Error('data before HTTP response'));
        this._touch();
        this.res.push(bytes);
      },
      end: err=>{
        if (this.destroyed)
          return;
        if (err || !this.res)
          return void this.destroy(err||Error('no HTTP response'));
        this.res.complete = true;
        this.res.push(null);
        this.destroy();
      },
    });
    if (conn.error)
      this.destroy(Object.assign(Error(conn.error), {code: conn.code}));
    else if (this.destroyed)
      conn.close();
    else
      this._conn = conn;
  }
  async _send(chunk, cb){
    try {
      this.flushHeaders();
      await this._opening;
      if (!this.destroyed){
        this._touch();
        if (chunk==null)
          this._conn.end();
        else
          this._conn.write(chunk);
      }
    } catch(err){
      return cb(err);
    }
    cb();
  }
  _write(chunk, encoding, cb){ this._send(chunk, cb); }
  _final(cb){ this._send(null, cb); }
  abort(){
    if (this.destroyed)
      return;
    this.aborted = true;
    this.emit('abort');
    this.destroy();
  }
  _destroy(err, cb){
    clearTimeout(this._timer);
    this._conn?.close();
    if (this.res && !this.res.complete)
      this.res.destroy(err);
    cb(err);
  }
}

export function request(input, opt, cb){
  return new ClientRequest(input, opt, cb);
}

export function get(input, opt, cb){
  let req = request(input, opt, cb);
  req.end();
  return req;
}

export default {request, get, ClientRequest, IncomingMessage};
