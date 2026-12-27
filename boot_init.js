const clog = console.log.bind(console);
const cerror = console.error.bind(console);
const sw = navigator.serviceWorker;
function esleep(ms){
  return new Promise(resolve=>setTimeout(resolve, ms));
}
let sw_url, sw_base_url;
const sw_reset_key = 'lif.boot.sw_reset';

// conf.lif_kernel_base: where the files of the kernel are: on this server
// (/.lif.lif-kernel), or a url of a cdn.
// The kernel (the service worker) is registered here, with that base, and
// boot.js and what it imports are loaded by the kernel:
// /.lif/npm/lif-kernel/. Where the kernel fetches them from is its business.
let boot_js = '/.lif/npm/lif-kernel/boot.js';

// A kernel of before 27-Nov-2026 (base /lif-kernel) answers terminate by
// unregistering itself, which drops the kernel that waits behind it, and it
// keeps any other message as an open event forever. So terminate is sent
// only to a kernel of the current base.
function sw_can_terminate(){
  if (!sw.controller)
    return false;
  let u = new URL(sw.controller.scriptURL);
  let base = u.searchParams.get('lif_kernel_base');
  if (!base)
    return false;
  return base.endsWith('/.lif.lif-kernel');
}
async function sw_update_refresh(){
  if (sw.controller?.scriptURL==sw_url)
    return;
  if (sw_can_terminate())
    sw.controller.postMessage({type: 'sw_boot_terminate_pending'});
  let reg = await sw.getRegistrations();
  try {
    await Promise.all(reg.map(r=>r.update()));
  } catch(err){
    cerror(err);
  }
}

function sw_url_set(conf){
  let lif_kernel_base = new URL(conf.lif_kernel_base, location.href).href;
  let q = new URLSearchParams({lif_kernel_base});
  if (localStorage.getItem('local_dev_enable'))
    q.set('local_dev_enable', 1);
  // the version of the kernel that the server serves: a url that changed
  // is a new service worker
  if (conf.kernel_etag)
    q.set('etag', conf.kernel_etag);
  sw_url = sw_base_url = new URL('/.lif.kernel_sw.js?'+q, location.href).href;
  // Keep a manual reset only while the entire registration URL is unchanged.
  let saved = localStorage.getItem(sw_reset_key);
  if (saved===null)
    return;
  let reset;
  try { reset = JSON.parse(saved); } catch(err){}
  if (reset?.base_url!==sw_base_url || !Number.isFinite(reset.timestamp))
    return localStorage.removeItem(sw_reset_key);
  sw_url = sw_reset_url(sw_base_url, reset.timestamp);
}
function sw_reset_url(base_url, timestamp){
  return base_url+(base_url.includes('?') ? '&' : '?')+'ts='+timestamp;
}
// Clearing storage leaves the running worker's memory intact. Give
// kernel_register() a different script URL on the next page load.
function sw_reset_reload(){
  let timestamp = Date.now();
  try {
    localStorage.setItem(sw_reset_key, JSON.stringify({
      base_url: sw_base_url, timestamp}));
  } catch(err){
    cerror('failed saving service worker reset', err);
  }
  location.reload();
}
async function kernel_register(conf){
  if (sw.controller?.scriptURL==sw_url)
    return 'ok';
  if (sw.controller?.scriptURL)
    clog('updating sw version '+sw.controller.scriptURL+' -> '+sw_url);
  else
    clog('loading sw');
  sw.addEventListener('statechange', (event)=>{
    clog('sw statechange', event);
  });
  sw.addEventListener('controllerchange', (event)=>{
    clog('sw controllerchange', event.target?.controller||event);
  });
  await sw.register(sw_url);
  await sw.ready;
  let registration = await sw.getRegistration();
  if (!registration){
    cerror('sw failed registration '+sw_url);
    return 'Failed to register ServiceWorker';
  }
  await registration.update();
  // Listen for new service worker
  registration.addEventListener('updatefound', ()=>{
    clog('sw update found');
    const newWorker = registration.installing;
    if (!newWorker)
      return;
    newWorker.addEventListener('statechange', event=>{
      clog('sw new worker event', event);
      if (newWorker.state=='installed')
        clog('new worker ready');
    });
  });
  return 'ok';
}

let lif;
// when Reload of the error page was last clicked. A reload of the browser
// (F5) does not set it.
// the same key as load_progress.js
const retry_key = 'lif.boot.retry';
const retry_again_ms = 60000;
let retry;
// The error page: of a fatal error. It replaces 'Booting…'
let in_load_error = 0, load_error_elm;
async function load_error(err){
  if (in_load_error)
    return;
  in_load_error = 1;
  clog('lif boot failed loading');
  booting_close();
  sw_update_refresh();
  load_error_elm = progress_error(err);
}

// 'Booting… N': shown when boot.js is not loaded booting_ms after the start
// of the page, and no error page is shown. A fast load shows nothing.
// N: only goes up: every move of the progress is added to it (of kernel_init.js
// while the kernel loads, and then of the kernel while boot.js loads). No
// N: no progress was seen yet.
// Closed when boot.js is loaded (before it runs), or by the error page.
// A micro version of load_progress.js:load_progress(): nothing is imported,
// since the kernel is what loads.
const booting_ms = 3000;
let booting_elm, booting_n = 0, booting_closed;
let booting_timer;
function booting_text(){
  return 'Booting…'+(booting_n ? ' '+booting_n : '');
}
function booting_show(){
  if (booting_closed || in_load_error || booting_elm)
    return;
  // a phone shows a page without a viewport meta smaller: enlarge the text
  let w = screen.width;
  let scale = w && innerWidth>w ? innerWidth/w : 1;
  // the styles: identical to load_progress.js:load_progress()
  let elm = booting_elm = document.createElement('div');
  elm.id = 'lif-booting';
  elm.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;display:flex;'
    +'align-items:center;justify-content:center;font-family:sans-serif;'
    +'color:#888;pointer-events:none;z-index:2147483646';
  elm.style.fontSize = scale==1 ? 'clamp(18px,4vw,24px)' : 24*scale+'px';
  elm.textContent = booting_text();
  document.body.appendChild(elm);
}
function booting_add(n){
  booting_n += n;
  if (booting_elm)
    booting_elm.textContent = booting_text();
}
function booting_close(){
  booting_closed = true;
  clearTimeout(booting_timer);
  booting_elm?.remove();
  booting_elm = undefined;
}

// The rule of every wait for a load, by its progress:
// a progress: it is added to 'Booting… N', and no_response_ms start again.
// no progress for no_response_ms: the pings of the status stop, and the
// error is fatal ('no response').
const no_response_ms = 60000;
const no_response_err = 'Service Worker: no response';
// w: the state of the wait: {tm: when it started}
// key: the progress now ('sw_boot 12'). undefined: no answer
// n: its number (12)
// Returns the fatal error, when there was no progress for too long
function load_step(w, key, n){
  if (key && key!=w.key){
    // a number that went back (another counter): a move of 1
    booting_add(n>w.n ? n-w.n : 1);
    w.key = key;
    w.n = n;
    w.tm = Date.now();
    return;
  }
  if (Date.now()-w.tm>=no_response_ms)
    return no_response_err+' (stuck at '+(w.key||'no status yet')+')';
}

// the service worker of this version: it controls the page, or it is on its
// way (a first visit: until it claims the page. a move of a version: until
// it replaces the previous one)
function sw_worker_get(reg){
  return [sw.controller, reg?.installing, reg?.waiting, reg?.active]
    .find(worker=>worker?.scriptURL==sw_url);
}
// the status of kernel_init.js, by a message: it reaches a service worker that
// did not claim this page yet. sw_st: its last answer
let sw_st;
function sw_status_ping(worker){
  let chan = new MessageChannel();
  chan.port1.onmessage = event=>{
    sw_st = event.data;
  };
  worker.postMessage({type: 'sw_boot_status'}, [chan.port2]);
}
// Waits for the kernel: until it runs, and controls this page. boot.js is
// imported only after it, so no request of this page is pending in a
// service worker that is still loading. The same for a first visit, a move
// of a version, and a service worker that was started again.
async function kernel_wait(){
  let reg = await sw.getRegistration();
  let w = {tm: Date.now()};
  for (;;){
    let worker = sw_worker_get(reg);
    if (worker)
      sw_status_ping(worker);
    let st = sw_st;
    if (st?.error)
      return st.error;
    let run = st?.status=='running';
    if (run && sw.controller?.scriptURL==sw_url){
      clog('sw loaded '+sw_url);
      return 'ok';
    }
    let err = load_step(w, st && st.instance+' '+st.status+' '+st.progress,
      st?.progress);
    if (err){
      if (run && sw.controller){
        cerror('sw did not change '+sw.controller.scriptURL+' -> '+sw_url);
        return 'Old ServiceWorker running in other tabs.\n'
          +'Close all open tabs of '+location.hostname
          +' and then reload this page.\n\n'
          +'Failed updating '+sw.controller.scriptURL+' -> '+sw_url+'\n';
      }
      if (run){
        return 'Service Worker: no controller for this page (worker state: '
          +(worker?.state||'unknown')+', last status: '+w.key+')';
      }
      cerror('sw kernel did not load: '+err);
      return err;
    }
    await esleep(200);
  }
}

// the status of the load of the kernel, from the service worker:
// {module: 'sw_boot'|'kernel', progress, error}. undefined: no answer
// within 2000ms.
// kernel_init.js answers it until the kernel runs, and then the kernel. An old
// kernel_init.js answers it too, without module and progress.
async function status_get(){
  try {
    let res = await fetch('/.lif/kernel/status',
      {signal: AbortSignal.timeout(2000)});
    if (res.status!=200)
      return;
    return await res.json();
  } catch(err){}
}
// Watches the load of boot.js by the kernel, until it is loaded: by the
// rule of load_step().
// error in the status: a fatal error, shown at once.
// boot_failed: the import of boot.js failed: nothing more to watch
let boot_failed;
async function load_watch(){
  let w = {tm: Date.now()};
  while (!lif && !boot_failed){
    let st = await status_get();
    if (lif || boot_failed)
      return;
    if (st?.error)
      return load_error(st.error);
    let err = load_step(w, st && st.module+' '+st.progress, st?.progress);
    if (err)
      return load_error(err);
    await esleep(500);
  }
}

async function sw_boot_app(conf){
  let res = await kernel_register(conf);
  if (res!='ok')
    throw res;
  res = await kernel_wait();
  if (res!='ok')
    throw res;
  load_watch();
  try {
    lif = (await import(boot_js)).default;
  } catch(err){
    boot_failed = true;
    cerror('boot_init.js boot failed', err);
    await load_error(err);
    throw err;
  }
  booting_close();
  lif.boot.sw_reset_reload = sw_reset_reload;
  await lif.boot.boot_app(conf.boot_pkg);
}

// The data of the kernel only (its storage bucket, or its caches and
// indexedDBs): never the data of the application
async function kernel_data_clear(){
  let sb = navigator.storageBuckets;
  if (sb){
    for (let name of await sb.keys()){
      if (name.startsWith('lif-bucket-'))
        await sb.delete(name);
    }
    return;
  }
  for (let name of await caches.keys()){
    if (name.startsWith('lif-cache-'))
      await caches.delete(name);
  }
  for (let db of await indexedDB.databases?.()||[]){
    if (db.name.startsWith('lif-kernel-'))
      indexedDB.deleteDatabase(db.name);
  }
}

// A micro version of load_progress.js:load_error(): nothing is imported,
// since the kernel may be what failed. Returns the error page it added.
// The x of the page, and a click outside of it, close it.
function progress_error(err){
  // an error page is already shown (load_progress.js:load_error())
  if (document.getElementById('lif-error'))
    return;
  let text = err instanceof Error ? err.message : ''+err;
  let stack = err?.stack;
  if (stack)
    text = stack.includes(text) ? stack : text+'\n'+stack;
  // a phone shows a page without a viewport meta smaller: enlarge the text
  let w = screen.width;
  let scale = w && innerWidth>w ? innerWidth/w : 1;
  // the styles and the texts: identical to load_progress.js:load_error()
  // back: all the window, to get the clicks outside of the page
  let back = document.createElement('div');
  back.id = 'lif-error';
  back.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;'
    +'z-index:2147483647';
  let close = ()=>{
    back.remove();
    in_load_error = 0;
  };
  back.onclick = event=>{
    if (event.target==back)
      close();
  };
  let elm = document.createElement('div');
  elm.style.cssText =
    'position:absolute;top:5%;left:5%;width:90%;height:90%;'
    +'box-sizing:border-box;padding:24px;overflow:auto;background:#fff;'
    +'color:#222;border:1px solid #e74c3c;border-radius:8px;'
    +'box-shadow:0 4px 24px rgba(0,0,0,0.3);font-family:sans-serif';
  elm.style.fontSize = 16*scale+'px';
  let x = document.createElement('div');
  x.title = 'Close';
  x.style.cssText =
    'float:left;margin-right:12px;cursor:pointer;font-size:1.5em;'
    +'line-height:1;color:#888';
  x.textContent = '×';
  x.onclick = close;
  let title = document.createElement('div');
  title.style.cssText = 'font-size:1.5em;color:#e74c3c';
  title.textContent = 'Load Error';
  let btn_style = 'margin-top:12px;margin-right:8px;padding:6px 16px;'
    +'font-size:0.875em;cursor:pointer';
  let btn = document.createElement('button');
  btn.style.cssText = btn_style;
  btn.textContent = '🔄 Reload';
  btn.onclick = async()=>{
    btn.disabled = true;
    localStorage.setItem(retry_key, Date.now());
    try {
      await sw_update_refresh();
    } catch(err){
      cerror('reload failed', err);
    }
    location.reload();
  };
  let btns = [btn];
  // the error is back within a minute of a Reload: offer to clear the cache
  if (Date.now()-retry<retry_again_ms){
    let clear = document.createElement('button');
    clear.style.cssText = btn_style;
    clear.textContent = 'Clear cache and reload';
    clear.onclick = async()=>{
      clear.disabled = true;
      try {
        await kernel_data_clear();
      } catch(err){
        cerror('clear failed', err);
      }
      sw_reset_reload();
    };
    btns.push(clear);
  }
  let pre = document.createElement('pre');
  pre.style.cssText =
    'font-size:0.75em;white-space:pre-wrap;word-break:break-word';
  pre.textContent = text;
  elm.append(x, title, ...btns, pre);
  back.appendChild(elm);
  document.body.appendChild(back);
  return back;
}

export async function boot_init(conf){
  retry = +localStorage.getItem(retry_key)||0;
  booting_timer = setTimeout(booting_show, booting_ms);
  sw_url_set(conf);
  try {
    await sw_boot_app(conf);
  } catch(err){
    cerror(err);
    load_error(err);
  }
}
