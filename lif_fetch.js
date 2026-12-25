// LICENSE_CODE JPL lif_fetch.js: '/.lif/...' for a page, with a kernel or with
// none: import {lif_fetch, lif_resolve} from 'lif-kernel/lif_fetch'
// With a kernel (boot.js) the kernel serves '/.lif/'. With none (a page of
// vite, of any server) lpm_fetch.js does it in the page: its loaded only
// then, at the first call.
// In nodejs: import 'lif-kernel/browser_env' before it: it gives the
// indexedDB that lpm_fetch.js keeps its cache in (compat/indexeddb.js).
const has_kernel = !!globalThis.$lif?.boot;
let lib;
const lib_get = ()=>lib ||= import('./lpm_fetch.js');

// 'lif:...' is '/.lif/...'
function lif_url(url){
  if (url.startsWith('lif:'))
    return '/.lif/'+url.slice(4);
  return url;
}

// fetch() of a '/.lif/...' url with no kernel.
// returns file as it is: no exports of package.json, no patches, no compile.
export async function lif_fetch(url){
  url = lif_url(url);
  if (has_kernel)
    return await fetch(url);
  return await (await lib_get()).lif_fetch(url);
}

// Translate the address of a '/.lif/...' url, to the CDN address.
// undefined: not found, or failed
export async function lif_resolve(url){
  url = lif_url(url);
  if (has_kernel)
    return url;
  return await (await lib_get()).lif_resolve(url);
}
