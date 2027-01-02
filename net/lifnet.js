// TCP proxy client - browser side, tunnels TCP over rpc_sock via lif_rg tcp_connect
import {Buffer, assert, version as util_version,
  is_node, url_http_to_ws, ewait, O, OA, OV,
} from '../util.js';
import {rpc_sock, rpc_websocket, sock_pair, rpc_sock_pipe} from '../rpc.js';
import etask from '../util/etask.js';
import EventEmitter, {once} from '../compat/events.js';
let D = 1;

let RETRY_MS = 1000;
let RETRY_REST_MS = 60000;
let uplink_default = 'wss://lifnet.net/.lif.net';
let do_conn_ping = false;

class Trunk_loopback extends EventEmitter {
  status = 'online';
  rpc;
  constructor(lifnet){
    super();
    this.lifnet = lifnet;
    let [a, b] = sock_pair();
    this.rpc = a;
    rpc_sock.listen(b, 'rconnect', async({msg, sock: c_sock})=>{
      let {method, params} = msg.params;
      let {fn, is_listen} = this.lifnet.method_fn[method]||{};
      if (!fn || !is_listen)
        return {error: 'no loopback listen '+method};
      let [svc_c, svc_s] = sock_pair();
      rpc_sock_pipe(c_sock, svc_c, {close: false});
      this.lifnet.base_methods(svc_s);
      let ret = await fn({msg: {method, params}, sock: svc_s});
      if (ret?.error)
        return ret;
      c_sock.on('close', ()=>svc_c.close());
      svc_c.on('close', ()=>c_sock.close());
      return ret;
    });
  }
  topic_get(topic){
    if (this.lifnet.pub_t[topic])
      return [this.lifnet.rg_id];
    return [];
  }
  async rcall(method, params){
    let {fn, is_listen} = this.lifnet.method_fn[method]||{};
    if (!fn)
      return {error: 'no method '+method};
    if (is_listen)
      return {error: 'listen not supported for rcall'};
    return await fn({params});
  }
}

// throw to {error: ...}
function T2E(fn){
  try {
    return fn();
  } catch(error){
    return {error};
  }
}

function T2E_et(fn){
  return etask(function*(){
    try {
      return yield fn();
    } catch(error){
      return {error};
    }
  });
}

class Trunk extends EventEmitter {
  status = 'offline';
  rpc;
  constructor(lifnet){
    super();
    this.lifnet = lifnet;
  }
  emit_status(status){
    if (this.status==status)
      return;
    this.status = status;
    this.emit('status', status);
  }
  _rpc_method_set(rpc, method){
    let {fn, is_listen} = this.lifnet.method_fn[method];
    assert(fn);
    if (is_listen){
      rpc_sock.listen(rpc, method, ({msg, sock})=>{
        this.lifnet.base_methods(sock);
        return fn({msg, sock});
      });
    } else
      rpc._method(method, fn);
  }
  _rpc_method_del(rpc, method){
    let {is_listen} = this.lifnet.method_fn[method];
    if (is_listen)
      rpc_sock.listen(rpc, method);
    else
      rpc._method(method);
  }
  async trunk_call(method, params){
    if (this.status!='online')
      return {error: 'offline'};
    return await this.rpc.call(method, params);
  }
  async topic_pub(topic, data){
    return await this.trunk_call('topic_pub', {topic, data});
  }
  async topic_unpub(topic){
    return await this.trunk_call('topic_unpub', {topic});
  }
  async topic_get(topic){
    let ret = await this.trunk_call('topic_get', {topic});
    if (ret.error)
      return [];
    return ret.addr||[];
  }
  close(){
    this.status = 'closed';
    this.rpc?.close();
    this.rpc = null;
  }
}

class Trunk_uplink extends Trunk {
  last = 0;
  et_connect;
  retry_ms = RETRY_MS;
  _sleep_et;
  constructor(lifnet, url){
    super(lifnet);
    this.url = url;
  }
  emit_status(status){
    if (this.status==status)
      return;
    console.log('lifnet trunk '+this.url+' '+status);
    super.emit_status(status);
  }
  start(){
    if (this.et_connect)
      return;
    this.et_connect = this._connect_loop();
    this.et_connect.on('finally', ()=>this.et_connect = null);
    this.on('close', ()=>this.et_connect.return({error: 'close'}));
    return this.et_connect;
  }
  _connect_single(){ return etask(function*(et){
    assert(!this.rpc);
    et.on('finally', ()=>{
      if (this.status=='closed')
        return;
      this.emit_status('offline');
      this.rpc?.close();
      this.rpc = null;
    });
    this.last = Date.now();
    D && console.log('lifnet trunk connect attempt '+this.url);
    let rpc = this.rpc = new rpc_websocket(
      {D: 1, pre: this.lifnet.client_name});
    rpc.on('error', err=>et.return(
      {error: 'lifnet trunk error '+this.url+' '+err}));
    rpc.on('close', ()=>et.return({error: 'closed'}));
    for (let method in this.lifnet.method_fn)
      this._rpc_method_set(rpc, method);
    let ret = yield T2E_et(()=>rpc.connect({url: this.url}));
    if (ret?.error)
      return ret;
    ret = yield rpc.call('version',
      {name: this.lifnet.client_name, version: this.lifnet.client_version});
    if (ret?.error)
      return {error: 'server version err: '+ret.error};
    this.lifnet.server_version = ret;
    ret = yield rpc.call('rg_id', {rg_id: this.lifnet.rg_id});
    if (ret?.error)
      return {error: 'rg_id err: '+ret.error};
    for (let topic in this.lifnet.pub_t){
      let t = this.lifnet.pub_t[topic];
      rpc.call('topic_pub', {topic, data: t.data});
    }
    this.emit_status('online');
    yield etask.wait();
   }.bind(this)); }
  _connect_loop(){ return etask(function*(et){
    for (;;){
      this.last = Date.now();
      yield this._connect_single();
      let delay = Math.max(this.last+this.retry_ms-Date.now(), 0);
      if (delay){
        this._sleep_et = etask.sleep(delay);
        yield this._sleep_et;
        this._sleep_et = null;
      }
    }
  }.bind(this)); }
  set_aggressive(v){
    this.retry_ms = v ? RETRY_MS : RETRY_REST_MS;
    if (v)
      this._sleep_et?.return();
  }
}

class Trunk_router extends Trunk {
  constructor(lifnet, rpc){
    super(lifnet);
    this.rpc = rpc;
  }
  async start(){
    if (this.status=='online')
      return;
    let ret = await this.rpc.call('rg_id', {rg_id: this.lifnet.rg_id});
    if (ret?.error)
      return console.error('trunk_router rg_id err: '+ret.error);
    for (let topic in this.lifnet.pub_t){
      let t = this.lifnet.pub_t[topic];
      this.rpc.call('topic_pub', {topic, data: t.data});
    }
    for (let method in this.lifnet.method_fn)
      this._rpc_method_set(this.rpc, method);
    this.emit_status('online');
  }
}

export class _Lifnet extends EventEmitter {
  method_fn = O();
  trunk_t = O();
  pub_t = O();
  rg_id = rg_id_get();
  client_name;
  client_version;
  server_version;
  error;
  status = 'offline';
  constructor({url, client_name, client_version}={}){
    super();
    this.client_name = client_name||'client';
    this.client_version = client_version||util_version;
    this.trunk_t.loopback = new Trunk_loopback(this);
    if (url)
      this.trunk_uplink_add(url);
    this.base_methods();
  }
  _status_update(){
    let prev = this.status;
    this.status = this._trunk_online() ? 'online' : 'offline';
    if (prev==this.status)
      return;
    this.emit('status', this.status);
    let aggressive = this.status=='offline';
    for (let t of this._ws_trunks()){
      if (t.status!='online')
        t.set_aggressive?.(aggressive);
    }
  }
  trunk_uplink_add(url){
    if (this.trunk_t[url])
      return;
    let trunk = new Trunk_uplink(this, url);
    this.trunk_t[url] = trunk;
    trunk.on('status', ()=>this._status_update());
    trunk.start();
  }
  trunk_add_router(rpc){
    if (this.trunk_t.local)
      return;
    let trunk = new Trunk_router(this, rpc);
    this.trunk_t.local = trunk;
    trunk.on('status', ()=>this._status_update());
    trunk.start();
  }
  _trunks_retry(){
    for (let t of this._ws_trunks())
      t.start();
  }
  _ws_trunks(){
    return OV(this.trunk_t).filter(t=>t instanceof Trunk);
  }
  _trunk_online(){
    return this._ws_trunks().find(t=>t.status=='online');
  }
  async trunk_connect(){
    if (this.status=='online')
      return {ok: true};
    let t = this._ws_trunks();
    if (!t.length){
      console.error('failed trunk_connect: no trunks defined');
      return {error: 'no trunks'};
    }
    this._trunks_retry();
    let status = await once(this, 'status');
    return status=='online' ? {ok: true} : {error: 'offline'};
  }
  base_methods(sock){
    let rpc = sock || this;
    rpc.method('ping', ()=>({pong: 1}));
    rpc.method('version',
      ()=>({name: this.client_name, version: this.client_version}));
  }
  close(){
    for (let trunk of OV(this.trunk_t)){
      if (trunk instanceof Trunk)
        trunk.close();
    }
  }
  connect(rg_id, method, params, D=1){
    let sock = new rpc_sock({D, pre: 'rg'+rg_id+':'+method});
    this.base_methods(sock);
    let wait = (async()=>{
      let trunk = rg_id==this.rg_id ? this.trunk_t.loopback
        : this._trunk_online();
      if (!trunk)
        return {error: 'no trunk online'};
      let ret = await sock.connect(trunk.rpc, 'rconnect',
        {rg_id, method, params});
      if (ret?.error){
        console.warn('failed connect', ret);
        return ret;
      }
      if (do_conn_ping){
        let ping = await sock._call('ping');
        if (ping.error || !ping.result.pong){
          console.warn('failed ping', ping);
          return {error: 'no pong'};
        }
      }
      return ret;
    })();
    return {sock, wait};
  }
  method(method, fn){
    this._method(method, !fn ? null : async({params})=>{
      return await fn(params);
    });
  }
  _method(method, fn){
    if (!fn){
      delete this.method_fn[method];
      for (let trunk of this._ws_trunks()){ // XXX what about loopback?
        if (trunk.rpc)
          trunk._rpc_method_del(trunk.rpc, method);
      }
      return;
    }
    this.method_fn[method] = {fn, is_listen: false};
    for (let trunk of this._ws_trunks()){ // XXX what about loopback
      if (trunk.rpc)
        trunk._rpc_method_set(trunk.rpc, method);
    }
  }
  async trunk_call(method, params){
    let trunk = this._trunk_online();
    if (!trunk)
      return {error: 'offline'};
    return await trunk.rpc.call(method, params);
  }
  async topic_get(topic){
    let addr = new Set();
    // XXX is it possible to merge loopback into _ws_trunks loop?
    for (let id of this.trunk_t.loopback.topic_get(topic))
      addr.add(id);
    for (let trunk of this._ws_trunks()){
      for (let id of await trunk.topic_get(topic))
        addr.add(id);
    }
    return {addr: [...addr]};
  }
  async topic_pub(topic, data){
    this.pub_t[topic] = {topic, data};
    for (let trunk of this._ws_trunks())
      await trunk.topic_pub(topic, data);
    return {};
  }
  async topic_unpub(topic){
    delete this.pub_t[topic];
    for (let trunk of this._ws_trunks())
      await trunk.topic_unpub(topic);
    return {};
  }
  async rcall(rg_id, method, params){
    if (rg_id==this.rg_id)
      return await this.trunk_t.loopback.rcall(method, params);
    return await this.trunk_call('rcall', {rg_id, method, params});
  }
  rpc_method_set(method){
    for (let trunk of this._ws_trunks()){
      if (trunk.rpc)
        trunk._rpc_method_set(trunk.rpc, method);
    }
  }
  rpc_method_del(method){
    for (let trunk of this._ws_trunks()){
      if (trunk.rpc)
        trunk._rpc_method_del(trunk.rpc, method);
    }
  }
  listen_close(method){
    this.rpc_method_del(method);
    delete this.method_fn[method];
  }
  listen(method, fn){
    if (!fn)
      return this.listen_close(method);
    assert(!this.method_fn[method], 'lifnet double listen('+method+')');
    this.method_fn[method] = {fn, is_listen: true};
    this.rpc_method_set(method);
  }
}

export class Lifnet extends EventEmitter {
  _;
  inited;
  constructor(_lifnet){
    super();
    this._ = _lifnet || new _Lifnet();
  }
  init(){
    if (this.inited)
      return this;
    this.inited = true;
    if (is_node){
      this._.trunk_uplink_add('ws://localhost:1842/.lif.net');
      0 && this._.trunk_uplink_add(uplink_default);
    } else {
      if (globalThis.$lif?.boot)
        this._.trunk_uplink_add(url_http_to_ws(location.origin+'/.lif.net'));
      else
        this._.trunk_uplink_add(uplink_default);
    }
    return this;
  }
  init_router(rpc){
    this.inited = true;
    this._.trunk_add_router(rpc);
  }
  listen_close(opt){
    this._.listen(opt.method);
    if (opt.topic)
      this._.topic_unpub(opt.topic);
  }
  set_opt(opt={}){
    if (opt.client_name)
      this._.client_name = opt.client_name;
    if (opt.uplink){
      let uplink = opt.uplink=='default' ? uplink_default : opt.uplink;
      this._.trunk_uplink_add(uplink);
    }
  }
  // An error has a code. ELIF_XXX: caused by LIF. Any other code
  // (ECONNREFUSED, ENOTFOUND...): the answer of the real network, given by a
  // server.
  // lifnet_connect is the equivalent of TCP connect('domain.com:80'),
  // where domain.com:80 is the server/potic, and it resolves to/ IPs/RGs,
  //and tries them one by one.
  connect(topic, params, opt={}){
    return etask(function*(et)
  {
    let timeout = 3000;
    if (opt.timeout!=null)
      timeout = opt.timeout;
    assert(typeof topic=='string', 'invalid topic '+topic);
    // XXX after all trunks fail, should not continue waiting 5 seconds
    et.alarm(timeout, ()=>et.return({error: 'timeout online',
      code: 'ELIF_OFFLINE'}));
    let ret = yield this.online({timeout});
    et.del_alarm();
    if (ret?.error)
      return {...ret, code: 'ELIF_OFFLINE'};
    et.alarm(timeout, ()=>et.return({error: 'timeout topic_get',
      code: 'ELIF_TOPIC'}));
    ret = yield this._.topic_get(topic);
    et.del_alarm();
    let addr = ret?.addr;
    if (!addr){
      return {error: 'lifnet error: failed get topic '+topic,
        code: 'ELIF_TOPIC'};
    }
    if (!addr.length){
      if (this._.status!='online')
        return {error: 'lifnet offline', code: 'ELIF_OFFLINE'};
      return {error: 'no '+topic+' servers online', code: 'ELIF_NO_SERVER'};
    }
    let rg, sock, _error, _code, res;
    let rg_addr = [];
    for (let id of addr){
      let _rg = g_rg[id] ||= {id};
      if (opt.rg_block?.(_rg))
        continue;
      rg_addr.push(_rg);
    }
    rg_addr.sort((a, b)=>(a.error_tm||0) - (b.error_tm||0));
    for (let _rg of rg_addr){
      let {sock: _sock, wait} = this._.connect(_rg.id, topic, params, opt.D);
      // opt.sock_init(sock): set the sock methods before the connect, for
      // a server that sends right after the connect
      opt.sock_init?.(_sock);
      wait = etask.wait_ext(wait);
      et.alarm(timeout, ()=>wait.return({error: 'timeout connect',
        code: 'ELIF_TIMEOUT'}));
      let _ret = yield wait;
      et.del_alarm();
      // the answer of the real network: the same from every server
      if (_ret?.error && _ret.code && !_ret.code.startsWith('ELIF_'))
        return {error: _ret.error, code: _ret.code};
      if (_ret?.error){
        console.log('failed connecting to '+_rg.id);
        _rg.error_tm = Date.now();
        _rg.error = _ret.error;
        _error = _ret.error;
        _code = _ret.code;
        continue;
      }
      sock = _sock;
      rg = _rg;
      ret = _ret;
      break;
    }
    if (!rg){
      return {error: 'no good '+topic+' servers online: '+_error,
        code: _code};
    }
    return {sock, rg, ret};
  }.bind(this)); }
  async online({timeout}={}){
    this.init();
    if (this._.status=='online')
      return;
    let wait = ewait();
    if (timeout){
      (async()=>{
        await etask.sleep(timeout);
        wait.return({error: 'lifnet connect timeout'});
      })();
    }
    wait_pipe(wait, this._.trunk_connect());
    return await wait;
  }
  listen(topic, fn){
    this.init();
    let opt = {};
    if (typeof topic=='string')
      opt = {topic, method: topic, auto_close: true};
    else {
      opt = {...topic};
      opt.method ??= opt.topic;
      opt.auto_close ??= true;
    }
    if (!fn)
      return this.listen_close(topic);
    this._.listen(opt.method, fn);
    if (opt.topic)
      this._.topic_pub(opt.topic, opt.data);
    return {close: ()=>this.listen_close(opt)};
  }
  async call(topic, params){
    this.init();
    let {sock, ret, error} = await this.connect(topic, params);
    sock?.close();
    return {ret, error};
  }
}

let g_rg = O();
let g_rg_id = ''+Math.floor(Math.random()*1000000000);
export function rg_id_get(){
  return g_rg_id;
}
export const lifnet = new Lifnet();

async function wait_pipe(wait, wait_val){
  try {
    wait.return(await wait_val);
  } catch(err){
    wait.throw(err);
  }
}

