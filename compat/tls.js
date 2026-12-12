// the tls module of nodejs, for the browser: TLS sockets over lif-net, on
// net/tcpip.js. The TLS is made by the out node, or here in the browser
// (opt.secure of tcp_sock).
import EventEmitter from './events.js';
import {tcp_sock} from '../net/tcpip.js';

const events = ['connect', 'secureConnect', 'data', 'end', 'error', 'close',
  'timeout'];
const methods = ['write', 'end', 'destroy', 'pause', 'resume', 'setTimeout',
  'setEncoding', 'setKeepAlive', 'setNoDelay', 'ref', 'unref'];

// new TLSSocket(socket, {rejectUnauthorized, servername}): socket is a
// net.Socket that is not connected yet. The TLSSocket is the one that is
// connected, read, written and listened to.
// new TLSSocket(opt): with a socket of its own.
export class TLSSocket extends EventEmitter {
  constructor(socket, opt){
    super();
    if (!(socket instanceof tcp_sock)){
      opt = socket;
      socket = new tcp_sock();
    }
    opt ||= {};
    this.socket = socket;
    this.encrypted = true;
    socket.opt.tls = true;
    for (let name of ['rejectUnauthorized', 'servername', 'timeout',
      'secure'])
    {
      if (opt[name]!==undefined)
        socket.opt[name] = opt[name];
    }
    for (let event of events)
      socket.on(event, (...args)=>this.emit(event, ...args));
    for (let method of methods){
      this[method] = (...args)=>{
        socket[method](...args);
        return this;
      };
    }
  }
  emit(event, ...args){
    if (event=='error' && !this.listenerCount('error'))
      return false;
    return super.emit(event, ...args);
  }
  connect(...args){
    this.socket.connect(...args);
    return this;
  }
  get remoteAddress(){ return this.socket.remoteAddress; }
  get remotePort(){ return this.socket.remotePort; }
  get connecting(){ return this.socket.connecting; }
  get destroyed(){ return this.socket.destroyed; }
  get authorized(){ return this.socket.opt.rejectUnauthorized!==false; }
  get bytesRead(){ return this.socket.bytesRead; }
  get bytesWritten(){ return this.socket.bytesWritten; }
  getPeerCertificate(){ return {}; }
}

// tls.connect({port, host, rejectUnauthorized}, cb)
// tls.connect(port, host, {rejectUnauthorized}, cb)
// cb is called on 'secureConnect'
export function connect(port, host, opt, cb){
  if (typeof port=='object'){
    cb = host;
    opt = port;
    ({port, host} = opt);
  } else {
    if (typeof host!='string')
      [host, opt, cb] = [undefined, host, opt];
    if (typeof opt=='function')
      [opt, cb] = [{}, opt];
  }
  let sock = new TLSSocket(opt?.socket, opt);
  if (cb)
    sock.once('secureConnect', cb);
  return sock.connect(port, host);
}

export function createServer(){
  throw Error('tls.createServer is not supported in the browser');
}

export default {TLSSocket, connect, createServer};
