// LIF Kernel: Service Worker BIOS (Basic Input Output System)
let sw_boot_version = '2026.8.23';
let $lif = globalThis.$lif ||= {};
let D = 0; // debug

// TORAT SHALO
// BIRKAT HAMAZON: SHALOM, AND THANKS FOR ALL THE FEED!
// meaning of feed: food that is feeded to you. "animal feed".
// MSMOUT MZON: HDVR SMISHU ZAN AUTK

let sw_boot = {
  // wc: lines, words, signs of life = magic
  whoami: 'IBEYOURGODDONTCREATEOTHERGODSOVERMEDONTUSEBEYOURGODSNAMEINVAINREMEMBERTODEDICATETHESATURDAYHONORYOURFATHERANDMOTHERDONTMURDERDONTBETRAYDONTSTEALDONTACCUSEBYLIESDONTGREEDFELLOWSHOME',
  on_message: null,
  on_fetch: null,
  version: sw_boot_version,
  // the id of this run of the service worker: the time it started. The
  // browser stops a service worker and starts it again as it likes: every
  // start is a new instance, that knows nothing of the previous one. It is
  // in /.lif/kernel/status and in the version answer of the kernel, so that
  // a page can tell that the kernel it talks to is not the one it connected
  // to.
  instance: Date.now(),
  status: 'loading', // loading -> running
  // a load of the kernel failed. while still loading: it is tried again
  load_failed: false,
  // the progress of the load of the kernel: it moves by every file that
  // was loaded, and by every chunk of the body of a file
  progress: 0,
  // the error of the load that failed
  error: undefined,
};

const clog = console.log.bind(console);
const cwarn = console.warn.bind(console);
const cerror = console.error.bind(console);

// util.js
function ewait(){
  let _return, _throw;
  let promise = new Promise((resolve, reject)=>{
    _return = ret=>{ resolve(ret); return ret; };
    _throw = err=>{ reject(err); return err; };
  });
  promise.return = _return;
  promise.throw = _throw;
  promise.catch(err=>{}); // catch un-waited wait() objects. avoid Uncaught in promise
  return promise;
}

// assert.js
function assert(ok, ...msg){
  if (ok)
    return;
  cerror('assert FAIL:', ...msg);
  debugger; // eslint-disable-line no-debugger
  throw Error('assert FAIL');
}
function assert_eq(exp, res){
  assert(exp===res, 'exp', exp, 'got', res);
}

function str_is(s, ...list){
  return list.includes(s);
}

// events (fetch, activate, message) wait for the kernel to load. the wait
// always ends: by the kernel (no reason: the kernel handles the event), by
// a failed load, by terminate_pending, or by its timeout.
// the timeout: the load did not move (sw_boot.progress) for pending_timeout.
// a slow load that moves does not end the wait.
const pending_timeout = 10000;
let pending = new Set();
async function pending_wait(){
  if (sw_boot.status=='running')
    return;
  kernel_boot(); // a load that failed is tried again
  let wait = ewait();
  let progress = sw_boot.progress, tm = Date.now();
  let timer = setInterval(()=>{
    if (sw_boot.progress!=progress){
      progress = sw_boot.progress;
      tm = Date.now();
      return;
    }
    if (Date.now()-tm>=pending_timeout)
      wait.return('timeout');
  }, 500);
  pending.add(wait);
  let reason = await wait;
  clearInterval(timer);
  pending.delete(wait);
  return reason;
}
function pending_end(reason){
  for (let wait of pending)
    wait.return(reason);
}
// move all pages immediatly to this sw. by the activate event, and when the
// kernel is loaded (an activate that ended by timeout, a restarted sw).
let claimed, last_claim_id;
async function sw_claim(client){
  if (claimed && !client)
    return;
  try {
    // A page waiting for control (e.g. after Shift+F5) asks for status.
    // matchAll() lists only the windows this worker already controls.
    if (client){
      if (globalThis.serviceWorker?.state!='activated')
        return;
      let pages = await globalThis.clients.matchAll({type: 'window'});
      if (client.id==last_claim_id || pages.some(p=>p.id==client.id))
        return;
      last_claim_id = client.id;
    }
    await globalThis.clients.claim();
  } catch(err){
    // not the active sw yet: the activate event will claim
    clog('kernel claim not yet: '+err);
    return;
  }
  claimed = true;
  clog('kernel activated', sw_boot_version);
}
async function _on_fetch(event){
  if (sw_boot.on_fetch){
    try {
      return await sw_boot.on_fetch(event);
    } catch(err){
      cerror('lif kernel sw: '+err);
      return await fetch(event.request);
    }
  }
  let {request, request: {url}} = event;
  let is_doc = str_is(request.destination, 'document', 'iframe', 'frame');
  let u = new URL(url);
  let external = u.origin!=location.origin;
  if (external || is_doc || request.method!='GET'){
    clog('passed req', url);
    return await fetch(request);
  }
  if (u.pathname=='/.lif/kernel/status')
    return sw_boot_fetch('/.lif/sw_boot/status');
  cwarn('sw pending fetch('+url+') event before inited');
  let reason = await pending_wait();
  if (reason){
    cwarn('sw ended fetch('+url+'): '+reason);
    return new Response('sw '+reason,
      {status: 500, statusText: 'sw '+reason});
  }
  console.info('sw complete fetch('+url+')');
  return await sw_boot.on_fetch(event);
}
// end the pending events now, so that a service worker that waits behind
// this one can take over. this service worker keeps working.
// by message {type: 'sw_boot_terminate_pending'}, by url
// /.lif/sw_boot/terminate_pending, or by itself when a new version is
// installing (updatefound)
function sw_boot_terminate_pending(){
  pending_end('terminate_pending');
}
function json_response(o, status){
  return new Response(JSON.stringify(o),
    {status: status||200, headers: {'content-type': 'application/json'}});
}
function sw_boot_status(){
  return {module: 'sw_boot', status: sw_boot.status,
    progress: sw_boot.progress, error: sw_boot.error, claimed: !!claimed,
    load_failed: sw_boot.load_failed, version: sw_boot_version,
    instance: sw_boot.instance};
}
function sw_boot_fetch(path){
  if (path=='/.lif/sw_boot/terminate_pending'){
    sw_boot_terminate_pending();
    return json_response({ok: true, msg: 'pending events terminated'});
  }
  // the status of the load of the kernel (boot_init.js watches it).
  // progress: it moves as long as the load goes on. error: the load failed.
  // status 'running': the kernel runs, and answers /.lif/kernel/status
  if (path=='/.lif/sw_boot/status')
    return json_response(sw_boot_status());
  return json_response({error: 'no such sw_boot command: '+path}, 404);
}
// The files of the kernel itself, on this server: not handled here (no
// respondWith()), the browser fetches them by itself. So such a request of a
// page does not wait for the kernel, and is never a pending event.
let kernel_files_url = location.origin+'/.lif.lif-kernel/';
let sw_boot_url = location.origin+'/.lif/sw_boot/';
function on_fetch(event){
  let url = event.request.url;
  if (url.startsWith(kernel_files_url))
    return; // passthrough
  if (url.startsWith(sw_boot_url))
    return event.respondWith(sw_boot_fetch(url.slice(location.origin.length)));
  if (sw_boot.status!='running')
    kernel_boot(); // a load that failed is tried again
  event.respondWith(_on_fetch(event));
}
// service worker must register handlers on first run (not async)
function sw_init_pre(){
  clog('sw_boot init');
  globalThis.addEventListener('install', event=>event.waitUntil((async()=>{
    await globalThis.skipWaiting(); // force sw reload - dont wait for pages to close
    clog('sw_boot kernel install', sw_boot_version);
  })()));
  // this is needed to activate the worker immediately without reload
  // @see https://developers.google.com/web/fundamentals/primers/service-workers/lifecycle#clientsclaim
  globalThis.addEventListener('activate', event=>event.waitUntil((async()=>{
    clog('sw_boot kernel activate');
    let reason = await pending_wait();
    if (reason){
      cwarn('kernel activate ended: '+reason);
      return;
    }
    await sw_claim();
  })()));
  globalThis.addEventListener('message', event=>event.waitUntil((async()=>{
    if (event.data?.type=='sw_boot_terminate_pending')
      return sw_boot_terminate_pending();
    // the status, by a message: a page that this service worker did not
    // claim yet cannot fetch it. answered at once, never pending, before and
    // after the kernel runs. {type: 'sw_boot_status'}, with a port for the
    // answer
    if (event.data?.type=='sw_boot_status'){
      if (sw_boot.status!='running')
        kernel_boot(); // a load that failed is tried again
      event.ports[0]?.postMessage(sw_boot_status());
      // A slow claim must not keep the status event open.
      if (sw_boot.status=='running' && event.source?.type=='window')
        sw_claim(event.source); // backgroupd
      return;
    }
    if (sw_boot.status=='loading')
      cwarn('sw message event before inited', event);
    let reason = await pending_wait();
    if (reason){
      cwarn('sw message dropped: '+reason, event);
      return;
    }
    sw_boot.on_message(event);
  })()));
  // a new version of the service worker is installing. it waits behind this
  // one as long as this one has pending events: they are ended now, without
  // waiting for a page to ask for it.
  // the event comes also to the new service worker itself, of its own
  // install
  globalThis.registration.addEventListener('updatefound', ()=>{
    if (globalThis.registration.installing==globalThis.serviceWorker)
      return;
    clog('sw_boot update found: pending events ended ('+pending.size+')');
    sw_boot_terminate_pending();
  });
  globalThis.addEventListener('fetch', on_fetch);
  // a load that failed is tried again
  globalThis.addEventListener('online', ()=>kernel_boot());
}
sw_init_pre();
// pages that this service worker controls, at its start: it was started
// again under them (the kernel they talked to is gone). 0: a first start,
// or no page is open.
async function sw_start_log(){
  let pages;
  try {
    pages = await globalThis.clients.matchAll({type: 'window'});
  } catch(err){
    return clog('sw start: instance '+sw_boot.instance+' (pages: '+err+')');
  }
  clog('sw start: instance '+sw_boot.instance+', '
    +(pages.length ? 'restart under open pages ('+pages.length+'): '
    +pages.map(p=>p.url).join(' ') : 'no open pages'));
}
sw_start_log();

// service worker import() implementation
// 0 no-cache, 1 cache registry, 2 cache http/https, 3 cache local
let enable_cache = 1;
function fetch_opt(url){
  let no_cache = url[0]=='/' ? !enable_cache : false;
  return no_cache ? {headers: {'Cache-Control': 'no-cache'}}: {};
}
function esm_kernel_tr(src){
  // hack for util.js
  src = src.replace(/await import\(/g, 'await import_module(');
  // collect all exports
  let re = /($|\n)export +(?:(default|class|let|const|function|async function|\*function) +([A-Za-z0-9_]+)([^\n]+)|\{([^}]*)\}(?! *from))/g;
  return src.replace(re, (match, pre, type, name, rest, list)=>{
    let s;
    if (type=='let' || type=='const')
      s = `${type} ${name} = exports.${name}`;
    else if (type=='default')
      s = `module.exports = ${name}`;
    else if (type=='class')
      s = `const ${name} = exports.${name} = ${type} ${name}`;
    else if (type=='function' || type=='async function' || type=='*function')
      s = `exports.${name} = ${name}; ${type} ${name}`;
    else if (list!=undefined){
      // export {a, b as c}; and not export {a} from './b.js'
      // https://unpkg.com/@vue/compiler-sfc@3.5.45/dist/compiler-sfc.esm-browser.js
      list = list.split(',').filter(n=>n.trim()).map(n=>{
        let [_name, as] = n.trim().split(/ +as +/);
        return (as||_name)+': '+_name;
      });
      s = `Object.assign(exports, {${list.join(', ')}})`;
      rest = '';
    }
    return `${pre}${s}${rest}`;
  });
}

// the text of the body. every chunk moves the progress: a large file on a
// slow connection is a load that moves
async function response_text(response){
  if (!response.body)
    return await response.text();
  let reader = response.body.getReader();
  let decoder = new TextDecoder();
  let text = '';
  for (;;){
    let {done, value} = await reader.read();
    if (done)
      break;
    text += decoder.decode(value, {stream: true});
    sw_boot.progress++;
  }
  return text+decoder.decode();
}

const kernel_cdn = 'https://unpkg.com/';
async function import_npm(npm){
   return await import_module(kernel_cdn+npm);
}
globalThis.import_npm = import_npm;

const mod_map = {
  events: './compat/events.js',
};
const json = JSON.stringify;
let sw_q = new URLSearchParams(location.search);
let lif_kernel_base = sw_boot.lif_kernel_base = sw_q.get('lif_kernel_base');
let local_dev_enable = sw_boot.local_dev_enable = sw_q.get('local_dev_enable');
let import_modules = {__proto__: null};
// faster load of kernel files in parallel
const kernel_files = ['util.js', 'kernel.js', 'rpc.js', 'compat/events.js',
  'lpm.js', 'mime_db.js', 'semver.js', 'semver_full.js', 'reg.js',
  'lpm_fetch.js', 'sha256.js', 'sha1.js', 'ast.js'];
async function module_fetch(url){
  let response = await fetch(url, fetch_opt(url));
  if (response.status!=200)
    throw Error('sw import_module('+url+') failed fetch: '+response.status);
  sw_boot.progress++;
  let body = await response_text(response);
  sw_boot.progress++;
  return body;
}
let prefetch_t = {__proto__: null}; // the first import takes the source
function kernel_prefetch(){
  for (let file of kernel_files){
    let url = new URL(file, lif_kernel_base+'/').href;
    // A failed prefetch is a miss, even if the import is already waiting.
    prefetch_t[url] = module_fetch(url).catch(err=>{
      cwarn('sw prefetch failed', url, err);
    });
  }
}
function prefetch_take(url){
  let res = prefetch_t[url];
  delete prefetch_t[url];
  return res;
}
async function import_module(url, mod_self=lif_kernel_base+'/'){
  let imod;
  let v;
  if (v=mod_map[url])
    url = v;
  url = (new URL(url, mod_self)).href;
  if (imod = import_modules[url])
    return await imod.wait;
  imod = import_modules[url] = {url, wait: ewait()};
  try {
    let body = await prefetch_take(url) ?? await module_fetch(url);
    let tr = esm_kernel_tr(body);
    imod.script = 
      `'use strict'; `
      +`let module = {exports: {}}; `
      +`let exports = module.exports; `
      +`let import_module = (mod, mod_self)=>globalThis.$lif.import_module(mod, mod_self||${json(url)}); `
      +`module.wait = (async()=>{ `
      +`${tr} `
      +`})(); `
      +`module;\n`
      +`//# sourceURL=${url}\n`;
  } catch(err){
    cerror('import('+url+') failed', err);
    delete import_modules[url]; // the next load fetches it again
    throw imod.wait.throw(err);
  }
  try {
    let module = eval?.(imod.script);
    await module.wait;
    imod.exports = module.exports;
    if (imod.exports.default===undefined)
      imod.exports.default = imod.exports;
    return imod.wait.return(imod.exports);
  } catch(err){
    cerror('import('+url+') failed eval', err, err?.stack);
    delete import_modules[url]; // the next load fetches it again
    throw imod.wait.throw(err);
  }
}
$lif.import_module = import_module;

// load the kernel. on a failure the status stays loading, load_failed is
// set, and the pending events are ended. the load is tried again by the next
// event (a fetch, a message), or when the network is back online.
let kernel_loading;
async function kernel_boot(){
  if (kernel_loading || sw_boot.status=='running')
    return;
  kernel_loading = true;
  try {
    await _kernel_boot();
  } catch(err){
    cerror('lif kernel failed sw load', err);
    sw_boot.load_failed = true;
    sw_boot.error = 'failed loading the kernel: '+(err?.message||err);
    pending_end('load_failed');
  }
  kernel_loading = false;
}
async function _kernel_boot(){
  clog('sw_boot kernel import');
  let util = await import_module('./util.js');
  $lif.assert = util.assert;
  $lif.Buffer = util.Buffer;
  let kernel = await import_module('./kernel.js');
  clog('sw_boot kernel import end');
  kernel.boot(sw_boot);
  sw_boot.status = 'running';
  sw_boot.load_failed = false;
  sw_boot.error = undefined;
  pending_end();
  sw_claim(); // background
}

function test_kernel(){
  let t;
  t = (js, v)=>assert_eq(`\n${v}\n`, esm_kernel_tr(`\n${js}\n`));
  t('export default func;', 'module.exports = func;');
  t('export let RICH = 10;', 'let RICH = exports.RICH = 10;');
  t('export let mean = 42;\nexport let life = 18;',
    'let mean = exports.mean = 42;\nlet life = exports.life = 18;');
  t('export const name = 42;', 'const name = exports.name = 42;');
  t('export class Life {', 'const Life = exports.Life = class Life {');
  t('export function wc(s){', 'exports.wc = wc; function wc(s){');
  t('export async function strlen(',
    'exports.strlen = strlen; async function strlen(');
  t('export *function split_words(',
    'exports.split_words = split_words; *function split_words(');
  t('export { wc, len as strlen };',
    'Object.assign(exports, {wc: wc, strlen: len});');
  t('export {a} from "./b.js";', 'export {a} from "./b.js";');
}
test_kernel();
kernel_prefetch();
kernel_boot();

