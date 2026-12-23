// LICENSE_CODE JPL lif_fetch.js: '/.lif/...' for a page, with a kernel or with
// none: import {lif_fetch, lif_resolve} from 'lif-kernel/lif_fetch'
// With a kernel (boot.js) the kernel serves '/.lif/'. With none (a page of
// vite, of any server) lpm_fetch.js does it in the page: its loaded only
// then, at the first call.
const has_kernel = !!globalThis.$lif?.boot;
let lib;
const lib_get = ()=>lib ||= import('./lpm_fetch.js');

// fetch() of a '/.lif/...' url, also written 'lif:...'. With no kernel its
// the file as it is: no exports of package.json, no patches, no compile.
export async function lif_fetch(url){
  if (url.startsWith('lif:'))
    url = '/.lif/'+url.slice(4);
  if (has_kernel)
    return await fetch(url);
  return await (await lib_get()).lif_fetch(url);
}

// The address of a '/.lif/...' url, to put in a page (an icon, an image).
// With a kernel: the url itself. With none: an address of a cdn, or a blob:
// address of the content. undefined: not found, or failed
export async function lif_resolve(url){
  if (has_kernel)
    return url;
  return await (await lib_get()).lif_resolve(url);
}
