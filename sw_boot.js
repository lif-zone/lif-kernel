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
  status: 'loading', // loading -> running -> terminating
};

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
  console.error('assert FAIL:', ...msg);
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
// terminate, or by its timeout.
const pending_timeout = 10000;
let pending = new Set();
async function pending_wait(){
  if (sw_boot.status=='running')
    return;
  if (sw_boot.status=='terminating')
    return 'terminate';
  let wait = ewait();
  let timer = setTimeout(()=>wait.return('timeout'), pending_timeout);
  pending.add(wait);
  let reason = await wait;
  clearTimeout(timer);
  pending.delete(wait);
  return reason;
}
function pending_end(reason){
  for (let wait of pending)
    wait.return(reason);
}
// move all pages immediatly to this sw. by the activate event, and when the
// kernel is loaded (an activate that ended by timeout, a restarted sw).
let claimed;
async function sw_claim(){
  if (claimed)
    return;
  try {
    await globalThis.clients.claim();
  } catch(err){
    // not the active sw yet: the activate event will claim
    console.log('kernel claim not yet: '+err);
    return;
  }
  claimed = true;
  console.log('kernel activated', sw_boot_version);
}
async function _on_fetch(event){
  // terminating: this service worker handles nothing. direct to the network.
  if (sw_boot.status=='terminating')
    return await fetch(event.request);
  if (sw_boot.on_fetch){
    try {
      return sw_boot.on_fetch(event);
    } catch(err){
      console.error('lif kernel sw: '+err);
      return await fetch(event.request);
    }
  }
  let wait = ewait();
  let {request, request: {url}} = event;
  let is_doc = str_is(request.destination, 'document', 'iframe', 'frame');
  let u = new URL(url);
  let external = u.origin!=location.origin;
  let path = u.pathname;
  if (external || is_doc || request.method!='GET'){
    console.log('passed req', url);
    return await fetch(request);
  }
  console.warn('sw pending fetch('+url+') event before inited');
  let reason = await pending_wait();
  if (reason){
    console.warn('sw ended fetch('+url+'): '+reason);
    return new Response('sw '+reason,
      {status: 500, statusText: 'sw '+reason});
  }
  console.info('sw complete fetch('+url+')');
  return await sw_boot.on_fetch(event);
}
// stop this service worker: the next page load starts a new one.
// by message {type: 'sw_boot_terminate'}, or by url /.lif/kernel/terminate
// the pending fetch events are ended, and new ones go direct to the network.
let sw_boot_terminate_url = location.origin+'/.lif/kernel/terminate';
function sw_boot_terminating(){
  sw_boot.status = 'terminating';
  pending_end('terminate');
}
async function sw_boot_terminate(){
  sw_boot_terminating();
}
function sw_boot_terminate_event(event){
  return event.respondWith((async()=>{
    await sw_boot_terminate();
    return new Response(JSON.stringify({ok: true,
      msg: 'service worker terminated. reload the page'}),
      {headers: {'content-type': 'application/json'}});
  })());
}
function on_fetch(event){
  if (event.request.url==sw_boot_terminate_url)
    return sw_boot_terminate_event(event);
  event.respondWith(_on_fetch(event));
}
// service worker must register handlers on first run (not async)
function sw_init_pre(){
  globalThis.addEventListener('install', event=>event.waitUntil((async()=>{
    await globalThis.skipWaiting(); // force sw reload - dont wait for pages to close
    console.log('kernel install', sw_boot_version);
  })()));
  // this is needed to activate the worker immediately without reload
  // @see https://developers.google.com/web/fundamentals/primers/service-workers/lifecycle#clientsclaim
  globalThis.addEventListener('activate', event=>event.waitUntil((async()=>{
    console.log('kernel activate');
    let reason = await pending_wait();
    if (reason){
      console.warn('kernel activate ended: '+reason);
      return;
    }
    await sw_claim();
  })()));
  globalThis.addEventListener('message', event=>event.waitUntil((async()=>{
    if (event.data?.type=='sw_boot_terminate')
      return await sw_boot_terminate();
    if (sw_boot.status=='loading')
      console.warn('sw message event before inited', event);
    let reason = await pending_wait();
    if (reason){
      console.warn('sw message dropped: '+reason, event);
      return;
    }
    sw_boot.on_message(event);
  })()));
  globalThis.addEventListener('fetch', on_fetch);
}
sw_init_pre();
console.log('pre_init');

// service worker import() implementation
// 0 no-cache, 1 cache registry, 2 cache http/https, 3 cache local
let enable_cache = 1;
function fetch_opt(url){
  let no_cache = url.startsWith('/') ? !enable_cache : false;
  return no_cache ? {headers: {'Cache-Control': 'no-cache'}}: {};
}
function esm_kernel_tr(src){
  // hack for util.js
  src = src.replace(/await import\(/g, 'await import_module(');
  // collect all exports
  let re = /($|\n)export +(default|class|let|const|function|async function|\*function) +([A-Za-z0-9_]+)([^\n]+)/g;
  return src.replace(re, (match, pre, type, name, rest)=>{
    let s;
    if (type=='let' || type=='const')
      s = `${type} ${name} = exports.${name}`;
    else if (type=='default')
      s = `module.exports = ${name}`;
    else if (type=='class')
      s = `const ${name} = exports.${name} = ${type} ${name}`;
    else if (type=='function' || type=='async function' || type=='*function')
      s = `exports.${name} = ${name}; ${type} ${name}`;
    return `${pre}${s}${rest}`;
  });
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
let import_modules = {};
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
    let response = await fetch(url, fetch_opt(url));
    if (response.status!=200)
      throw Error('sw import_module('+url+') failed fetch');
    let body = await response.text();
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
    console.error('import('+url+') failed', err);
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
    console.error('import('+url+') failed eval', err, err?.stack);
    throw imod.wait.throw(err);
  }
}
$lif.import_module = import_module;

async function kernel_boot(){
  console.log('kernel import');
  let kernel;
  try {
    let util = await import_module('./util.js');
    $lif.assert = util.assert;
    $lif.Buffer = util.Buffer;
    kernel = await import_module('./kernel.js');
  } catch(err){
    console.error('lif kernel failed sw import', err);
    sw_boot_terminating();
    return;
  }
  console.log('kernel import end');
  if (sw_boot.status!='loading'){
    console.warn('lif kernel not started: sw '+sw_boot.status);
    return;
  }
  try {
    kernel.boot(sw_boot);
    sw_boot.status = 'running';
    pending_end();
  } catch(err){
    console.error('lif kernel failed sw init', err);
    sw_boot_terminating();
    return;
  }
  sw_claim();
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
}
test_kernel();
kernel_boot();

