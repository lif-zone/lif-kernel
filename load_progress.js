// LICENSE_CODE JPL "Loading… N" and fatal error, shown over the page
import {html_elm} from './util.js';

// A phone lays out a page that has no viewport meta wider than its screen,
// and shows it smaller: a text of 24px is then tiny. The viewport is of the
// application, not of the loader: so, until the application sets it, the
// loader enlarges its own text by the same ratio. The page is not changed.
function font_scale(){
  if (document.querySelector('meta[name=viewport]'))
    return 1;
  let w = screen.width;
  return w && innerWidth>w ? innerWidth/w : 1;
}

// keeps the font size of elm as size(scale) gives it. Returns ops:
// {set(), stop()}
function font_scale_watch(elm, size){
  let set = ()=>elm.style.fontSize = size(font_scale());
  set();
  addEventListener('resize', set);
  return {set, stop: ()=>removeEventListener('resize', set)};
}

let g_load_progress;

export function load_progress_get(){
  return g_load_progress;
}

// Shows "Loading… N" over the page, until remove(). N is the number of
// files the kernel fetched since the call.
// The page under it stays visible and takes the clicks.
// opt.text: the text before the count. Default: 'Loading…'
// Returns ops: {elm, remove()}
// Usage, around a long import:
//   let l = load_progress();
//   try {
//     await import('./big.js');
//   } finally {
//     l.remove();
//   }
export function load_progress(opt={}){
  let text = opt.text||'Loading…';
  let elm = html_elm('div', {id: 'lif-loader', style:
    'position:fixed;top:0;left:0;width:100%;height:100%;display:flex;'
    +'align-items:center;justify-content:center;font-family:sans-serif;'
    +'color:#888;pointer-events:none;z-index:2147483646'});
  let font = font_scale_watch(elm, scale=>scale==1 ? 'clamp(18px,4vw,24px)' :
    24*scale+'px');
  let txt = document.createTextNode(text);
  elm.appendChild(txt);
  document.body.appendChild(elm);
  let last, diff, busy;
  let iv = setInterval(async function(){
    // the application may have set its viewport
    font.set();
    // one call at a time: a kernel that does not answer is not asked again
    // and again. busy: the times it was not asked, since the call.
    if (busy){
      // a log only: a kernel that was started again does not know the
      // channel of this page (boot.js conn_kernel_restart() follows it)
      if (++busy==10){
        console.log('lif load: the kernel does not answer on its channel'
          +' for 2000ms (connected to instance '
          +globalThis.$lif.boot.kernel_instance?.()+')');
      }
      return;
    }
    busy = 1;
    let stats;
    try {
      stats = await globalThis.$lif.boot.kernel_stats();
    } finally {
      busy = 0;
    }
    let all = stats?.fetch?.all;
    if (all==null || all==last)
      return;
    if (last==null)
      diff = all;
    last = all;
    txt.textContent = text+' '+(all-diff);
  }, 200);
  let ops = {
    elm,
    remove: function(){
      if (ops.removed)
        return;
      ops.removed = true;
      if (g_load_progress===ops)
        g_load_progress = null;
      clearInterval(iv);
      font.stop();
      elm.remove();
    },
  };
  g_load_progress = ops;
  return ops;
}

// when Reload of the error box was last clicked: the same key as boot_init.js
const retry_key = 'lif.boot.retry';
const retry_again_ms = 60000;

// Shows a fatal error in a box over the page, covering 90% of the window.
// The content of the page is not changed.
// The x of the box, and a click outside of it, close it.
// Returns ops: {elm, remove()}, as load_progress() does.
// err: an Error (its message and stack are shown) or a text
// opt.title: default 'Error'
// opt.retry: function. If set, a Reload button calls it
// opt.retry_clear: function. If set, and the error is shown less than a
//   minute after a click on Reload, a "Clear cache and reload" button calls
//   it
// Usage:
//   try {
//     await import('./app.js');
//   } catch(err){
//     load_error(err, {title: 'Load Error'});
//   }
export function load_error(err, opt={}){
  let text = err instanceof Error ? err.message : ''+err;
  let stack = err?.stack;
  if (stack)
    text = stack.includes(text) ? stack : text+'\n'+stack;
  // back: all the window, to get the clicks outside of the box
  let back = html_elm('div', {id: 'lif-error', style:
    'position:fixed;top:0;left:0;width:100%;height:100%;'
    +'z-index:2147483647'});
  back.onclick = event=>{
    if (event.target==back)
      ops.remove();
  };
  let elm = html_elm('div', {style:
    'position:absolute;top:5%;left:5%;width:90%;height:90%;'
    +'box-sizing:border-box;padding:24px;overflow:auto;background:#fff;'
    +'color:#222;border:1px solid #e74c3c;border-radius:8px;'
    +'box-shadow:0 4px 24px rgba(0,0,0,0.3);font-family:sans-serif'});
  // the sizes of the texts in the box are in em of this size
  let font = font_scale_watch(elm, scale=>16*scale+'px');
  let ops = {
    elm: back,
    remove: function(){
      if (ops.removed)
        return;
      ops.removed = true;
      font.stop();
      back.remove();
    },
  };
  let close = html_elm('div', {title: 'Close', style:
    'float:left;margin-right:12px;cursor:pointer;font-size:1.5em;'
    +'line-height:1;color:#888'});
  close.textContent = '×';
  close.onclick = ()=>ops.remove();
  let title = html_elm('div', {style: 'font-size:1.5em;color:#e74c3c'});
  title.textContent = opt.title||'Error';
  let pre = html_elm('pre', {style:
    'font-size:0.75em;white-space:pre-wrap;word-break:break-word'});
  pre.textContent = text;
  elm.appendChild(close);
  elm.appendChild(title);
  let btn_style = 'margin-top:12px;margin-right:8px;padding:6px 16px;'
    +'font-size:0.875em;cursor:pointer';
  if (opt.retry){
    let retry = html_elm('button', {style: btn_style});
    retry.textContent = '🔄 Reload';
    retry.onclick = ()=>{
      // a reload of the browser (F5) does not set it
      localStorage.setItem(retry_key, Date.now());
      opt.retry();
    };
    elm.appendChild(retry);
  }
  let last_retry = +localStorage.getItem(retry_key)||0;
  if (opt.retry_clear && Date.now()-last_retry<retry_again_ms){
    let clear = html_elm('button', {style: btn_style});
    clear.textContent = 'Clear cache and reload';
    clear.onclick = ()=>opt.retry_clear();
    elm.appendChild(clear);
  }
  elm.appendChild(pre);
  back.appendChild(elm);
  document.body.appendChild(back);
  return ops;
}
