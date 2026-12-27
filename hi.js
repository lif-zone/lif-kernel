// LICENSE_CODE JPL hi world!
import {OE, html_elm, html_elm_frag_append, str, qs_append, qs_enc,
  lif_domain_parse, esleep, html_favicon_set,
} from './util.js';
import {hosts} from './hosts.js';
import {load_progress, load_error} from './load_progress.js';
let $lif = globalThis.$lif;

function page_domain_not_found(sub){
  let body = document.querySelector('body');
  let domain = location.hostname;
  let domain_rest = domain.slice(sub.length);
  let host_rest = location.host.slice(sub.length);
  let pre = location.protocol+'//';
  let wallet = pre+'wallet'+host_rest;
  html_elm_frag_append(body, `
    <h1>Domain <a href="${location.host}"><b>${sub}</b>${domain_rest}</a> is available!</h1>
    <h2>
      No one registered <b>${sub}</b>${domain_rest} domain yet.
      You may register it with LIF for free.
    </h2>
    <div>
      <a href="${wallet}/get_domain${qs_enc({domain})}"
        style="display: inline-block; padding: 14px 28px; background-color: #0066ff; color: white; text-decoration: none; border-radius: 8px; font-weight: bold; box-shadow: 0 4px 12px rgba(0,0,0,0.15); transition: all 0.2s ease;" >
        Make <b>${sub}</b>${domain_rest} your own
      </a> - In 5 minute, for free!
    </div>
  `);
}

function page_not_found(){
  let body = document.querySelector('body');
  let uri = location.pathname+location.search;
  html_elm_frag_append(body, `
    <h1>Page ${uri} 404 page not found</h1>
    <a href=/
      style="display: inline-block; padding: 14px 28px; background-color: #0066ff; color: white; text-decoration: none; border-radius: 8px; font-weight: bold; box-shadow: 0 4px 12px rgba(0,0,0,0.15); transition: all 0.2s ease;">
      Return home
    </a>
  `);
}

// a domain with no website: shows the message of its value
function page_message(message){
  document.querySelector('body').appendChild(
    html_elm('h1', {textContent: message}));
}

function page_error(error){
  console.error(error);
  load_error(error, {title: 'Lif Error'});
  return error;
}

async function lif_kv_get(key){
  let url = qs_append(location.origin+'/.lif.net/lif_kv', {key});
  let res = await fetch(url);
  if (res.status!=200)
    return {error: 'failed lif kv: '+res.status};
  let kv = await res.json();
  if (!kv)
    return {error: 'failed invalid lif kv'};
  if (kv.not_found)
    return;
  if (!kv.val)
    return {error: 'failed invalid lif kv'};
  return kv.val;
}

// A webapp given by ?webapp= is played on a tmp domain. The tmp domain
// itself is the gateway that gives the webapp its domain (tmp.js).
// webapp: 'github:user/repo', or the pkg given to boot_app() as JSON:
// '{"lif": {"webapp": "github:user/repo", ...}}'
function tmp_webapp_url(webapp){
  return location.protocol+'//tmp.'+location.host+'/'+qs_enc({webapp});
}

// The address a redirect domain leads to: the redirect, with the path, the
// query and the hash of the visited address passed on. The path is appended
// with its '/', unless the redirect ends with a '/'.
function redirect_url(redirect){
  let u = new URL(redirect, location);
  if (location.pathname!='/'){
    u.pathname += location.pathname.slice(
      u.pathname.endsWith('/') ? 1 : 0);
  }
  for (let [k, v] of new URLSearchParams(location.search))
    u.searchParams.append(k, v);
  if (location.hash)
    u.hash = location.hash;
  return ''+u;
}

async function webapp_resolve(){
  let v, sub;
  if (sub = lif_domain_parse(location.hostname).sub){
    let name = sub;
    if (v = hosts[name])
      return {webapp: v};
    let name_prefix = name.split('--')[0];
    if (v = hosts[name_prefix])
      return {webapp: v};
    v = await lif_kv_get('dns/'+name_prefix);
    if (v?.error)
      return v;
    if (!v)
      return {page: ()=>page_domain_not_found(sub)};
    // webapp: a npm: or git: link, or the pkg given to boot_app()
    if (v.webapp)
      return {webapp: v.webapp};
    if (v.site) // fallback backwards compat before 01-Dec-2026
      return {webapp: v.site};
    if (v.redirect)
      return {redirect: redirect_url(v.redirect)};
    if (v.message)
      return {page: ()=>page_message(v.message)};
    return {error: 'invalid missing webapp kv', whois: true};
  }
  // root domain: http://localhost https://lifcoin.org
  let path = location.pathname.slice(1);
  // a webapp as the path: https://lifcoin.org/github:user/repo
  if (/^(git|github|gitlab|npm):/.test(path))
    return {redirect: tmp_webapp_url(path)};
  if (path)
    return {page: ()=>page_not_found()};
  let q = new URLSearchParams(location.search);
  if (v=q.get('webapp'))
    return {redirect: tmp_webapp_url(v)};
  let qe = [...q.entries()];
  if (qe.length==1 && qe[0][0] && !qe[0][1])
    return {redirect: tmp_webapp_url(qe[0][0])};
  let redirect = hosts[''].redirect;
  let u = new URL(redirect, location);
  u.protocol = location.protocol;
  if (u.hostname.endsWith('.lif'))
    u.hostname = u.hostname.replace(/\.lif$/, '.'+location.hostname);
  u.port = location.port;
  return {redirect: ''+u};
}

async function sw_update_refresh(){
  let sw = navigator.serviceWorker;
  if (!sw.controller)
    return;
  console.log('checking for a service worker update');
  sw.controller.postMessage({type: 'sw_boot_terminate_pending'});
  let reg = await sw.getRegistrations();
  try {
    await Promise.all(reg.map(r=>r.update()));
  } catch(err){
    console.error(err);
  }
}

async function wait_timeout(timeout, promise){
  let ret;
  await Promise.any([
    (async function(){ ret = await promise; })(),
    esleep(timeout),
  ]);
  return ret;
}

async function kernel_admin(cmd){
  if (!await wait_timeout(2000, fetch('/.lif/kernel/'+cmd)))
    console.log('failed /.lif/kernel/'+cmd);
}
async function load_reload(){
  await wait_timeout(2000, sw_update_refresh());
  window.location.reload(true);
}
// Reload: as a restart of the kernel. its memory caches are cleared
async function do_load_retry(){
  await kernel_admin('memory_clear');
  await load_reload();
}
// Clear cache and reload: also what the kernel stored is deleted
async function do_load_retry_clear(){
  await kernel_admin('cache_clear');
  if ($lif.boot.sw_reset_reload)
    return $lif.boot.sw_reset_reload();
  await load_reload();
}
// index.html has an empty icon, so that the browser does not request one
// before the kernel is loaded. An application may replace it with its own.
async function life(){
  html_favicon_set('/.lif/npm/lif-kernel/favicon.ico');
  let w = await webapp_resolve();
  if (w?.error)
    return page_error(w.error);
  if (w.redirect){
    window.location = w.redirect;
    return;
  }
  if (w.page)
    return await w.page();
  let l = load_progress();
  try {
    return await $lif.boot.boot_app(
      typeof w.webapp=='string' ? {lif: {webapp: w.webapp}} : w.webapp);
  } catch(err){
    l.remove();
    load_error(err, {title: 'Error loading', retry: do_load_retry,
      retry_clear: do_load_retry_clear});
  } finally {
    l.remove();
  }
}

await life();

export default life;
