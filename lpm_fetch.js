// LICENSE_CODE JPL lpm_fetch.js: the files of '/.lif/...' names. The storage
// and the cache, the exact version of a package, and the fetch of a file.
// Of the kernel (kernel.js). Also of a page with no kernel: lif_fetch() and
// lif_resolve() here are what lif_fetch.js calls then.
let D = 0; // debug
const {str, assert, ecache, ewait, eslow, str_to_buf, _path_ext, uri_dec,
} = await import('./util.js');
const {T_lfile_parse, T_lmod_parse, T_lmod_str, lmod_str, lfile_ver_final,
  lfile_no_submod, npm_ver_lookup, ctype_get,
} = await import('./lpm.js');
const {reg_cache_enable, reg_get, reg_db_init, reg_ver_npm,
  reg_ver_npm_semver, reg_ver_git,
} = await import('./reg.js');
const sha256 = (await import('./sha256.js')).default;
const clog = console.log.bind(console);
const cerror = console.error.bind(console);
const cwarn = console.warn.bind(console);

// The storage: of the bucket, when the browser has storage buckets.
// wait: set by db_delete() of the kernel (cache clear): the storage is being
// deleted and opened again. storage users wait for it
export const storage = {indexedDB: globalThis.indexedDB,
  caches: globalThis.caches, wait: undefined};
export const cache_ver = 36;
// micro idb npm implementation, that works also on storageBuckets
function idb_wrap(request){
  let wait = ewait();
  request.onsuccess = ()=>wait.return(request.result);
  request.onerror = ()=>wait.throw(request.error);
  return wait;
}
function idb_wrap_db(raw_db){
  raw_db.get = (table, key)=>
    idb_wrap(raw_db.transaction(table).objectStore(table).get(key));
  raw_db.put = (table, val, key)=>
    idb_wrap(raw_db.transaction(table, 'readwrite')
      .objectStore(table).put(val, key));
  // the first row with a key that is not before key
  raw_db.first = async(table, key)=>(await idb_wrap(
    raw_db.transaction(table).objectStore(table)
    .openCursor(IDBKeyRange.lowerBound(key))))?.value;
  return raw_db;
}
export let idb_api = {
  openDB: async function(name, version, callbacks={}){
    const {upgrade} = callbacks;
    await storage.wait;
    const request = storage.indexedDB.open(name, version);
    // an upgrade waits until the other connections to the db are closed
    request.addEventListener('blocked', ()=>
      cwarn('openDB '+name+' v'+version+': blocked by an open connection'));
    if (upgrade){
      request.addEventListener('upgradeneeded', event=>{
        upgrade(request.result, event.oldVersion, event.newVersion,
          request.transaction, event);
      });
    }
    return idb_wrap_db(await idb_wrap(request));
  },
};

let storage_bucket;
export async function storage_bucket_init(){
  let storageBuckets = navigator.storageBuckets; // chrome >=122
  if (!storageBuckets)
    return;
  storage_bucket = await storageBuckets.open('lif-bucket-v'+cache_ver, {
    persisted: false,
    durability: 'relaxed',
  });
  storage.indexedDB = storage_bucket.indexedDB;
  storage.caches = storage_bucket.caches;
}
await storage_bucket_init();

let db_wait, db_cur;
export function db_upgrade(db, table, opt){
  let exist = db.objectStoreNames.contains(table);
  if (opt.del){
    if (exist)
      db.deleteObjectStore(table);
  } else if (opt.del_create){
    if (exist)
      db.deleteObjectStore(table);
    db.createObjectStore(table, opt);
  } else {
    if (!exist)
      db.createObjectStore(table, opt);
  }
}

// db_wait: one open for all callers. A caller that opens its own connection
// leaves it open forever, and an open connection blocks db_delete()
export function db_open(){ // use storageBuckets
  return db_wait ||= _db_open();
}

async function _db_open(){
  let slow = eslow({force: true, ms: 1000, msg: 'openDB lif-kernel'});
  let db = await idb_api.openDB('lif-kernel-v'+cache_ver, 1, {
    upgrade(db, old_ver, new_ver){
      let opt = {del_create: true};
      console.log('upgrade cache db '+old_ver+' -> '+new_ver);
      // its a cache: a new version of the db starts with empty tables
      db_upgrade(db, 'js_to_meta', {keyPath: ['h_js'], ...opt});
      db_upgrade(db, 'tsx_to_js', {keyPath: ['h_tsx'], ...opt});
      db_upgrade(db, 'lpm_file', {keyPath: ['lfile'], ...opt});
      // the tables of reg.js: the hashes, the versions, the filelists
      db_upgrade(db, 'reg_hash', {keyPath: ['sha256'], ...opt});
      db_upgrade(db, 'reg_git_sha1', {keyPath: ['git_sha1'], ...opt});
      db_upgrade(db, 'reg_git_sha256', {keyPath: ['git_sha256'], ...opt});
      db_upgrade(db, 'reg_ver', {keyPath: ['lmod'], ...opt});
      db_upgrade(db, 'reg_ver_commit', {keyPath: ['lmod', 'sha'], ...opt});
      db_upgrade(db, 'reg_filelist', {keyPath: ['lmod'], ...opt});
    }
  });
  slow.end();
  // another connection asks to upgrade the db (a newer kernel), or to
  // delete it: it waits until this one is closed
  db.addEventListener('versionchange', ()=>{
    cwarn('db lif-kernel versionchange: closing it');
    db.close();
    if (db_cur==db)
      db_wait = db_cur = undefined;
  });
  return db_cur = db;
}

// indexedDB does not delete a database that has an open connection: the
// delete waits until its closed
export async function db_close(){
  let wait = db_wait;
  db_wait = undefined;
  if (!wait)
    return;
  try {
    (await wait).close();
  } catch(err){}
}

// The webapp, as the kernel sets it. A page with no kernel has none.
// lmod: of the webapp. set before its resolved (ver_opt())
// date: the date the webapp was published: an npm dependency resolves to a
// version that existed then. undefined: no limit
export const lpm_app = {lmod: undefined, date: undefined};
// fast_semver does semver resolution at server. when disabled, the full
// version history is requested from npmjs.com, and resolved in reg.js.
// dep_at_publish cannot work when fast_semver enabled.
let enable_fast_semver = 1;
export const lpm_file_t = {};

// 0 no-cache, 1 cache registry, 2 cache http/https, 3 cache local
export let cache_enable = 1;
let cache_not_exist = 1;
reg_cache_enable(cache_enable);

export function cache_lmod(lmod){
  if (!cache_enable)
    return;
  if (str.starts(lmod, 'npm/', 'git/'))
    return cache_enable>=1;
  if (str.starts(lmod, 'http/', 'https/'))
    return cache_enable>=2;
  if (str.starts(lmod, 'local/'))
    return cache_enable>=3;
  return true;
}

export async function cache_get(table, k, opt){
  let db = await db_open();
  let v = await db.get(table, k);
  if (opt?.cache=='check'){
    if (cache_opt.refresh_tm && v.cache_tm<cache_opt.refresh_tm)
      return;
  }
  return v;
}

export async function cache_set(table, v, k){
  let db = await db_open();
  await db.put(table, {...v, cache_tm: Date.now()}, k);
}

async function cache_first(table, k){
  let db = await db_open();
  return await db.first(table, k);
}

reg_db_init({get: cache_get, set: cache_set, first: cache_first});

// reload F5: webapp (npm/git version recheck) and local files are reloaded
// hard reload: webapp and all deps are reloaded (npm/git  version recheck)
// refresh_tm: what is older than it is asked again.
// no_cache: from the source, not from the http cache of the browser.
// cache_opt: of a hard reload, and of the start of the worker
export let cache_opt = {refresh_tm: Date.now()};
// the versions of the dependencies: they are kept in the db (reg_ver of
// reg.js), and are asked again only by a hard reload, not by the start of
// the worker
let cache_opt_ver = {refresh_tm: 0};
// the version of the webapp: asked again also at the start of the worker
export let cache_opt_app = {refresh_tm: Date.now(), no_cache: true};
export let cache_opt_local = {refresh_tm: Date.now()};
export function cache_refresh(hard){
  let now = Date.now();
  cache_opt_app.refresh_tm = cache_opt_local.refresh_tm = now;
  if (!hard)
    return;
  cache_opt.refresh_tm = cache_opt_ver.refresh_tm = now;
  cache_opt.no_cache = cache_opt_ver.no_cache = true;
}

function lmod_pkg_id(lmod){
  let u = T_lmod_parse(lmod);
  u.submod = u.ver = '';
  return lmod_str(u);
}

function lmod_no_submod(lmod){
  let u = T_lmod_parse(lmod);
  u.submod = '';
  return lmod_str(u);
}

// the refresh of the version of an npm/git lmod: of the webapp, or of a
// dependency
export function ver_opt(lmod){
  let is_app = lpm_app.lmod && str.starts(lpm_app.lmod, 'npm/', 'git/') &&
    lmod_pkg_id(lmod)==lmod_pkg_id(lpm_app.lmod);
  if (is_app)
    return cache_opt_app;
  // a version table of npm that is older than the publish of the webapp may
  // lack versions the webapp was published with
  if (lpm_app.date>cache_opt_ver.refresh_tm && lmod.startsWith('npm/'))
    return {...cache_opt_ver, refresh_tm: lpm_app.date};
  return cache_opt_ver;
}

export function sha256_hex(v){
  if (typeof v=='string')
    v = new sha256.Buffer(str_to_buf(v));
  else if (v instanceof ArrayBuffer)
    v = new sha256.Buffer(v);
  return sha256.digest(v).toHex();
}

async function npm_ver_resolve({log, lmod}){
  let u = T_lmod_parse(lmod);
  assert(!lfile_ver_final(u));
  assert(u.reg=='npm');
  let range = u.ver.slice(1), opt = ver_opt(lmod), ver;
  // not the webapp itself: its version is to be the one of now.
  // not with a date (dep_at_publish): a cdn does not choose by a date
  if (enable_fast_semver && !lpm_app.date && opt!=cache_opt_app){
    ver = await reg_ver_npm_semver({log, lmod: u.reg+'/'+u.name, range,
      opt});
  }
  if (!ver){
    let pv = await reg_ver_npm({log, lmod: u.reg+'/'+u.name, opt});
    if (pv.not_exist)
      return pv;
    ver = npm_ver_lookup({pkg_ver: pv, date: lpm_app.date, range});
  }
  if (!ver)
    throw Error('failed lmod '+u.lmod+' getting pkg_ver list');
  u.ver = '@'+ver;
  return T_lmod_str(u);
}

// the commit of a ref of git (a branch, a tag, none). The version is of
// the package: the submod of lmod is put back on the result
async function git_ver_resolve({log, lmod}){
  let u = T_lmod_parse(lmod);
  assert(u.reg=='git');
  let v = await reg_ver_git({log, lmod: lmod_no_submod(lmod),
    opt: ver_opt(lmod), date: lpm_app.date});
  if (v.not_exist)
    return v;
  u.ver = T_lmod_parse(v.lmod).ver;
  return T_lmod_str(u);
}

// the date the webapp was published: of its version of npm, of its commit
// of git. lmod: of the resolved webapp. a local webapp has none
export async function webapp_date({log, lmod}){
  let u = T_lmod_parse(lmod);
  let date;
  if (u.reg=='git')
    date = (await reg_ver_git({log, lmod: lmod_no_submod(lmod),
      opt: ver_opt(lmod)})).date;
  else if (u.reg=='npm'){
    let pv = await reg_ver_npm({log, lmod: u.reg+'/'+u.name,
      opt: ver_opt(lmod)});
    date = +new Date(pv.time?.[u.ver.slice(1)]);
  } else
    return;
  if (!date)
    throw Error('no publish date of '+lmod);
  return date;
}

export async function lpm_ver_resolve({log, lfile}){
  let u = T_lfile_parse(lfile);
  let lmod = u.lmod;
  let v;
  if (u.ver_type=='final')
    return;
  if (u.reg=='npm')
    v = await npm_ver_resolve({log, lmod});
  else if (u.reg=='git')
    v = await git_ver_resolve({log, lmod});
  else
    return;
  if (v.not_exist){
    cerror('pkg not found: '+lmod);
    return v;
  }
  v += u.path;
  D && clog('redirect ver '+lfile+' -> '+v);
  return {redirect: v};
}

// http://localhost:3001/.lif/local/lif-os//public/Program%20Files/Xterm.js/xterm.css
export async function lpm_file_get({log, lfile, opt={}}){
  let is_c = opt.cache!='pass' && cache_lmod(lfile);
  if (is_c)
    opt = {...opt, ...cache_opt};
  // a local file has no version: a reload fetches it again
  else if (opt.cache!='pass' && lfile.startsWith('local/'))
    opt = {...opt, ...cache_opt_local};
  return await ecache({table: lpm_file_t, id: lfile, opt},
    async function run(lpm_file)
{
  D && clog('lpm_file_get', lfile);
  let f = is_c && await cache_get('lpm_file', [lfile]);
  if (f && (!f.not_exist || cache_not_exist))
    return f;
  // fetch the file
  lpm_file.lfile = lfile;
  lpm_file.log = log;
  // a registry has no submod: its a part of the path there
  let reg = await reg_get({log, lfile: lfile_no_submod(lfile), opt});
  lpm_file.reg = reg; // for logging
  lpm_file.url = reg.url; // for logging
  if (reg.error)
    return reg;
  if (reg.not_exist){
    f = {lfile, not_exist: true};
    // only a not_exist by the filelist is for sure. a 404 of a cdn may be
    // a temporary problem of the cdn: not stored
    cache_not_exist && is_c && reg.not_exist_perm &&
      cache_set('lpm_file', f);
    return f;
  }
  // create result lpm file, and cache it
  lpm_file.blob = reg.blob;
  if (opt.ctype)
    lpm_file.ctype = reg.ctype;
  if (is_c){
    // reg.js gives the sha256 of the content of a perm lfile
    let h_body = reg.sha256 ||
      sha256_hex(await lpm_file.blob.arrayBuffer());
    cache_set('lpm_file', {lfile, blob: lpm_file.blob,
      h_body, url: lpm_file.url});
  }
  return lpm_file;
}); }

// A page with no kernel: lif_fetch(), lif_resolve() (lif_fetch.js)
// The lfile of a '/.lif/...' url
function url_lfile(url){
  let path = uri_dec(new URL(url, globalThis.location).pathname);
  let v = str.starts(path, '/.lif/');
  assert(v, 'not a /.lif/ url: '+url);
  return v.rest;
}

// A file by its lfile, of the version that its name leads to: the lpm_file
// of lpm_file_get(), {not_exist} or {error}
async function lfile_get(lfile){
  let log = {mod: lfile, imp: lfile};
  let opt = {};
  // as fetch_lpm_file() of the kernel: its type is of the source (it has no
  // extension), and its not stored
  if (str.is(T_lfile_parse(lfile).reg, 'bitcoin', 'lifcoin'))
    opt = {ctype: true, cache: 'pass'};
  try {
    let v = await lpm_ver_resolve({log, lfile});
    if (v?.not_exist)
      return v;
    return await lpm_file_get({log, lfile: v?.redirect||lfile, opt});
  } catch(err){
    return {error: err};
  }
}

// the content type: of the source, else by the extension
function lfile_ctype(f, lfile){
  return f.ctype || (ctype_get(_path_ext(lfile))||ctype_get('text')).ctype;
}

// fetch() of a '/.lif/...' url: the file as it is. No exports of
// package.json, no patches, no compile. 404: not found. 500: failed, with
// the reason as its text
export async function lif_fetch(url){
  let lfile = url_lfile(url);
  let f = await lfile_get(lfile);
  if (f.error)
    return new Response(''+f.error, {status: 500});
  if (f.not_exist)
    return new Response('not found', {status: 404, statusText: 'not found'});
  return new Response(f.blob,
    {headers: {'content-type': lfile_ctype(f, lfile)}});
}

// The address of a '/.lif/...' url, to put in a page (an icon, an image):
// for a file of npm the address of the cdn it was fetched from, for another
// file a blob: address of its content (the address of a git cdn does not
// give the content type). undefined: not found, or failed
export async function lif_resolve(url){
  let lfile = url_lfile(url);
  let f = await lfile_get(lfile);
  if (f.error || f.not_exist)
    return void cerror('lif_resolve '+url+': '+(f.error||'not found'));
  if (lfile.startsWith('npm/') && f.url)
    return f.url;
  return URL.createObjectURL(new Blob([f.blob],
    {type: lfile_ctype(f, lfile)}));
}
