// LICENSE_CODE JPL util.js
let util_version = '2026.8.23';
export const dna = 'DNAINDIVIDUALTRANSPARENTEFFECTIVEIMMEDIATEAUTONOMOUSINCREMENTALRESPONSIBLEACTIONTRUTHFUL';
export const version = util_version;
export const is_node = globalThis.process?.versions?.node!==undefined;
let D = 0; // Debug
let in_test = 0;

// Promise with return() and throw()
export function ewait(ms, msg){
  let slow;
  if (ms)
    slow = eslow(ms, msg);
  let _return, _throw;
  let promise = new Promise((resolve, reject)=>{
    _return = ret=>{ slow?.end(); resolve(ret); return ret; };
    _throw = err=>{ slow?.end(); reject(err); return err; };
  });
  promise.return = _return;
  promise.throw = _throw;
  promise.catch(err=>{}); // catch un-waited wait() objects. avoid Uncaught in promise
  return promise;
}
export function esleep(ms){
  let p = ewait();
  let id = setTimeout(()=>p.return(), ms);
  p.finally(()=>clearTimeout(id));
  return p;
}

// negative ms is forced esleep even if disabled
export function eslow(ms, msg){
  let enable; // = 1 to enable, or = 0 just to trace active tasks, no print
  if (enable==undefined && !ms?.force)
    return {end: ()=>{}};
  if (typeof ms=='object'){
    enable ||= ms.force;
    msg = ms.msg;
    ms = ms.ms;
  }
  eslow.seq ||= 0;
  let seq = eslow.seq++;
  let done, timeout, at_end;
  if (typeof ms!='number'){
    msg = ms;
    ms = 1000;
  }
  if (!Array.isArray(msg))
    msg = [msg];
  let p = (async()=>{
    await esleep(ms);
    timeout = true;
    if (!done)
      enable && console.warn('slow('+seq+') '+ms, ...msg, p.err);
  })();
  eslow.set.add(p);
  p.now = Date.now();
  p.stack = 0 && Error('stack'),
  p.end = ()=>{
    if (at_end)
      return;
    at_end = Date.now();
    eslow.set.delete(p);
    if (timeout && !done)
      enable && console.warn('slow completed '+(Date.now()-p.now)+'>'+ms, ...msg);
    done = true;
  };
  p.print = ()=>console.log('slow('+seq+') '+(done?'completed ':'')+ms
    +' passed '+((at_end||Date.now())-p.now), ...msg);
  return p;
}

eslow.set = new Set();
eslow.print = ()=>{
  console.log('eslow print');
  for (let p of eslow.set)
    p.print();
};
if (globalThis.$lif)
  globalThis.$lif.eslow = eslow;

export function Promise_stuck_init(){
  const pendingMap = new Map();
  const origThen = Promise.prototype.then;
  // Track stack trace at the moment each promise is chained/awaited
  Promise.prototype.then = function(...args) {
    const err = new Error();
    pendingMap.set(this, {stack: err.stack, time: Date.now()});
    const onFinally = ()=>pendingMap.delete(this);
    origThen.call(this, onFinally, onFinally);
    return origThen.apply(this, args);
  };
  // Expose a helper to show only promises that have been pending for > 3 seconds
  window.Promise_stuck = ()=>{
    const now = Date.now();
    console.log(`Found ${pendingMap.size} pending operations:`);
    for (const [p, info] of pendingMap.entries()){
      if (now - info.time > 2000){
        // Filter out native browser extensions and node_modules if needed
        console.warn("STUCK PROMISE (>2s):", p);
        console.log(info.stack);
      }
    }
  };
}
if (globalThis.$lif)
  globalThis.$lif.Promise_stuck_init = Promise_stuck_init;

let once_obj = {};
let once_set = new Set();
export function Donce(once, fn){
  if (typeof once=='object'){
    if (!once_set.has(once)){
      once_set.add(once);
      return void fn();
    }
  } else if (typeof once=='string'){
    if (!once_obj[once]){
      once_obj[once] = true;
      return void fn();
    }
  } else if (once===true || once===1)
    return void fn();
  else if (once==false || once===0);
  else
    console.error('invalid once', once);
}

// shortcuts
export function OE(o){ return o ? Object.entries(o) : []; }
export const OA = Object.assign;
export const OV = Object.values;
export function json(obj){ return JSON.stringify(obj); }
export function json_cp(obj){
  return JSON.parse(JSON.stringify(obj===undefined ? null : obj));
}
export const SEC = {SEC: 1, MIN: 60, HOUR: 60*60,
  DAY: 24*60*60, WEEK: 8*24*60*60, MONTH: 30*24*60*60, YEAR: 365*24*60*60,
};
export const MS = {SEC: 1000, MIN: 60*1000, HOUR: 60*60*1000,
  DAY: 24*60*60*1000, WEEK: 8*24*60*60*1000, MONTH: 30*24*60*60*1000,
  YEAR: 365*24*60*60*1000,
};
export function date_time(){
  return Math.floor(Date.now()/1000);
}

// throw Error -> undefined
export function Tf(fn, throw_val){
  return function(){
    try {
      return fn(...arguments);
    } catch(err){
      return typeof throw_val=='function' ? throw_val() : throw_val;
    }
  };
}
// try and catch to value
export function T(fn, throw_val){
  try {
    return fn();
  } catch(err){
    return typeof throw_val=='function' ? throw_val() : throw_val;
  }
}
export const _try = T;

// event (await) try and catch to value
export async function E_try(try_fn, throw_val){
  try {
    let res = await try_fn();
    return res;
  } catch(err){
    return typeof throw_val=='function' ? await throw_val(err) : throw_val; 
  }
}

// undefined -> throw Error
export function TUf(fn){
  return function(){
    let v = fn(...arguments);
    if (v===undefined)
      throw Error('failed '+fn.name);
    return v;
  };
}
export function TU(fn){
  let v = fn();
  if (v===undefined)
    throw Error('failed '+fn.name);
  return v;
}
export const _throw = TU;

// catch critical error
export function CE(err){
  if (err instanceof TypeError || err instanceof RangeError){
    console.error(err);
    debugger; // eslint-disable-line no-debugger
  }
  return err;
}

// Catch Error Assert/Critical Error Assert: log error, assert critical
export function CEL(err){
  console.error(err);
  if (err instanceof TypeError || err instanceof RangeError)
    debugger; // eslint-disable-line no-debugger
  return err;
}

// str.js
export const str = {};
str.split_ws = s=>s.split(/\s+/).filter(s=>s);
str.es6_str = args=>{
  var parts = args[0], s = '';
  if (!Array.isArray(parts))
    return parts;
  s += parts[0];
  for (var i = 1; i<parts.length; i++){
    s += args[i];
    s += parts[i];
  }
  return s;
};
str.qw = function(s){
  return str.split_ws(!Array.isArray(s) ? s : str.es6_str(arguments));
};
export function arr_find(a, find){
  if (!Array.isArray(a))
    return find(a);
  let v;
  for (let i=0; i<a.length; i++){
    if (v = find(a[i]))
      return v;
  }
}
export function arr_find_deep(a, find){
  if (!Array.isArray(a))
    return find(a);
  let v;
  for (let i=0; i<a.length; i++){
    if (v = arr_find_deep(a[i], find))
      return v;
  }
}
str.starts = (s, ..._start)=>arr_find_deep(_start, start=>{
  let v;
  if (typeof start=='string'){
    if (s.startsWith(start))
      return {start, rest: s.slice(start.length)};
    return;
  }
  if (start instanceof RegExp){
    if ((v=s.match(start)) && v.index==0)
      return {start: v[0], rest: s.slice(v[0].length)};
    return;
  }
  throw Error('invalid str.starts type');
});
str.ends = (s, ..._end)=>arr_find_deep(_end, end=>{
  if (s.endsWith(end))
    return {end, rest: s.slice(0, s.length-end.length)};
});
str.is = (s, ..._is)=>arr_find_deep(_is, is=>s==is)||false;
str.splice = (s, at, len, add)=>s.slice(0, at)+add+s.slice(at+len);
str.diff_pos = (s1, s2)=>{
  if (s1==s2)
    return;
  let i;
  for (i=0; i<s1.length && s1[i]==s2[i]; i++);
  return i;
};

// assert.js
export function assert(ok, ...msg){
  if (ok)
    return;
  console.error('assert FAIL:', ...msg);
  debugger; // eslint-disable-line no-debugger
  throw Error('assert FAIL');
}
export function assert_eq(exp, res){
  assert(exp===res, 'exp', exp, 'got', res);
}
assert.eq = assert_eq;
export function assert_obj(exp, res){
  if (exp===res)
    return;
  if (typeof exp=='object'){
    assert(typeof res=='object', 'exp', exp, 'res', res);
    if (!exp || !res)
      return assert_eq(exp, res);
    for (let i in exp)
      assert_obj(exp[i], res[i]);
    for (let i in res)
      assert_obj(exp[i], res[i]);
    return;
  }
  assert(0, 'exp', exp, 'res', res);
}
assert.obj = assert_obj;
export function assert_obj_f(exp, res){
  if (exp===res)
    return;
  if (typeof exp=='object'){
    assert(typeof res=='object', 'exp', exp, 'res', res);
    for (let i in exp)
      assert_obj_f(exp[i], res[i]);
    return;
  }
  assert(0, 'exp', exp, 'res', res);
}
assert.obj_f = assert_obj_f;
export function assert_run(run){
  try {
    return run();
  } catch(e){
    assert(0, 'run failed: '+e);
  }
}
assert.run = assert_run;
export function assert_run_ab(a, b, test){
  let _a = T(a, {got_throw: 1});
  let _b = T(b, {got_throw: 1});
  assert(!!_a.got_throw==!!_b.got_throw,
    _a.got_throw ? 'a throws, and b does not' : 'b throws, and a does not');
  let ok = assert_run(()=>test(_a, _b));
  assert(ok, 'a and b dont match');
  return {a: _a, b: _b};
}
assert.run_ab = assert_run_ab;
export function assert_te(fn){
  try {
    fn();
  } catch(err){
    return;
  }
  assert(0, 'didnt throw');
}
assert.te = assert_te;

// micro Buffer implementation, for sha256.js/sha256lif.js
export const Buffer = is_node ? globalThis.Buffer :
class Buffer extends Uint8Array {
  copy(dst, dst_off, src_off, src_end){
    dst.set(this.subarray(src_off, src_end), dst_off);
  }
  static alloc(sz){ return new Buffer(sz); }
  // as of nodejs: an ArrayBuffer is wrapped (no copy), a Uint8Array is copied
  static from(v){ return new Buffer(v); }
  static isBuffer(b){ return b instanceof Buffer || b instanceof Uint8Array; }
};

function assert_log(cond, msg){
  if (cond)
    return;
  console.error(msg);
  let err = Error(msg);
  err.logged = true;
  throw err;
}

const utf8_enc = new TextEncoder('utf-8');
export function str_to_buf(buf){
  if (buf instanceof ArrayBuffer)
    return buf;
  if (ArrayBuffer.isView(buf))
    return buf.buffer;
  if (typeof buf=='string')
    return utf8_enc.encode(buf).buffer;
  throw Error('str_to_buf: invalid buf type');
}
const utf8_dec = new TextDecoder('utf-8');
export function buf_to_str(buf, type){
  if (!type)
    return buf;
  if (type=='string')
    return utf8_dec.decode(buf);
  throw Error('buf_to_str: invalid type');
}

// a text as one line, not long: for a log, for a status text
export function text_line(text){
  return (text||'').replace(/\s+/g, ' ').trim().slice(0, 200);
}

// the response of an error: status 500, with the error as its text
export function response_500(error){
  error = ''+error;
  return new Response(error, {status: 500, statusText: text_line(error)});
}

export function path_ext(path){
  return path.match(/\.[^./]*$/)?.[0];
}
export function _path_ext(path){
  return path.match(/\.([^./]*)$/)?.[1];
}
// 'a/b.js' -> {path: 'a/b', ext: '.js'}
export function path_ext_split(path){
  let ext = path_ext(path)||'';
  return {path: path.slice(0, -ext.length||undefined), ext};
}
export function path_file(path){
  return path.match(/(^.*\/)?([^/]*)$/)?.[2]||'';
}
export function path_dir(path){
  return path.match(/(^.*\/)?([^/]*)$/)?.[1]||'';
}
export function path_is_dir(path){
  return !!(path && str.ends('/'+path, '/', '/.', '/..'));
}
export function path_join(...path){
  let p = path[0];
  for (let i=1; i<path.length; i++){
    let add = path[i];
    p += (p.endsWith('/') ? '' : '/')+(add[0]=='/' ? add.slice(1) : add);
  }
  return p;
}
export function path_dots(path){
  let _path = path.split('/');
  let r = [];
  let is_root = _path[0]=='';
  let is_dir = str.is(_path.at(-1)||'', '', '.', '..');
  for (let i=0; i<_path.length; i++){
    let p = _path[i];
    if (p=='.' || p=='')
      continue;
    if (p=='..'){
      r.pop();
      continue;
    }
    r.push(p);
  }
  let to = r.join('/');
  if (is_root)
    to = '/'+to;
  if (is_dir && to && !to.endsWith('/'))
    to += '/';
  if (!to)
    return './';
  return to;
}
export function path_starts(path, ..._start){
  return arr_find(_start, start=>{
    let v;
    if (!(v=str.starts(path, start)))
      return;
    if (!v.rest || v.rest[0]=='/' || start.endsWith('/'))
      return v;
  });
}

export function uri_enc(path){
  return encodeURIComponent(path)
  .replaceAll('%20', ' ').replaceAll('%2F', '/');
}
export function uri_dec(uri){
  return decodeURIComponent(uri);
}

const esc_regex = s=>s.replace(/[[\]{}()*+?.\\^$|\/]/g, '\\$&');

export function match_glob_to_regex_str(glob){
  return '^(?:'
  +glob.replace(/(\?|\*\*\/|\*\*|\*)|([^?*]+)/g,
    m=>m=='?' ? '[^/]' : m=='**/' ? '(?:(.*)/)?' :
      m=='**' ? '(.*)' : m=='*' ? '([^/]*)' : esc_regex(m))
  +')$';
}
export function match_glob_to_regex(glob){
  return new RegExp(match_glob_to_regex_str(glob));
}
export function match_glob(glob, value){
  return match_glob_to_regex(glob).test(value);
}
export function qs_enc(q){
  if (!(q instanceof URLSearchParams))
    q = new URLSearchParams(q);
  let _q = (''+q)
  .replaceAll('%2F', '/').replaceAll('%40', '@').replaceAll('%3A', ':')
  .replaceAll('%2C', ',').replaceAll('=&', '&').replaceAll(/=$/g, '');
  return _q ? '?'+_q : '';
}
export function qs_append(url, q){
  let _q = typeof q=='string' ? q : qs_enc(q);
  if (!_q)
    return url;
  if (_q[0]=='?')
    _q = _q.slice(1);
  return url+(!url.includes('?') ? '?' : !url.endsWith('?') ? '&' : '')+_q;
}
export function qs_trim(url){
  let u = url.split('?');
  return u[0];
}

export function qs_split(url){
  let i = url.indexOf('?');
  if (i<0)
    return {url, qs: ''};
  return {url: url.slice(0, i), qs: url.slice(i)};
}

export function url_http_to_ws(url){
  let v;
  if (v=str.starts(url, 'http:'))
    return 'ws:'+v.rest;
  if (v=str.starts(url, 'https:'))
    return 'wss:'+v.rest;
  assert(0, 'invalid protocol '+url);
}

// URL.parse() only available on Chrome>=126
export function URL_parse(...args){
  try { return new URL(...args); }
  catch(err){}
}
export function T_url_parse(url, base){
  const u = URL_parse(url, base);
  if (!u)
    throw Error('cannot parse url: '+url);
  // some of these fields are setters, so copy object to normal object
  let _u = {path: u.pathname,
    hash: u.hash, host: u.host, hostname: u.hostname, href: u.href,
    origin: u.origin, password: u.password, pathname: u.pathname,
    port: u.port, protocol: u.protocol, search: u.search,
    searchParams: u.searchParams, username: u.username};
  // add info
  _u.path = u.pathname;
  _u.ext = path_ext(_u.path);
  _u.file = path_file(_u.path);
  _u.dir = path_dir(_u.path);
  return _u;
}
export const url_parse = Tf(T_url_parse);

export function url_proto_parse(url){
  let m = url.match(/^([^\/:]+):/);
  if (!m)
    return {rest: url};
  return {proto: m[0], proto_name: m[1], rest: url.slice(m[0].length)};
}

// useful debugging script: stop on first time
//{ if (file.includes('getProto') && match.includes('getPro') && !self._x_) {self._x_=1; debugger;} }
export function _debugger(stop){
  if ((!arguments.length || stop) && !self._x_){
    self._x_=1;
    debugger; // eslint-disable-line no-debugger
  }
}
// useful for locating who is changes window.location
export function detect_unload(){
  addEventListener('beforeunload', ()=>{debugger;}); // eslint-disable-line no-debugger
}

export function Scroll(s){
  if (!(this instanceof Scroll))
    return new Scroll(...arguments);
  this.s = s;
  this.diff = [];
  this.len = this.s.length;
}
Scroll.prototype.get_diff_pos = function(start, end){
  if (start>end)
    throw Error('diff start>end');
  if (end>this.len)
    throw Error('diff out of s range');
  let i, d;
  // use binary-search in the future
  for (i=0; d=this.diff[i]; i++){
    if (start>=d.end)
      continue;
    if (end<=d.start)
      return i;
    throw Error('diff overlaping');
  }
  return i;
};
Scroll.prototype.splice = function(start, end, s){
  // find the frag pos of src in dst, and update
  let i = this.get_diff_pos(start, end);
  this.diff.splice(i, 0, {start, end, s});
};
Scroll.prototype.out = function(){
  let s = '', at = 0, d;
  for (let i=0; d=this.diff[i]; i++){
    s += this.s.slice(at, d.start)+d.s;
    at = d.end;
  }
  s += this.s.slice(at, this.len);
  return s;
};

export async function ecache({table, id, opt}, fn){
  if (opt?.cache=='pass')
    return await fn({id}); // bypass with dummy entry
  let t, ret, refresh_tm = opt?.refresh_tm;
  if (t = table[id]){
    if (!(refresh_tm && t.tm<refresh_tm))
      return await t.wait;
  }
  t = table[id] = {id, tm: Date.now(), wait: ewait()};
  try {
    ret = await fn(t);
    t.wait_complete = true;
  } catch(err){
    throw t.wait.throw(err);
  }
  return t.wait.return(ret);
}
ecache.get_sync = (table, id)=>table[id]?.wait_complete && table[id];

export function html_elm(name, attr){
  let elm = document.createElement(name);
  for (let [k, v] of OE(attr))
    elm[k] = v;
  return elm;
}
export function html_favicon_set(href){
  let link = document.querySelector('link[rel="icon"]');
  if (link){
    link.href = href;
    return;
  }
  document.head.appendChild(html_elm('link', {rel: 'icon', href}));
}
export function html_stylesheet_add(href){
  // also possible with import
  //let style = (await import(href, {with: {type: 'css'}})).default;
  //document.adoptedStyleSheets = [style];
  document.head.appendChild(html_elm('link', {rel: 'stylesheet', href}));
}

export function html_elm_frag(html){
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content.children; // returns HTMLCollection
}

export function html_elm_frag_append(parent, html){
  let e = html_elm_frag(html);
  for (let [, c] of Object.entries(e))
    parent.appendChild(c);
}

export function lif_domain_parse(hostname){
  let v;
  let h = hostname.split('.').reverse();
  let sub_idx;
  if (h[0]=='localhost' || h[0]=='lif')
    sub_idx = 1; // LIF-DOMAIN.localhost
  else
    sub_idx = 2; // LIF-DOMAIN.lif.zone
  return {
    sub: h.slice(sub_idx).reverse().join('.'),
    root: h.slice(0, sub_idx).reverse().join('.'),
  };
}

export function lif_url_tr(url, base){
  let u = URL_parse(url);
  if (!u || !str.is(u.protocol, 'http:', 'https:'))
    return url;
  if (!u.hostname.endsWith('.lif'))
    return url;
  base = new URL(base || location);
  u.port = base.port;
  let cur = lif_domain_parse(base.hostname).root;
  u.hostname = u.hostname.replace(/\.lif$/, '.'+cur);
  u.protocol = base.protocol;
  return ''+u;
}

const lif_roots = new Set(['lif.net', 'pub.site', 'bright.life', 'lif.site',
  'lifcoin.org', 'lifcoin.com', 'lif-coin.com', 'lifnet.com', 'lifnet.net',
  'lifnet.io', 'lifsite.com', 'site.center', 'zon.life', 'fartyfart.com',
  'localhost']);

function lif_root_get(hostname){
  if (hostname.startsWith('[') || /^[\d.]+$/.test(hostname))
    return hostname;
  let h = hostname.split('.');
  if (h.at(-1)=='localhost' || h.at(-1)=='lif')
    return h.at(-1);
  return h.slice(-2).join('.');
}

function is_lif_url(u){
  if (u.protocol!='https:' && u.protocol!='http:')
    return false;
  let root = lif_root_get(u.hostname);
  if (lif_roots.has(root))
    return true;
  // A private gateway is known only on the page it serves.
  return !!globalThis.$lif && !!globalThis.location && root.includes('.')
    && !/^[\d.]+$/.test(root) && root==lif_root_get(location.hostname);
}

// wallet, wallet.lif, //wallet.lif and https://wallet.lif all use the
// protocol, root and port of the gateway. Use ./ for a relative path.
export class lif_URL extends URL {
  constructor(url=globalThis.location?.href, base=globalThis.location?.href){
    if (url==null)
      throw TypeError('Missing URL');
    let s = String(url).trim();
    let host = s.match(/^([\w-]+)(?=[/?#]|$)/)?.[1];
    if (host && host.toLowerCase()!='localhost')
      s = 'https://'+host+'.lif'+s.slice(host.length);
    else if (/^(?:[\w-]+\.)*localhost(?=[:/?#]|$)/i.test(s))
      s = 'http://'+s;
    else if (/^(?:[\w-]+\.)+[\w-]+(?=[:/?#]|$)/.test(s))
      s = 'https://'+s;
    if (s.startsWith('//') && !/^https?:/i.test(base))
      s = 'https:'+s;
    super(s, base);
    if (!this.hostname.endsWith('.lif') ||
      this.protocol!='https:' && this.protocol!='http:')
    {
      return;
    }
    let gateway = base && new URL(base);
    if (!gateway || !is_lif_url(gateway))
      gateway = new URL('https://lif.net');
    this.protocol = gateway.protocol;
    this.root = lif_root_get(gateway.hostname);
    this.port = gateway.port;
  }
  static parse = lif_url_parse;
  get is_lif(){ return is_lif_url(this); }
  get root(){ return lif_root_get(this.hostname); }
  set root(v){
    let sub = this.sub;
    this.hostname = sub ? sub+'.'+v : v;
  }
  get sub(){ return this.hostname.slice(0, -this.root.length-1); }
  set sub(v){ this.hostname = v ? v+'.'+this.root : this.root; }
  get name(){ return this.sub.split('--')[0]; }
  set name(v){ this.sub = [v, ...this.args].join('--'); }
  // Assign the whole array to change the URL. The getter returns a copy.
  get args(){ return this.sub.split('--').slice(1); }
  set args(v){ this.sub = [this.name, ...v].join('--'); }
}

export function lif_url_parse(url, base){
  try { return new lif_URL(url, base); }
  catch(err){ return null; }
}

function test_util(){
  in_test = 1;
  let t;
  t = (v, s, arr)=>assert_eq(v, str.is(s, ...arr));
  t(false, 'ab', ['']);
  t(true, 'ab', ['ab']);
  t(true, 'ab', ['', 'ab']);
  t(true, 'D', ['d', ['abc', '', 'D']]);
  t(false, 'D', ['d', ['abc', '', 'd']]);
  t = (s, pre, v)=>{
    assert_obj(v ? {start: v[0], rest: v[1]} : undefined, str.starts(s, pre));
    assert_obj(v ? {start: v[0], rest: v[1]} : undefined, str.starts(s, ...pre));
  };
  t('ab:cd', [''], ['', 'ab:cd']);
  t('ab:cd', ['ab:'], ['ab:', 'cd']);
  t('ab:cd', ['ac:']);
  t('ab:cd', ['ab', 'ab.', 'ac:'], ['ab', ':cd']);
  t('ab:cd', ['ab:', 'ab', 'ac:'], ['ab:', 'cd']);
  t('ab:cd', ['ab:', 'ac:'], ['ab:', 'cd']);
  t('ab:cd', ['cd']);
  t('ab:cd', [/b:/]);
  t('ab:cd', [/ab:/], ['ab:', 'cd']);
  t('ab:cd', [/^ab:/], ['ab:', 'cd']);
  t = (s, pre, v)=>{
    assert_obj(v ? {end: v[0], rest: v[1]} : undefined, str.ends(s, pre));
    assert_obj(v ? {end: v[0], rest: v[1]} : undefined, str.ends(s, ...pre));
  };
  t('ab:cd', [''], ['', 'ab:cd']);
  t('ab:cd', [':cd'], [':cd', 'ab']);
  t('ab:cd', ['ac:']);
  t('ab:cd', [':dc']);
  t('ab:cd', ['cd', 'cd.', 'ac:'], ['cd', 'ab:']);
  t('ab:cd', ['ab:', ':c', ':cd'], [':cd', 'ab']);
  t('ab:cd', ['ab:', ':', 'd'], ['d', 'ab:c']);
  t('ab:cd', ['ab']);
  t = (v, q)=>assert_eq(v, uri_enc(q));
  t('abc def %2B.%0A', 'abc def +.\n');
  t('a%40%3A/.', 'a@:/.');
  t = (v, glob, path)=>assert_eq(v, match_glob(glob, path));
  t(true, '**/*.js', 'main.js');
  t(false, '**/*.js', 'lib/main.jsx');
  t(true, 'src/**/index.js', 'src/index.js');
  t(false, 'src/**/index.js', 'src/subindex.js');
  t = (v, q)=>assert_eq(v, qs_enc(q));
  t('', {});
  t('?a=1&b&c', {a: 1, b: '', c:''});
  t('?abc+def+%0A=x', {'abc def \n': 'x'});
  t('?abc+def+%0A', {'abc def \n': ''});
  t('?a=a@:/.%2B+', {a: 'a@:/.+ '});
  t('?a=b&c', new URLSearchParams({a: 'b', c: ''}));
  t = (v, s)=>assert_eq(v, qs_trim(s));
  t('http://site/dir', 'http://site/dir?q=21');
  t('http://site/dir', 'http://site/dir?q=21?sdsd');
  t('http://site/dir', 'http://site/dir');
  t = (v, url, q)=>assert_eq(v, qs_append(url, q));
  t('http://site/dir?a=1&b=2', 'http://site/dir?a=1', {b: 2});
  t('http://site/dir?a=1&b=2', 'http://site/dir', {a: 1, b: 2});
  t('http://site/dir?a=1&b=2', 'http://site/dir?', {a: 1, b: 2});
  t('http://site/dir?a=1', 'http://site/dir?a=1', {});
  t('http://site/dir', 'http://site/dir', {});
  t('http://site/dir?a@:/+=1+', 'http://site/dir', {'a@:/ ': '1 '});
  t('http://site/dir?a=1&a+=1+', 'http://site/dir?a=1', {'a ': '1 '});
  t('http://site/dir?a=1&b=2', 'http://site/dir?a=1', 'b=2');
  t('http://site/dir?a=1&b=2', 'http://site/dir?a=1', '?b=2');
  t('http://site/dir?b=2', 'http://site/dir', 'b=2');
  t('http://site/dir', 'http://site/dir', '');
  t = (url, v)=>assert_obj(v, qs_split(url));
  t('http://site/dir?q=21', {url: 'http://site/dir', qs: '?q=21'});
  t('http://site/dir', {url: 'http://site/dir', qs: ''});
  t('/site/dir?', {url: '/site/dir', qs: '?'});
  t = (v, text)=>assert_eq(v, text_line(text));
  t('a b c', ' a\n  b\tc ');
  t('', undefined);
  t = (v, path)=>assert_eq(v, path_ext(path));
  t(undefined, 'dir.js/file');
  t('.js', 'dir.js/file.js');
  t('.', 'dir.js/file.');
  t = (v, path)=>assert_obj(v, path_ext_split(path));
  t({path: 'a/b', ext: '.js'}, 'a/b.js');
  t({path: 'a.b/c', ext: ''}, 'a.b/c');
  t({path: 'a/b.d', ext: '.ts'}, 'a/b.d.ts');
  t = (v, path)=>assert_eq(v, _path_ext(path));
  t(undefined, 'dir.js/file');
  t('js', 'dir.js/file.js');
  t('', 'dir.js/file.');
  t = (v, path)=>assert_eq(v, path_file(path));
  t('file.js', 'another/dir/dir.js/file.js');
  t('file.js', '/file.js');
  t('', '/');
  t('', 'dir/');
  t('', '');
  t = (v, path)=>assert_eq(v, path_dir(path));
  t('another/dir/dir.js/', 'another/dir/dir.js/file.js');
  t('/', '/file.js');
  t('/', '/');
  t('dir/', 'dir/');
  t('', '');
  t = (v, path)=>assert_eq(v, path_is_dir(path));
  t(false, '/file.js');
  t(true, '/');
  t(true, 'dir/');
  t(false, '');
  t(true, '.');
  t(true, '..');
  t(true, '/..');
  t(true, '/.');
  t(false, '/file..');
  t(false, '/file.');
  t(true, '/dir/..');
  t(true, '/dir/.');
  t = (v, ...path)=>assert_eq(v, path_join(...path));
  t('a/b/c', 'a/b', 'c');
  t('a/b/c', 'a/b', '/c');
  t('a/b/c', 'a/b/', '/c');
  t('a/b//c', 'a/b//', '/c');
  t = (v, path)=>assert_eq(v, path_dots(path));
  t('./', '.');
  t('abc', './abc');
  t('/abc', '/abc');
  t('/abc/', '/abc/');
  t('/abc/def/', '/./abc/././def/./');
  t('/abc/def/', '/./abc/xyz././../def/./');
  t('/abc/def/', '/abc///./def/.//');
  t('/abc/def/', '/abc/def/.');
  t = (v, path, ...start)=>assert_eq(v, path_starts(path, ...start)?.rest);
  t(undefined, 'aa/bb/cc', 'a');
  t(undefined, 'aa/bb/cc', 'aa/b');
  t('/bb/cc', 'aa/bb/cc', 'aa');
  t('bb/cc', 'aa/bb/cc', 'aa/');
  t('/cc', 'aa/bb/cc', 'aa/bb');
  t('cc', 'aa/bb/cc', 'aa/bb/');
  t('', 'aa/bb/cc', 'aa/bb/cc');
  t('/bb/cc', 'aa/bb/cc', 'AA', 'aa');
  t('', 'http://site/dir', 'http://site/dir');
  t(undefined, 'http://site/dir.', 'http://site/dir');
  t(undefined, 'http://site/dir', 'http://site/dir.');
  t(undefined, 'http://site/dir', 'http://site/dir/');
  t('/', 'http://site/dir/', 'http://site/dir');
  t('/file', 'http://site/dir/file', 'http://site/dir');
  t('/', '../', '.', '..');
  t = (url, v)=>assert_obj(v, url_http_to_ws(url));
  t('http://site.com', 'ws://site.com');
  t('http://site.com:800/a/b', 'ws://site.com:800/a/b');
  t('https://site.com:800/a/b', 'wss://site.com:800/a/b');
  t = (url, v)=>assert_obj(v, url_proto_parse(url));
  t('/file', {rest: '/file'});
  t('git:/file', {proto: 'git:', proto_name: 'git', rest: '/file'});
  t('git:file', {proto: 'git:', proto_name: 'git', rest: 'file'});
  t('git/dir:file', {rest: 'git/dir:file'});
  let scr = Scroll('0123456789abcdef');
  t = v=>assert_eq(v, scr.out());
  scr.splice(3, 5, 'ABCD');
  t('012ABCD56789abcdef');
  scr.splice(6, 7, 'QW');
  t('012ABCD5QW789abcdef');
  scr.splice(7, 8, '  ');
  t('012ABCD5QW  89abcdef');
  scr.splice(6, 6, '-');
  scr.splice(7, 7, '-');
  scr.splice(8, 8, '-');
  t('012ABCD5-QW-  -89abcdef');
  t = (domain, v)=>assert_obj(v, lif_domain_parse(domain));
  t('site.lifcoin.org', {sub: 'site', root: 'lifcoin.org'});
  t('site.localhost', {sub: 'site', root: 'localhost'});
  t('sub.site.lifcoin.org', {sub: 'sub.site', root: 'lifcoin.org'});
  t('sub.site.localhost', {sub: 'sub.site', root: 'localhost'});
  t('sub.site.lif', {sub: 'sub.site', root: 'lif'});
  t('lifcoin.org', {sub: '', root: 'lifcoin.org'});
  t('localhost', {sub: '', root: 'localhost'});
  t('lif', {sub: '', root: 'lif'});
  t = (url, base, v)=>assert_obj(v, lif_url_tr(url, base));
  t('http://wallet.lif', 'https://test.site.org', 'https://wallet.site.org/');
  t('http://wallet.lif/test?a#b', 'https://test.site.org:/def',
    'https://wallet.site.org/test?a#b');
  t('http://wallet.lif/def', 'http://localhost:1803/abc',
    'http://wallet.localhost:1803/def');
  t('https://wallet.net/def', 'http://localhost:1803/abc',
    'https://wallet.net/def');
  let local = 'http://start.localhost:30000/dir/page';
  let site = 'https://start.pub.site';
  t = (url, base, v)=>assert_eq(v, ''+lif_url_parse(url, base));
  for (let s of ['wallet', 'wallet.lif', '//wallet.lif', 'https://wallet.lif'])
    t(s+'/mine?a=1#b', local, 'http://wallet.localhost:30000/mine?a=1#b');
  t('http://wallet.lif', site, 'https://wallet.pub.site/');
  t('wallet', 'https://pub.site:8443', 'https://wallet.pub.site:8443/');
  t('wallet', 'https://os.lif.net', 'https://wallet.lif.net/');
  t('wallet', new URL('http://localhost:3000'), 'http://wallet.localhost:3000/');
  t('wallet', 'http://127.0.0.1:3000', 'https://wallet.lif.net/');
  t('wallet', 'http://[::1]:3000', 'https://wallet.lif.net/');
  t('//wallet.lif', 'file:///index.html', 'https://wallet.lif.net/');
  t('//wallet.lif', 'about:blank', 'https://wallet.lif.net/');
  t = (s, v)=>assert_eq(v, ''+new lif_URL(s, local));
  t('wallet.pub.site', 'https://wallet.pub.site/');
  t('wallet.localhost:3000', 'http://wallet.localhost:3000/');
  t('https://wallet.pub.site:8443/a', 'https://wallet.pub.site:8443/a');
  t('//wallet.pub.site', 'http://wallet.pub.site/');
  t('https://example.org/wallet.lif', 'https://example.org/wallet.lif');
  t('mailto:test@wallet.lif', 'mailto:test@wallet.lif');
  t('/mine', 'http://start.localhost:30000/mine');
  t('./wallet', 'http://start.localhost:30000/dir/wallet');
  t('?a=1#b', local+'?a=1#b');
  t = (s, root, sub, name, args, is_lif=true)=>{
    let u = lif_url_parse(s, site);
    assert_obj([root, sub, name, args, is_lif],
      [u.root, u.sub, u.name, u.args, u.is_lif]);
  };
  t('https://pub.site', 'pub.site', '', '', []);
  t('http://localhost:3000', 'localhost', '', '', []);
  t('sub.site.lifcoin.org', 'lifcoin.org', 'sub.site', 'sub.site', []);
  t('http://TMP--preview.localhost:3000', 'localhost', 'tmp--preview',
    'tmp', ['preview']);
  t('puter--pdf--edit.lif/file?a=1#page', 'pub.site', 'puter--pdf--edit',
    'puter', ['pdf', 'edit']);
  t('http://127.0.0.1:3000', '127.0.0.1', '', '', [], false);
  t('http://[::1]', '[::1]', '', '', [], false);
  let u = lif_URL.parse('puter--pdf.lif/file?a=1#page', site);
  assert(u instanceof lif_URL && u instanceof URL);
  u.args = ['sheet', 'edit'];
  assert_eq('puter--sheet--edit.pub.site', u.hostname);
  u.name = 'office';
  u.root = 'lif.net';
  u.searchParams.set('file', 'test 1');
  assert_eq('https://office--sheet--edit.lif.net/file?a=1&file=test+1#page',
    ''+u);
  u.args = [];
  assert_eq('office', u.sub);
  u.sub = 'tmp--42';
  assert_obj(['42'], u.args);
  u.hostname = 'wallet.pub.site';
  assert_obj(['pub.site', 'wallet', []], [u.root, u.name, u.args]);
  u.sub = '';
  assert_eq('pub.site', u.hostname);
  t = s=>{
    assert_te(()=>new lif_URL(s, site));
    assert_eq(null, lif_url_parse(s, site));
  };
  t('https://bad host/');
  t('http://[bad');
  t('http://wallet.lif:99999');
  in_test = 0;
}
test_util();

