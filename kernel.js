// LIF Kernel: Service Worker BIOS (Basic Input Output System)
export const lif_version = '2026.12.5';
let D = 0; // debug
const $lif = globalThis.$lif ||= {};
const is_browser = globalThis.process?.versions?.node===undefined;

const util = await import('./util.js');
const {str, OE, OA, OV, assert, ecache, json_cp, ewait, Donce,
  _path_ext, path_starts, qs_enc, qs_append, uri_dec,
  T_url_parse, str_to_buf, eslow, Scroll, assert_eq, assert_obj_f,
} = util;
const {ipc_postmessage} = await import('./rpc.js');
const {lfile_ver_from_base, lfile_to_sw_passthrough, lpm_in_test,
  file_ctype, ctype_get,
  url_uri_type, T_npm_to_lfile, T_lfile_to_npm, lfile_imp_rel,
  lfile_parse, npm_parse, T_lfile_lmod, lmod_str,
  T_lfile_parse, T_lmod_parse, T_lfile_str, T_lmod_str,
  lfile_ver_missing, lfile_ver_final,
  pkg_import_lookup, pkg_exports_lookup, pkg_web_exports_lookup,
  pkg_patches_lmod, patch_replace_line, patches_lfiles, patches_has,
  pkg_transform_type, npm_ver_lookup, patch_json, lfile_is_perm, imp_uri,
} = await import('./lpm.js');
const {reg_cache_enable, gh_ver, reg_get, reg_http_get,
  reg_db_init, reg_ver_npm, reg_ver_git, reg_memory_clear,
} = await import('./reg.js');
const {tr_tsx_to_js, tr_js_to_meta} = await import('./ast.js');
const {qw} = str;
const clog = console.log.bind(console);
const cerror = console.error.bind(console);
const cwarn = console.warn.bind(console);
const json = JSON.stringify;
const sha256 = await import('./sha256.js');
// where the kernel itself fetches its files from: the server, or a cdn
let lif_kernel_base;
// boot.js for a page and for a worker: by the kernel, as index.html does:
// one url, so one copy of it
let boot_js = '/.lif/npm/lif-kernel/boot.js';

let g_indexedDB = globalThis.indexedDB;
let g_caches = globalThis.caches;
// micro idb npm implementation, that works also on storageBuckets
function idb_wrap(request){
  return new Promise((resolve, reject)=>{
    request.onsuccess = ()=>resolve(request.result);
    request.onerror = ()=>reject(request.error);
  });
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
let idb_api = {
  openDB: async function(name, version, callbacks={}){
    const {upgrade} = callbacks;
    await storage_wait;
    const request = g_indexedDB.open(name, version);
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

let cache_ver = 35;
let storage_bucket;
// set by db_delete() (cache clear): the storage is being deleted and opened
// again. storage users wait for it
let storage_wait;
async function storage_bucket_init(){
  let storageBuckets = navigator.storageBuckets; // chrome >=122
  if (!storageBuckets)
    return;
  storage_bucket = await storageBuckets.open('lif-bucket-v'+cache_ver, {
    persisted: false,
    durability: 'relaxed',
  });
  g_indexedDB = storage_bucket.indexedDB;
  g_caches = storage_bucket.caches;
}
await storage_bucket_init();

let db_wait, db_cur;
function db_upgrade(db, table, opt){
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
function db_open(){ // use storageBuckets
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
async function db_close(){
  let wait = db_wait;
  db_wait = undefined;
  if (!wait)
    return;
  try {
    (await wait).close();
  } catch(err){}
}

// the memory caches are emptied, as at a start of the worker. The db is not
// touched. The page is to be reloaded after it
function memory_clear(){
  function cc(table){
    for (let k in table)
      delete table[k];
  }
  cc(lpm_pkg_t);
  cc(lpm_file_t);
  cc(meta_sent_t);
  reg_memory_clear();
  cache_opt.refresh_tm = cache_opt_app.refresh_tm =
    cache_opt_local.refresh_tm = Date.now();
}

async function caches_delete_all() {
  return await g_caches.keys().then(names=>
    Promise.all(names.map(name => g_caches.delete(name)))
  );
}

function db_delete(){
  memory_clear();
  return storage_wait = storage_delete(storage_wait);
}

async function storage_delete(prev){
  await prev;
  // close what we hold: an open connection blocks the delete
  await db_close();
  app_db_close();
  cache_store.cache = null;
  cache_store.inited = 0;
  try {
    if (navigator.storageBuckets){
      // the bucket holds it all: the indexedDBs and the caches.
      // its handles are dead once its deleted, so open it again
      await navigator.storageBuckets.delete('lif-bucket-v'+cache_ver);
      await storage_bucket_init();
    } else {
      g_indexedDB.deleteDatabase('lif-kernel-v'+cache_ver);
      g_indexedDB.deleteDatabase('lif-kernel-app');
      await caches_delete_all();
    }
  } catch(err){
    clog('failed deleting storage', err);
  }
  await cache_store_init();
}

// 0 no-cache, 1 cache registry, 2 cache http/https, 3 cache local
let cache_enable = 1;
let cache_not_exist = 1;
reg_cache_enable(cache_enable);

function cache_lmod(lmod){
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

async function cache_get(table, k, opt){
  let db = await db_open();
  let v = await db.get(table, k);
  if (opt?.cache=='check'){
    if (cache_opt.refresh_tm && v.cache_tm<cache_opt.refresh_tm)
      return;
  }
  return v;
}

async function cache_set(table, v, k){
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
let cache_opt = {refresh_tm: Date.now()};
// the versions of the dependencies: they are kept in the db (reg_ver of
// reg.js), and are asked again only by a hard reload, not by the start of
// the worker
let cache_opt_ver = {refresh_tm: 0};
// the version of the webapp: asked again also at the start of the worker
let cache_opt_app = {refresh_tm: Date.now(), no_cache: true};
let cache_opt_local = {refresh_tm: Date.now()};
function cache_refresh(hard){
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

// the refresh of the version of an npm/git lmod: of the webapp, or of a
// dependency
function ver_opt(lmod){
  let is_app = lpm_app && str.starts(lpm_app, 'npm/', 'git/') &&
    lmod_pkg_id(lmod)==lmod_pkg_id(lpm_app);
  if (is_app)
    return cache_opt_app;
  // a version table of npm that is older than the publish of the webapp may
  // lack versions the webapp was published with
  if (lpm_app_date>cache_opt_ver.refresh_tm && lmod.startsWith('npm/'))
    return {...cache_opt_ver, refresh_tm: lpm_app_date};
  return cache_opt_ver;
}

function sha256_hex(v){
  if (typeof v=='string')
    v = new sha256.Buffer(str_to_buf(v));
  else if (v instanceof ArrayBuffer)
    v = new sha256.Buffer(v);
  return sha256.digest(v).toHex();
}

// the lmod of the webapp: set before its resolved (ver_opt())
let lpm_app;
let lpm_pkg_app;
// dep_at_publish: the dependencies of the webapp are as they were at the
// date the webapp was published (lpm_app_date). 0: the latest ones.
// dep_at_publish of the boot pkg sets it for a webapp.
// npm: the version that existed then. git: the last commit then of a
// branch (or of no name). A tag and a commit id of git are not changed.
let webapp_dep_at_publish = 0;
// the date the webapp was published: an npm dependency resolves to a version
// that existed then. undefined: no limit
let lpm_app_date;
let app_init_wait = ewait();
let lpm_pkg_root;
let lpm_pkg_t = {};
let lpm_file_t = {};

// an override of lfile: of the pkg itself, or of the nearest parent
function lpm_over_lookup(lpm_pkg, lfile){
  for (let p = lpm_pkg; p; p = p.parent){
    let l = pkg_import_lookup({lmod_self: p.lmod, pkg: p.pkg, lfile});
    if (l.over)
      return l.over;
  }
}

// As npm: an override (of the pkg, or of a parent) comes before the
// dependencies of the pkg itself.
function lpm_import_lookup({lpm_pkg, lfile}){
  function ret_err(err){
    D && clog('lpm_import_lookup('+lpm_pkg.lmod+') imp '+lfile+': '+err);
  }
  let D = 0;
  let u;
  if (!(u = lfile_parse(lfile)))
    return ret_err('invalid lpm uri import');
  if (!lfile_ver_missing(u))
    return lfile;
  let _lfile = lfile_ver_from_base(lfile, lpm_pkg.lmod);
  if (_lfile)
    return _lfile;
  let is_peer, builtin;
  let resolved = lpm_over_lookup(lpm_pkg, lfile);
  if (!resolved){
    // self: optional -> reg -> peer -> dev
    let l = pkg_import_lookup({lmod_self: lpm_pkg.lmod, pkg: lpm_pkg.pkg,
      lfile});
    resolved = l.optional || l.reg || l.peer || l.dev;
    is_peer = !l.optional && !l.reg && !!l.peer;
    builtin = !!resolved && lpm_pkg.lmod==lmod_builtin;
  }
  // parents: what self left open (nothing, a peer, or another npm name
  // without a version): over and then reg
  for (let p = lpm_pkg.parent; p; p = p.parent){
    if (resolved && !is_peer){
      let ru = lfile_parse(resolved);
      if (!ru || ru.reg!='npm' || !lfile_ver_missing(ru))
        break;
    }
    let name = is_peer ? lfile : resolved || lfile;
    let over = name!=lfile && lpm_over_lookup(p, name);
    if (over){
      resolved = over;
      is_peer = false;
      continue;
    }
    let l = pkg_import_lookup({lmod_self: p.lmod, pkg: p.pkg, lfile: name});
    if (l.reg){
      resolved = l.reg;
      is_peer = false;
      builtin = p.lmod==lmod_builtin;
    }
  }
  if (!resolved)
    return ret_err('imp missing');
  // a nodejs module that nobody declared, given by the built-in pkg (net ->
  // lif-kernel/net): lif-kernel itself is the one the pkg and its parents
  // use
  if (builtin)
    return lpm_import_lookup({lpm_pkg, lfile: resolved}) || resolved;
  return resolved;
}

function tr_import_lpm({imp, imported, lfile_self, pkg}){
  let v = lfile_imp_rel(imp, lfile_self);
  let q = {};
  q.imp = imported?.join(',') || '';
  v += qs_enc(q);
  return v;
}

function tr_mjs_import(f){
  let s = Scroll(f.js), v, _v;
  for (let d of f.meta.imports||[]){
    let imp = d.module;
    if (url_uri_type(imp)=='rel'){
      let qs = d.is_json ? '?json' : '?mjs';
      s.splice(d.start, d.end, json(imp+qs));
      continue;
    }
    _v = tr_import_lpm({imp, imported: d.imported,
      lfile_self: f.lfile, pkg: f.lpm_pkg.pkg});
    if (d.imported_dyn){
      let dyn = d.imported_dyn;
      let name = f.js.slice(dyn.name_start, dyn.name_end);
      let lif_name = '__lif_'+name;
      s.splice(dyn.name_start, dyn.name_end, lif_name);
      s.splice(dyn.stmt_end, dyn.stmt_end,
        ` const ${name} = $lif.boot.import_cjs_namespace(${lif_name});`);
    }
    s.splice(d.start, d.end, json(_v));
    continue;
  }
  for (let d of f.meta.imports_dyn||[])
    s.splice(d.start, d.end, 'import_lif');
  return s.out();
}

function file_tr_mjs_worker(f, opt){
  let uri_s = json('/.lif/'+f.lfile);
  // double space between await and import, to prevent tr import_module
  let js = `
    let lif_worker = {
      queue: [],
      cb: e=>{
        console.log('push worker message queue');
        lif_worker.queue.push(e);
      }
    };
    globalThis.addEventListener('message', lif_worker.cb);
    // Chrome 148 Worker bug: must use dynamic import() to force correct order
    // see also lif-coin/browser/node_env.js
    let lif = (await  import(${json(boot_js)})).default;
    let importScripts = (...mods)=>lif.boot._importScripts(import.meta.url, mods);
    let import_lif = function(){
      return globalThis.$lif.boot.import_esm(import.meta.url, arguments);
    };
    let mod = await import_lif(${json('/.lif/'+f.lfile)});
    globalThis.removeEventListener('message', lif_worker.cb);
    lif_worker.queue.forEach(e=>globalThis.dispatchEvent(e));
  `;
  return js;
}

function file_tr_mjs(f, opt){
  let uri_s = json('/.lif/'+f.lfile);
  let tr = tr_mjs_import(f);
  let slow = 0; // has problem with lif-kernel/util.js
  let pre = '', post = '';
  let _import = f.meta.imports?.length;
  if (opt?.worker)
    return file_tr_mjs_worker(f, opt);
  if (f.meta.imports_dyn?.length)
    pre += `let import_lif = function(){ return globalThis.$lif.boot.import_esm(import.meta.url, arguments); }; `;
  if (slow)
    pre += `let slow = globalThis.$lif.boot.util.eslow(5000, 'load module '+import.meta.url); `;
  if (slow)
    post += `slow.end(); `;
  let _tr = tr;
  if (tr.startsWith('#!')) // #!/usr/bin/node shebang
    _tr = '//'+tr;
  return pre+_tr+post;
}

function mjs_import_cjs(path, q){
  let imported = q.get('imp')?.split(',').filter(i=>i);
  let js = '';
  if (q.has('worker')){
    // double space between await and import, to prevent tr import_module
    js += `let $lif_message = {q: [], fn: e=>$lif_message.q.push(e)}; `;
    js += `globalThis.addEventListener('message', $lif_message.fn); `;
    js += `let lif = (await  import(${json(boot_js)})).default; `;
  }
  js += `let exports = (await globalThis.$lif.boot.require_cjs_async(null, ${json(path)}));\n`;
  if (q.has('worker')){
    js += `globalThis.removeEventListener('message', $lif_message.fn); `;
    js += `$lif_message.q.forEach(e=>globalThis.dispatchEvent(e)); `;
  }
  imported?.forEach(i=>js += `export const ${i} = exports.${i};\n`);
  js += `export const __esModule = exports.__esModule;\n`; // unused
  js += `export const __es_lif_cjs = true;\n`;
  js += `if (exports.__esModule && exports.default) exports = exports.default;\n`;
  js += `export default exports;\n`;
  return js;
}

function mjs_import_amd(path, q){
  let imported = q.get('imp')?.split(',').filter(i=>i);
  let uri_s = json(path);
  let js = '';
  js += `let exports = await globalThis.$lif.boot.import_amd(null, [${uri_s}]);\n`;
  imported?.forEach(i=>js += `export const ${i} = exports.${i};\n`);
  js += `export const __esModule = exports.__esModule;\n`; // unused
  js += `export const __es_lif_cjs = true;\n`;
  js += `export default exports;\n`;
  return js;
}

function mjs_import_mjs(export_default, path){
  let _path = json(path);
  let js = `export * from ${_path};\n`;
  if (export_default)
    js += `export {default} from ${_path};\n`;
  return js;
}

function pkg_alt_get(pkg, file){
  let ext = _path_ext(file);
  // this can cause a bug if imported dir/list.ts which needs
  // dir/list.ts/index.js or dir/list.ts.js loaded
  if (ext && str.is(ext, 'js', 'ts', 'jsx', 'tsx', 'css'))
    return;
  let alt = pkg.lif?.alt || ['.js', '/index.js'];
  if (alt.find(e=>file.endsWith(e)))
    return;
  return alt;
}

let max_redirect = 8;
function assert_lmod(lmod){
  T_lmod_parse(lmod);
}

async function npm_ver_resolve({log, lmod}){
  let u = T_lmod_parse(lmod);
  assert(!lfile_ver_final(u));
  assert(u.reg=='npm');
  let pv = await reg_ver_npm({log, lmod: u.reg+'/'+u.name,
    opt: ver_opt(lmod)});
  if (pv.not_exist)
    return pv;
  let ver = npm_ver_lookup({pkg_ver: pv, date: lpm_app_date,
    range: u.ver.slice(1)});
  if (!ver)
    throw Error('failed lmod '+u.lmod+' getting pkg_ver list');
  u.ver = '@'+ver;
  return T_lmod_str(u);
}

// the date the webapp was published: of its version of npm, of its commit
// of git. lmod: of the resolved webapp. a local webapp has none
async function webapp_date({log, lmod}){
  let u = T_lmod_parse(lmod);
  let date;
  if (u.reg=='git')
    date = (await reg_ver_git({log, lmod, opt: ver_opt(lmod)})).date;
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

async function lpm_ver_resolve({log, lfile}){
  let u = T_lfile_parse(lfile);
  let lmod = u.lmod;
  let v;
  if (u.reg=='npm'){
    if (u.ver_type=='final')
      return;
    v = await npm_ver_resolve({log, lmod});
  } else if (u.reg=='git'){
    if (u.ver_type=='final')
      return;
    v = await reg_ver_git({log, lmod, opt: ver_opt(lmod),
      date: lpm_app_date});
    if (!v.not_exist)
      v = v.lmod;
  } else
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
async function lpm_file_get({log, lfile, opt={}}){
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
  let reg = await reg_get({log, lfile, opt});
  lpm_file.reg = reg; // for logging
  lpm_file.url = reg.url; // for logging
  if (reg.err)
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

function path_append(lfile, add){
  return lfile.at(-1)=='/' && add[0]=='/' ? lfile+add.slice(1) : lfile+add;
}
async function lpm_file_get_alt({log, lfile, alt}){
  let first;
  alt = ['', ...(alt||[])];
  for (let a of alt){
    let f = await lpm_file_get({log, lfile: path_append(lfile, a),
      opt: {must_exist: false}});
    first ||= f;
    f = {...f};
    f.alt = a;
    if (f.not_exist)
      continue; // next alt
    if (!f.err)
      return f; // file found
    if (f.err)
      throw Error('fetch failed '+lfile+' '+(f.url||''));
  }
  cerror('module('+log.mod+(alt.length>1 ? ' alt '+alt.join(' ') : '')+
    ') failed fetch not exist '+lfile);
  return first; // not_exist
}

// lif.patches: {"mod": {"./file": {<patch system>: ...}}}
// patch systems: json (merge into a JSON file), replace_line (replace whole
// lines of a text file).
// p.patches: lif.patches of package p keyed by lmod (pkg_patches_lmod).
// lookup the module with and without version, in the module itself (a
// package may patch its own files) and in all its parents. the outermost
// parent wins
// patches_t: the lfiles patched by the lif.patches of the loaded packages
// (see lpm.js). a patched lfile is never read from, nor written to,
// cache_store
let patches_t = {};
function patches_add(patches){
  for (let lfile of patches_lfiles(patches))
    patches_t[lfile] = 1;
}

// the cached result of an alias holds facts of its final file (its meta,
// has it a default export): not used if the final file is patched
function response_final_patched(response){
  let v = response.headers.get('lif-redirect');
  return !!v && patches_has(patches_t, v);
}

function lpm_patch_lookup(lpm_pkg, file){
  let u = T_lmod_parse(lpm_pkg.lmod);
  u.ver = '';
  let lmod_no_ver = T_lmod_str(u);
  let patch, patch_p;
  for (let p = lpm_pkg; p; p = p.parent){
    let files = p.patches?.[lpm_pkg.lmod] || p.patches?.[lmod_no_ver];
    let v;
    if (!(v=files?.[file]))
      continue;
    patch = v;
    patch_p = p;
  }
  if (!patch)
    return;
  return {patch, patch_p};
}

async function lpm_patch_file(f, lfile, lpm_pkg){
  let file = '.'+T_lfile_parse(lfile).path;
  let v = lpm_patch_lookup(lpm_pkg, file);
  if (!v)
    return;
  let {patch, patch_p} = v;
  let text = await f.blob.text();
  if (patch.replace_line){
    let res = patch_replace_line(text, patch);
    for (let from of res.missing){
      cerror('patch '+lfile+' by '+patch_p.lmod+': line not found: '
        +from.substring(0, 80));
    }
    text = res.text;
  } else if (patch.json){
    let _json;
    try {
      _json = patch_json(JSON.parse(text), patch);
    } catch(err){
      cerror('patch '+lfile+' by '+patch_p.lmod+': invalid JSON');
      return;
    }
    text = json(_json);
  } else {
    cerror('patch '+lfile+' by '+patch_p.lmod+': unknown patch system',
      patch);
    return;
  }
  f.blob = new Blob([text]);
  f.h_body = null;
  f.cache = false;
}

async function lpm_file_get_follow({log, lfile, lpm_pkg, alt}){
  D && clog('lpm_file_get_follow', lfile);
  let pkg;
  let f = {lfile, lpm_pkg, log};
  pkg = f.pkg = lpm_pkg.pkg;
  lpm_pkg.log ||= log;
  if (lpm_pkg.redirect)
    return OA(f, {redirect: lpm_pkg.redirect+T_lfile_parse(lfile).path});
  let path = T_lfile_parse(lfile).path;
  let _path = pkg_exports_lookup(pkg, '.'+path);
  if (_path && _path!='.'+path){
    let _uri;
    if (_path[0]=='.')
      _uri = T_lfile_lmod(lfile)+_path.slice(1);
    else
      _uri = T_npm_to_lfile(_path);
    D && clog('redirect export '+lfile+' -> '+_uri);
    return OA(f, {redirect: _uri});
  }
  if (alt)
    alt = pkg_alt_get(pkg, lfile);
  let f_get = await lpm_file_get_alt({log, lfile, alt});
  f.f_get = f_get; // for logging
  if (f_get.not_exist)
    return f_get;
  if (f_get.lfile!=lfile){
    D && clog('redirect alt '+lfile+' -> '+f_get.alt);
    return OA(f, {redirect: f_get.lfile});
  }
  f.blob = f_get.blob;
  f.h_body = f_get.h_body;
  f.url = f_get.url; // for logging
  f.cache = f_get.cache;
  await lpm_patch_file(f, lfile, lpm_pkg);
  return f;
}

function lpm_patch_pkg_json(lpm_pkg){
  let v = lpm_patch_lookup(lpm_pkg, './package.json');
  if (!v)
    return;
  let {patch, patch_p} = v;
  lpm_pkg.pkg_orig = lpm_pkg.pkg;
  let pkg = patch_json(json_cp(lpm_pkg.pkg), patch);
  if (!pkg){
    cerror('failed patch_json '+lpm_pkg.lmod+' by '+patch_p.lmod,
      patch);
    return;
  }
  lpm_pkg.pkg = pkg;
}

let allow_no_package_json = true;
async function lpm_pkg_get({log, lmod, lmod_self}){
  let is_c = cache_lmod(lmod);
  // let opt = is_c || lmod=='local/.lif.boot/' ? {} : cache_opt;
  let opt; // lpm_pkg cleared upon every page load
  return await ecache({table: lpm_pkg_t, id: lmod, opt},
    async function run(lpm_pkg)
{
  D && clog('lpm_pkg_get', lmod, lmod_self);
  lpm_pkg.lmod = lmod;
  let u = T_lmod_parse(lmod);
  let lpm_self;
  if (lmod_self){
    assert_lmod(lmod_self);
    lpm_self = lpm_pkg_t[lmod_self];
  }
  if (!lpm_self)
    lpm_self = lpm_pkg_app || lpm_pkg_root || lpm_pkg_builtin;
  assert(lpm_self, 'module('+lmod+') req before app set');
  // add to tree
  for (let p=lpm_self; p; p = p.parent)
    assert(lpm_pkg!=lpm_self, 'cyclic lpm_self');
  lpm_pkg.parent = lpm_self;
  lpm_self.child.push(lpm_pkg);
  lpm_pkg.child = [];
  lpm_pkg.log = log;
  lpm_pkg.parent_mod = lmod_self;
  // resolve ver
  let ver = await lpm_ver_resolve({log, lfile: lmod});
  if (ver){
    if (ver.redirect)
      D && clog('lpm_pkg_get '+lmod+' -> '+ver.redirect);
    if (ver.not_exist)
      cerror('lpm_pkg_get '+lmod+' ver not exist');
    return OA(lpm_pkg, ver);
  }
  // fetch pkg
  let pkg_json = lmod+'/package.json';
  let f = await lpm_file_get({log, lfile: pkg_json,
    // only a package of npm must have a package.json
    opt: {must_exist: u.reg=='npm' && !u.submod}});
  if (f.not_exist){
    if (u.reg!='git' || u.submod || u.ver_type!='final' ||
      !allow_no_package_json)
    {
      lpm_pkg.not_exist = f.not_exist;
      cerror('lpm_pkg_get('+pkg_json+') not found');
      return lpm_pkg;
    }
    let v = await reg_ver_git({log, lmod, opt: ver_opt(lmod)});
    if (!v){
      lpm_pkg.not_exist = true;
      cerror('lpm_pkg_get('+lmod+' raw) not found');
      return lpm_pkg;
    }
    cwarn('using raw package without package.json');
    // minimal valid package.json
    f = {blob: new Blob([json({name: u.name.replaceAll('/', '-')})])};
  }
  if (f.err)
    throw f.err;
  lpm_pkg.blob = f.blob;
  let body = await lpm_pkg.blob.text();
  try {
    lpm_pkg.pkg = JSON.parse(body);
  } catch(err){
    throw Error('lmod('+pkg_json+') invalid JSON: '+err);
    lpm_pkg.pkg = {};
    clog('failed parse package.json', pkg_json);
  }
  // check for package.json overrides
  lpm_patch_pkg_json(lpm_pkg);
  lpm_pkg.patches = pkg_patches_lmod(lpm_pkg.pkg, lpm_pkg.lmod);
  patches_add(lpm_pkg.patches);
  return lpm_pkg;
}); }

let local_dev_redirect_t = {
  'git/github.com/lif-zone/lif-coin@latest': 'local/lif-coin/',
  'git/github.com/lif-zone/lif-kernel@latest': 'local/.lif.lif-kernel/',
  'git/github.com/lif-zone/lif-os@latest': 'local/lif-os/',
  'git/github.com/lif-zone/lif-net@latest': 'local/lif-net/',
};
let local_dev_enable;
if (local_dev_enable)
  clog('local dev enabled');
function lpm_local_dev_redirect(imp){
  if (!local_dev_enable)
    return imp;
  let v;
  for (let [from, to] of OE(local_dev_redirect_t)){
    if (v = path_starts(imp, from)){
      let _imp = to+v.rest;
      clog('local dev redirect', imp, '->', _imp);
      return _imp;
    }
  }
  return imp;
}

// npm/lif-os/basic.js:
// import 'npm/components/file.js'
// lpm_pkg_resolve:
// - if lmod_self:
//   - name check vs base:
//     - same name & ver: npm/react@1.2.3 part of lmod_self: npm/react@1.2.3
//       FINAL: load pkg npm/react@1.2.3
//       no need to resolve. can just load package
//     - same name: local/lif-os/ part of lmod_self: local/lif-os/
//       FINAL: load pkg local/lif-os/
//       no need to resolve. can just load package
//     - ver complete: npm/react part of lmod_self: npm/react@1.2.3
//       -> redir to @1.2.3
//   - load lmod_self npm/lif-os -> local/lif-os/
//   - is lif-os/basic in lmod_self pkg dependencies?
// - is lif-os/basic in app_main and root? (local/lif-os/)
// Example imp scheduler from react-dom@18.3.1:
// - not same base name
// - check local/--boot/ - not there
// - load npm/react-dom@18.3.1 pkg. find dep scheduler, return redirect to
//   scheduler@0.23.2
// Example imp npm/components from npm/lif-os (-> local/lif-os)
// - not same base name
// - check local/--boot/ - found dep (should be forceDependencies):
//   npm/lif-os -> local/lif-of/
// - load npm/lif-os --> need to get to local/lif-os/
// - check componenets in local/lif-of/package.json
async function lpm_pkg_resolve({log, imp, lmod_self}){
  D && clog('lpm_pkg_resolve', imp, lmod_self);
  assert_lmod(imp);
  let lpm_self;
  if (lmod_self){
    assert_lmod(lmod_self);
    // same module, empty ver and base completes it? use base to complete ver
    let _imp = lfile_ver_from_base(imp, lmod_self);
    if (_imp && _imp!=imp)
      return {redirect: _imp};
    // different modules: load pkg, and lookup imports.
    lpm_self = await lpm_pkg_resolve({log, imp: lmod_self});
    if (lpm_self.not_exist)
      return {not_exist: true};
    // same package?
    if (lmod_self==imp)
      return lpm_self;
  } else if (imp=='npm/lif-kernel'){
    // /.lif/npm/lif-kernel/: the files of the kernel itself. By the built-in
    // pkg, whatever the root pkg and the app say
    lpm_self = lpm_pkg_builtin;
  } else
    lpm_self = lpm_pkg_app || lpm_pkg_root || lpm_pkg_builtin;
  // lookup for imports in parent
  let imp_lfile = T_lfile_str(T_lmod_parse(imp));
  let _imp = lpm_import_lookup({lpm_pkg: lpm_self, lfile: imp_lfile});
  if (_imp)
    _imp = T_lfile_lmod(_imp);
  let lmod =_imp || imp;
  // load the module, even if redirect later, so its loaded with lmod_self
  let lpm_pkg = await lpm_pkg_get({log, lmod, lmod_self: lpm_self.lmod});
  // local dev: allow to force modules to load from local
  if (local_dev_enable && _imp)
    _imp = lpm_local_dev_redirect(_imp);
  // located import, and it got changed
  if (_imp && _imp!=imp)
    return {redirect: _imp};
  return lpm_pkg;
}

async function lpm_file_resolve({log, imp, alt}){
  D && clog('lpm_file_resolve', imp);
  let path = T_lfile_parse(imp).path;
  let lpm_pkg = await lpm_pkg_resolve({log, imp: T_lfile_lmod(imp)});
  if (lpm_pkg.not_exist)
    return {not_exist: true};
  if (lpm_pkg.redirect)
    return {redirect: lpm_pkg.redirect+path};
  let lfile = lpm_pkg.lmod+path;
  let lpm_file = await lpm_file_get_follow({log, lfile, lpm_pkg, alt});
  return lpm_file;
}

async function lpm_pkg_resolve_follow({log, imp}){
  try {
    let _imp = imp, lpm_pkg;
    for (; imp;){
      lpm_pkg = await lpm_pkg_resolve({log, imp});
      if (lpm_pkg.not_exist)
        return lpm_pkg;
      if (!(imp = lpm_pkg.redirect))
        return lpm_pkg;
    }
    return lpm_pkg;
  } catch(err){
    cerror(err);
    throw err;
  }
}

async function lpm_file_resolve_follow({log, imp, alt}){
  D && clog('lpm_file_resolve_follow '+imp);
  let res = {};
  for (let i=0; i<max_redirect; i++){
    let f = await lpm_file_resolve({log, imp, alt});
    if (f.not_exist){
      res.not_exist = f.not_exist; // can have both redirect+not_exist
      return res;
    }
    if (f.redirect){
      if (!enable_follow)
        return {redirect: f.redirect};
      res.redirect = f.redirect;
      (res.redirects ||= []).push(f.redirect); // just for debug log
      imp = f.redirect;
      continue;
    }
    if (res.redirect){
      res.redirect_file = f;
      return res;
    }
    return f;
  }
  return {not_exist: true, err: 'max redirects'};
}

async function lpm_import_get({log, imp, lmod_self}){
  D && clog('lpm_import_get', imp, lmod_self);
  let lpm_pkg = await lpm_pkg_resolve_follow({log, imp: lmod_self});
  if (lpm_pkg.not_exist)
    return lpm_pkg;
  if (lpm_pkg.redirect)
    throw Error('lpm_import_get redirect: '+lmod_self+' -> '+lpm_pkg.redirect);
  let v;
  if (lpm_pkg.pkg.name && (v=path_starts(imp, lpm_pkg.pkg.name)))
    return {redirect: lmod_self+v.rest};
  let lfile = T_npm_to_lfile(imp);
  let _imp = lpm_import_lookup({lpm_pkg, lfile});
  if (!_imp)
    _imp = lfile;
  let ver = await lpm_ver_resolve({log, lfile: _imp});
  if (ver){
    if (ver.not_exist){
      cerror('import('+lpm_pkg.lmod+') missing: '+imp);
      return {not_exist: 'missing import'};
    }
    D && clog('lpm_import_get '+imp+' -> '+ver.redirect);
    _imp = ver.redirect;
  }
  // lpm_pkg_resolve() needed for connecting lmod_self<->imp in module list
  let res = await lpm_pkg_resolve({log, imp: T_lfile_lmod(_imp), lmod_self});
  if (res.not_found)
    return res;
  return {redirect: _imp};
}

let coi_set_headers = h=>{
  // COI: Cross-Origin-Isolation, required for SharedArrayBuffer
  h['cross-origin-embedder-policy'] = 'require-corp';
  h['cross-origin-opener-policy'] = 'same-origin';
  h['cross-origin-resource-policy'] = 'cross-origin';
};

// fetch event.request.destination strings:
// audio, audioworklet, document, embed, fencedframe, font, frame, iframe,
// image, json, manifest, object, paintworklet, report, script,
// sharedworker, style, track, video, worker, xslt
function response_send({body, ext, ctype, cache, final}){
  let v, opt = {}, h = {};
  if (!ctype){
    let ct = ctype_get(ext);
    if (!ct){
      D && Donce('ext '+ext, ()=>clog('no ctype for '+ext));
      ct = ctype_get('text');
    }
    ctype = ct.ctype;
  }
  h['content-type'] = ctype;
  // added 'immutable' - but did not seem to assist in caching
  h['cache-control'] = cache ? 'public, max-age=31536000' : 'no-cache';
  if (cache){
    h['etag'] = 'fixed-etag'; // XXX put sha256
    // these two are probably useless
    h['date'] = new Date().toUTCString();
    h['last-modified'] = 'Sat, 01 Jan 2000 00:00:00 GMT';
  }
  // result of an alias: the lfile of its final file
  if (final)
    h['lif-redirect'] = final;
  coi_set_headers(h);
  opt.headers = new Headers(h);
  return new Response(body, opt);
}

let cache_store = {
  // performance - loading lif-os from git, in linux:
  // cache-store 1st   2nd    3rd
  // enable      14.2s 8s     5.7s
  // disable     24s   10.5s  8s
  enable: cache_enable,
  inited: 0,
  cache: null,
};

async function cache_store_init(){
  let cs = cache_store;
  if (!cs.enable || cs.inited)
    return;
  cs.cache = await g_caches.open('lif-cache-v'+cache_ver);
  cs.inited = true;
}
is_browser && await cache_store_init();

async function cache_store_get(request){
  let cs = cache_store;
  if (!cs.enable || request.method!='GET')
    return;
  await storage_wait;
  let response = await cs.cache.match(request);
  if (!response)
    return;
  D && clog('cache_store hit', request.url);
  return response;
}

async function cache_store_set(request, response){
  let cs = cache_store;
  if (!cs.enable || request.method!='GET')
    return;
  if (0 && !response.headers.get('etag'))
    return;
  D && clog('cache_store set', request.url);
  await storage_wait;
  await cs.cache.put(request, response.clone());
  return response;
}

function lpm_redirect({f, qs, lfile}){
  let q = new URLSearchParams(qs);
  let l = lfile_parse(f.redirect);
  if (f.q){
    for (let [k, v] of OE(f.q))
      q.set(k, v);
  }
  let redirect = qs_append('/.lif/'+f.redirect, q);
  D && clog('lpm_redirect '+lfile+' -> '+f.redirect, qs+' -> '+q);
  return {redirect};
}

async function tr_tsx_to_js_cache({tsx, type, h_tsx}){
  h_tsx ||= sha256_hex(tsx);
  let c = await cache_get('tsx_to_js', [h_tsx]);
  if (c && c?.type[type])
    return {js: c.js, h_js: c.h_js};
  let js = tr_tsx_to_js({tsx, type});
  let h_js = sha256_hex(js);
  let _type = c?.type && c.js==js ? c.type : {};
  _type[type] = true;
  cache_set('tsx_to_js', {type: _type, h_tsx, js, h_js}); // bg - no need to await
  return {js, h_js};
}

async function file_tsx_to_js(f){
  if (f.js)
    return f.js;
  let type = _path_ext(f.lfile);
  let path = T_lfile_parse(f.lfile).path;
  let v;
  if (v=pkg_transform_type(f.lpm_pkg.pkg, path))
    type = v;
  let body = await f.blob.text();
  if (str.is(type, 'jsx', 'ts', 'tsx')){
    ({js: f.js, h_js: f.h_js} = await tr_tsx_to_js_cache({
      tsx: body, h_tsx: f.h_body, type}));
  } else {
    f.js = body;
    f.h_js = f.h_body;
  }
  return f.js;
}

async function file_js_to_meta(f){
  if (f.meta)
    return f.meta;
  if (f.js.err)
    return f.meta = {err: f.js.err};
  let h_js = f.h_js || sha256_hex(f.js);
  let meta = await cache_get('js_to_meta', [h_js]);
  if (meta)
    return f.meta = meta;
  f.meta = tr_js_to_meta(f.js);
  cache_set('js_to_meta', {h_js, ...f.meta}); // bg - no need for await
  return f.meta;
}

async function responce_tr_send({f, qs, lfile}){
  if (f.not_exist)
    return {not_exist: true};
  let is_imp = lfile.includes('/.lif.imp/');
  let ext = _path_ext(lfile);
  let q = new URLSearchParams(qs);
  if (f.redirect){
    if (!f.redirect_file)
      return lpm_redirect({f, qs, lfile});
    if (q.has('mjs')){
      q.delete('mjs');
      q.set('imp', '');
    }
    lfile = f.redirect;
    f = f.redirect_file;
  }
  if (q.has('json'))
    ext = 'json';
  let cache = f.cache===false || is_imp ? 0 : 1;
  if (!q.has('mjs') && !q.has('imp') && !q.has('cjs') && !q.has('amd'))
    return {body: f.blob, ext, cache};
  if (str.is(ext, 'json', 'css', 'wasm', 'text'))
    return {body: f.blob, ext, cache};
  ext = 'js';
  let v;
  let js = await file_tsx_to_js(f);
  let meta = await file_js_to_meta(f);
  if (meta.err)
    return {body: f.blob, ext, err: 'meta err: '+meta.err};
  let type = meta.type;
  let worker = q.has('worker');
  // mjs - mjs importing an mjs module
  // cjs - mjs importing a cjs module
  // amd - mjs importing an amd module
  // imp - mjs importing an mjs/cjs/amd module
  //       a middle re-export module to solve 302 double import
  if (q.has('mjs')){
    if (type=='cjs')
      return {body: mjs_import_cjs('/.lif/'+lfile, q), ext};
    if (type=='amd')
      return {body: mjs_import_amd('/.lif/'+lfile, q), ext};
    return {body: file_tr_mjs(f, {worker}), ext, cache};
  }
  if (q.has('imp') && (type=='mjs' || !type)){
    return {body: mjs_import_mjs(meta.export_default,
      '/.lif/'+lfile+'?mjs'+(worker?'&worker':'')), ext, cache};
  }
  if (q.has('cjs') || (q.has('imp') && type=='cjs'))
    return {body: mjs_import_cjs('/.lif/'+lfile, q), ext};
  if (q.has('amd') || (q.has('imp') && type=='amd'))
    return {body: mjs_import_amd('/.lif/'+lfile, q), ext};
  throw Error('invalid lpm file type '+type+' '+lfile+' '+qs);
  return {err: 'invalid lpm file type '+type+' '+lfile+' '+qs};
}

let enable_follow = true;
async function fetch_lpm_follow({log, imp, qs}){
  let v, f, redirect, _imp = imp;
  let q = new URLSearchParams(qs);
  let u = T_lfile_parse(imp);
  let alt = q.has('imp') || q.has('mjs') || q.has('meta');
  if (v=str.starts(u.path, '/.lif.imp/')){
    f = await lpm_import_get({log, lmod_self: u.lmod, imp: v.rest});
    if (!enable_follow || !f.redirect)
      return f;
    imp = redirect = f.redirect;
  }
  f = await lpm_file_resolve_follow({log, imp, alt});
  if (redirect && !f.redirect){
    if (f.not_exist)
      return {not_exist: true, redirect};
    return {redirect_file: f, redirect};
  }
  return f;
}

async function meta_require({log, lfile_self, imp, lfiles, sent}){
  let v = str.starts(imp_uri('/.lif/'+lfile_self, imp), '/.lif/');
  if (!v)
    return;
  try {
    await meta_lfile({log, lfile: v.rest, lfiles, sent});
  } catch(err){
    // not sent: boot.js requests it, and gets the error
    D && clog('meta '+lfile_self+' require('+imp+'): '+err);
  }
}

// ?meta: the lfile of a CJS/AMD require and the lfiles its requires
// lead to, in one JSON: {lfiles: {lfile: entry}}. entry:
// {redirect: lfile} | {meta, text} | {not_exist: true} | {err}
// (no text for an mjs file: the browser imports it).
// The requested lfile is always there. The others: only if not yet sent to
// this client. Never cached: boot.js keeps the entries in memory (lfiles_t).
// 0: for debug. an answer holds only the requested lfile (and the file its
// redirect leads to), not the lfiles its requires lead to
let enable_meta_follow = 1;
let meta_sent_t = {}; // client id -> {lfile: 1}: lfiles sent to it
async function meta_file({log, lfile, f, e, lfiles, sent}){
  let meta, type = file_ctype(f.lfile);
  if (type!='js')
    meta = {type}; // not js/jsx/ts/tsx
  else {
    await file_tsx_to_js(f);
    meta = await file_js_to_meta(f);
  }
  if (meta.type!='mjs')
    e.text = await f.blob.text();
  e.meta = meta;
  if (!enable_meta_follow || str.is(meta.type, 'mjs', 'amd'))
    return;
  let wait = [];
  for (let req of meta.requires||[]){
    // only a require that always runs. a conditional one: boot.js evaluates
    // its condition, and requests it
    if (req.type!='program' || req.cond)
      continue;
    wait.push(meta_require({log, lfile_self: lfile, imp: req.module,
      lfiles, sent}));
  }
  await Promise.all(wait);
}

async function meta_lfile({log, lfile, lfiles, sent, force}){
  if (lfiles[lfile] || !force && sent[lfile])
    return;
  sent[lfile] = 1;
  let e = lfiles[lfile] = {};
  let f = await fetch_lpm_follow({log, imp: lfile, qs: '?meta'});
  if (f.not_exist)
    return void(e.not_exist = true);
  if (f.err)
    return void(e.err = ''+f.err);
  if (!f.redirect)
    return await meta_file({log, lfile, f, e, lfiles, sent});
  e.redirect = f.redirect;
  let _lfile = f.redirect;
  if (!f.redirect_file || lfiles[_lfile] || sent[_lfile])
    return;
  sent[_lfile] = 1;
  await meta_file({log, lfile: _lfile, f: f.redirect_file,
    e: lfiles[_lfile] = {}, lfiles, sent});
}

async function fetch_lpm_meta({log, imp, client}){
  let sent = meta_sent_t[client] ||= {};
  let lfiles = {};
  await meta_lfile({log, lfile: imp, lfiles, sent, force: true});
  // an lfile that failed: not sent
  for (let [lfile, e] of OE(lfiles)){
    if (OE(e).length)
      continue;
    delete lfiles[lfile];
    delete sent[lfile];
  }
  return {body: json({lfiles}), ext: 'json'};
}

async function fetch_lpm_file({log, imp, qs}){
  let u = T_lfile_parse(imp);
  if (str.is(u.reg, 'bitcoin', 'lifcoin'))
    return await lpm_file_get({log, lfile: imp, opt: {ctype: true, cache: 'pass'}});
  let f = await fetch_lpm_follow({log, imp, qs});
  let res = await responce_tr_send({f, qs, lfile: imp});
  if (res && f.redirect && f.redirect_file)
    res.final = f.redirect;
  return res;
}

function response_redirect({redirect, cache}){
  return Response.redirect(redirect);
}

async function send_res({err, not_exist, redirect, blob, body, ext, ctype,
  path, cache, final})
{
  body ||= blob;
  if (err && body==undefined){
    cerror('req '+path+': '+err);
    return new Response(''+err, {status: 500, statusText: ''+err});
  }
  if (not_exist){
    cerror('not found: '+path);
    return new Response('not found', {status: 404, statusText: 'not found'});
  }
  let v;
  if (cache)
    cache = (v=str.starts(path, '/.lif/')) && cache_lmod(v.rest);
  if (redirect)
    return response_redirect({redirect, cache});
  if (body)
    return response_send({body, ext, ctype, cache, final});
  throw Error('invalid fetch_lpm response');
}

function request_is_doc(request){
  return str.is(request.destination, 'document', 'iframe', 'frame') ||
    request.mode=='navigate';
}

function fetch_request_document(request){
  if (!request_is_doc(request))
    return request;
  const headers = new Headers(request.headers);
  let v;
  if ((v=headers.has('sec-fetch-dest'))!=null)
    headers.set("lif-dest", v);
  if ((v=headers.has('sec-fetch-mode'))!=null)
    headers.set("lif-mode", v);
  return new Request(request, {headers});
}

async function fetch_pass(request, type){
  g_stats.fetch.pass++;
  let url = request.url;
  let slow = eslow('fetch_pass');
  try {
    D && clog('fetch '+type+': '+url);
    return await fetch(request); // type=='external' ? {mode: 'no-cors'} : {}
  } catch(err){
    D && clog('failed fetch_pass '+type+' '+url+': '+err);
    return Response.error();
  } finally {
    slow.end();
  }
}

async function webapp_load({log, webapp, dep_at_publish}){
  let lmod_webapp = T_npm_to_lfile(webapp);
  let _lpm_app = lpm_app = T_lfile_lmod(lmod_webapp);
  let _lpm_pkg_app;
  let slow = eslow('app_pg lpm_get');
  try {
    _lpm_pkg_app = await lpm_pkg_resolve_follow({log, imp: _lpm_app});
  } catch(err){
    cerror('webapp_load  '+webapp, err);
    return {err};
  } finally {
    slow.end();
  }
  if (_lpm_pkg_app.not_exist){
    cerror('webapp_load not found: '+webapp);
    return {err: 'app not found: '+_lpm_app};
  }
  if (dep_at_publish){
    try {
      lpm_app_date = await webapp_date({log, lmod: _lpm_pkg_app.lmod});
    } catch(err){
      cerror('webapp_load date '+webapp, err);
      return {err};
    }
  }
  lpm_pkg_app = _lpm_pkg_app;
  let pkg = lpm_pkg_app.pkg;
  let webapp_f = lfile_parse(lmod_webapp).path.slice(1);
  if (!webapp_f)
    webapp_f = pkg.lif?.webapp||pkg.webapp;
  if (!webapp_f)
    return {ok: true};
  let v;
  while (v=str.starts(webapp_f, './'))
    webapp_f = v.rest;
  let res = {ok: true, webapp: T_lfile_to_npm(_lpm_app+'/'+webapp_f)};
  clog('webapp_load complete: '+res.webapp);
  return res;
}

// builtin nodejs APIs in browser: browserify:
// versions of npm shims
// https://github.com/browserify/browserify/blob/master/package.json
// mappong nodejs npm->browser npm shim
// app_pkg persistence: the browser stops an idle service worker and starts
// it again on the next request, which loses lpm_pkg_app/lpm_pkg_root. The
// last app_pkg is kept in indexedDB, and restored on service worker start.
// A loader app_pkg (lif.temp, eg. lif-kernel/hi.js) is not kept: its not the
// final application. db_delete() (cache clear) removes it, for a fresh start.
let app_db;
async function app_db_open(){
  if (app_db)
    return app_db;
  let slow = eslow({force: true, ms: 1000, msg: 'openDB lif-kernel-app'});
  app_db = await idb_api.openDB('lif-kernel-app', 1, {
    upgrade(db){
      db_upgrade(db, 'app_pkg', {});
    }
  });
  slow.end();
  return app_db;
}

function app_db_close(){
  app_db?.close();
  app_db = undefined;
}

async function app_pkg_save(boot_pkg){
  if (boot_pkg.lif?.temp)
    return;
  try {
    let db = await app_db_open();
    await db.put('app_pkg', boot_pkg, 'boot_pkg');
  } catch(err){
    cerror('failed saving app_pkg', err);
  }
}

async function app_pkg_load(){
  try {
    let db = await app_db_open();
    return await db.get('app_pkg', 'boot_pkg');
  } catch(err){
    cerror('failed loading app_pkg', err);
  }
}

// the pkgs that an import is resolved by are layers, each the parent of the
// next:
// - the built-in pkg (local/.lif.kernel/): of the kernel itself, there from
//   its start to its end. Its override of lif-kernel is where the files of
//   the kernel are, and where /.lif/npm/lif-kernel/ leads to.
// - the root pkg (local/.lif.boot/): what the page gave by boot_app().
// - the app: the package.json of the webapp, and the pkgs it depends on.
// What a pkg does not say is left to its parents (lpm_import_lookup()): a
// root pkg with its own lif-kernel is used, one without leaves it as it is.
let lmod_builtin = 'local/.lif.kernel/';
let lpm_pkg_builtin;
// the nodejs modules that lif-kernel gives (compat/): a quiet fallback. They
// are regular dependencies of the built-in pkg, not overrides: a pkg (or a
// parent of it) that declares its own net is not changed. One that imports
// net without declaring it gets compat/net.js, and not net of npm.
let builtin_nodejs = {
  net: 'npm:lif-kernel/net',
  tls: 'npm:lif-kernel/tls',
  dns: 'npm:lif-kernel/dns',
};
// lpm_pkg_t was emptied (an app is set): the built-in pkg is put back
function builtin_pkg_set(){
  if (!lpm_pkg_builtin){
    // shorten http/localhost:3000/.lif.lif-kernel -> local/.lif.lif-kernel/,
    // so its nicer visually in devtools
    let u = T_url_parse(lif_kernel_base);
    let base = u.origin==location.origin ? u.path : lif_kernel_base;
    // as an entry of ecache()
    let t = lpm_pkg_builtin = {id: lmod_builtin, tm: Date.now(),
      wait: ewait(), wait_complete: true, lmod: lmod_builtin,
      pkg: {lif: {overrides: {'lif-kernel': 'local:'+base+'//'},
        dependencies: builtin_nodejs}}};
    t.wait.return(t);
  }
  lpm_pkg_builtin.child = [];
  lpm_pkg_t[lmod_builtin] = lpm_pkg_builtin;
}

// https://github.com/browserify/browserify/blob/master/lib/builtins.js
let refrash_clear_cache = false;
async function _do_app_pkg(boot_pkg){
  boot_pkg = json_cp(boot_pkg);
  boot_pkg.lif ||= {}; // is this really needed?
  let lmod_root = 'local/.lif.boot/';
  let log = {lfile: lmod_root};
  // remove previous app setup
  lpm_app = undefined;
  lpm_pkg_app = undefined;
  lpm_app_date = undefined;
  lpm_pkg_root = undefined;
  lpm_pkg_t = {};
  builtin_pkg_set();
  patches_t = {};
  if (refrash_clear_cache)
    lpm_file_t = {};
  // init root pkg: a layer above the built-in pkg
  lpm_pkg_root = await ecache({table: lpm_pkg_t, id: lmod_root},
    async function run(lpm_pkg)
  {
    lpm_pkg.lmod = lmod_root;
    lpm_pkg.pkg = boot_pkg;
    lpm_pkg.patches = pkg_patches_lmod(boot_pkg, lmod_root);
    patches_add(lpm_pkg.patches);
    lpm_pkg.child = [];
    lpm_pkg.parent = lpm_pkg_builtin;
    lpm_pkg_builtin.child.push(lpm_pkg);
    return lpm_pkg;
  });
  // load webapp
  let webapp = boot_pkg.lif?.webapp || boot_pkg.webapp;
  if (!webapp){
    app_init_wait.return();
    return {ok: true};
  }
  let dep_at_publish = boot_pkg.lif.dep_at_publish ??
    boot_pkg.dep_at_publish ?? webapp_dep_at_publish;
  let res = await webapp_load({log, webapp, dep_at_publish});
  app_init_wait.return();
  return res;
}

let app_restore_wait;
async function app_restore(){
  let boot_pkg = await app_pkg_load();
  if (!boot_pkg)
    return;
  clog('restore app_pkg on sw start');
  try {
    await _do_app_pkg(boot_pkg);
  } catch(err){
    cerror('failed restore app_pkg', err);
  }
}

async function do_app_pkg(boot_pkg){
  await app_restore_wait;
  await app_pkg_save(boot_pkg);
  return await _do_app_pkg(boot_pkg);
}

function do_kernel_stats(){
  return g_stats;
}

async function lif_kernel_cache_clear(){
  await db_delete();
  return {ok: true, msg: 'cache cleared'};
}

function lif_kernel_modules(){
  let res = {};
  if (lpm_pkg_app)
    res.app_id = lpm_pkg_app.id;
  if (lpm_pkg_root)
    res.root_id = lpm_pkg_root.id;
  res.root = {};
  add(res.root, lpm_pkg_root?.child);
  let lpm_self = lpm_pkg_app || lpm_pkg_root;
  function add(res, root){
    for (let pkg of OV(root)){
      res[pkg.id] = {};
      add(res[pkg.id], pkg.child);
    }
  }
  clog(res);
  return res;
}

async function lif_kernel_admin(request, path, client_id){
  if (!path.startsWith('/.lif/kernel/'))
    return;
  g_stats.fetch.admin++;
  function do_err(err){
    return send_res({body: json({error: err}), ext: 'json', path});
  }
  if (!str.is(request.method, 'GET', 'HEAD', 'POST'))
    return do_err('lif_kernel_admin invalid method '+request.method);
  let args;
  if (request.method=='POST'){
    const req = request.clone();
    try {
      args = await req.json();
    } catch(err){
      return do_err('json error: '+err);
    }
  }
  let res;
  if (path=='/.lif/kernel/version')
    res = {version: lif_version, client_id};
  else if (path=='/.lif/kernel/status'){
    // index.html watches it, until boot.js is loaded. Before the kernel
    // runs, sw_boot.js answers it (module: 'sw_boot').
    res = {module: 'kernel', status: 'running', version: lif_version,
      progress: g_stats.fetch.done-g_stats.fetch.admin};
  } else if (path=='/.lif/kernel/app_pkg'){
    if (!args)
      return do_err('pkg_app missing args');
    res = await do_app_pkg(args);
  } else if (path=='/.lif/kernel/stats')
    res = do_kernel_stats();
  else if (path=='/.lif/kernel/cache_clear'){ // manual clear cache
    await app_restore_wait;
    res = await lif_kernel_cache_clear();
  } else if (path=='/.lif/kernel/memory_clear'){
    // as a restart of the worker: the page is to be reloaded after it
    await app_restore_wait;
    memory_clear();
    res = {ok: true, msg: 'memory cleared'};
  } else if (path=='/.lif/kernel/ver_refresh'){
    // the versions of the dependencies are asked again: the page is to be
    // reloaded after it
    cache_refresh(true);
    res = {ok: true, msg: 'versions refresh set'};
  } else if (path=='/.lif/kernel/modules') // show loaded modules
    res = lif_kernel_modules();
  else
    return do_err('lif_kernel_admin path not found '+path);
  return send_res({body: json(res), ext: 'json', path});
}

let g_stats = {
  fetch: {
    all: 0,
    lif: 0,
    pass: 0,
    admin: 0,
    done: 0, // answered (all of them)
  },
};
async function _kernel_fetch(event){
  let {request, request: {url}} = event;
  let u = T_url_parse(url);
  let ref = request.headers.get('referer');
  let external = u.origin!=location.origin;
  let path = uri_dec(u.path);
  let qs = u.search;
  let q = u.searchParams;
  let ext = _path_ext(path);
  let log = {
    mod: url+(ref && ref!=u.origin+'/' ? ' ref '+ref : ''),
    imp: url,
  };
  let is_reload = str.is(request.cache, 'no-cache', 'reload') ||
    request.mode=='navigate';
  let is_doc = request_is_doc(request);
  let v;
  D && clog('sw '+log.mod);
  // external and non GET requests
  g_stats.fetch.all++;
  if (external)
    return fetch_pass(request, 'external');
  if (v=await lif_kernel_admin(request, path, event.clientId))
    return v;
  if (request.method!='GET' && request.method!='HEAD')
    return fetch_pass(request, 'non-get');
  // the app that was restored on the start of the service worker
  await app_restore_wait;
  g_stats.fetch.lif++;
  log.imp = path;
  // chrome linux: F5 gives cache==no-cache for root document only.
  //   URL Enter: cache==default
  // chrome win: F5 and Enter give cache==reload, for all resources in page,
  //   not just root document.
  // so use mode==navigate and destination==document/iframe to limit refresh to
  // root document only.
  if (str.is(request.cache, 'no-cache', 'reload') &&
    (request.mode=='navigate' || is_doc))
  { 
    clog('cache_refresh', request.cache, request.mode, 
      request.destination, url);
    cache_refresh();
  }
  // LIF+local GET requests
  // LIF requests
  if (v=str.starts(path, '/.lif/')){
    let lfile = v.rest;
    log.imp = lfile;
    if (q.has('meta')){
      let res = await fetch_lpm_meta({log, imp: lfile,
        client: q.get('client')||event.clientId});
      return await send_res({...res, path});
    }
    // patched lfile: the cache may hold its result of before the patch
    if (lfile_is_perm(lfile) && !patches_has(patches_t, lfile)){
      let response = await cache_store_get(request);
      if (response && !response_final_patched(response))
        return response;
    }
    let res = await fetch_lpm_file({log, imp: lfile, qs});
    if (res.err)
      cerror('req '+url+': '+res.err);
    let response = await send_res({...res, path});
    // only what is read back from it (above): a perm lfile
    if (res.cache && lfile_is_perm(lfile))
      cache_store_set(request, response); // background: no need to await
    return response;
  }
  if (is_doc){
    // XXX add support for handling SPA: if (!is_reload) return spa_cache();
    // pkg.lif?.spa && str.is(request.destination, 'document', 'iframe')
    // for serve: const des = req.headers['sec-fetch-dest']=='docunment;
    // pkg.lif?.spa && str.is(dest, 'document', 'iframe')
    return await fetch_pass(fetch_request_document(request), 'doc');
  }
  // lif-kernel passthrough for local dev
  if (path_starts(url, lif_kernel_base))
    return await fetch_pass(request, 'lif-kernel');
  // local requests
  let _path;
  if (!lpm_pkg_app || !lpm_pkg_app.pkg)
    console.info('req before lpm_pkg_app init '+path);
  else if (_path = pkg_web_exports_lookup(lpm_pkg_app.pkg, '.'+path)){
    if (_path.startsWith('./')){
      _path = '/.lif/'+lpm_app+_path.slice(1);
      D && clog('redirect '+path+' -> '+_path);
      return Response.redirect(_path);
    }
    let lfile = T_npm_to_lfile(_path);
    return Response.redirect('/.lif/'+lfile);
  }
  D && clog('req default', url);
  let response = await fetch_pass(request, 'default');
  if (response.type=='error')
    return response;
  let h = Object.fromEntries(response.headers.entries());
  coi_set_headers(h);
  let headers = new Headers(h);
  return new Response(response.body,
    {headers, status: response.status, statusText: response.statusText});
}

async function kernel_fetch(event){
  let slow;
  let url = event.request.url;
  try {
    slow = eslow(15000, '_kernel_fetch '+url);
    let res = await _kernel_fetch(event);
    g_stats.fetch.done++;
    return res;
  } catch(err){
    cerror('kernel_fetch err '+url, err);
    return new Response(''+err, {status: 500, statusText: ''+err});
  } finally {
    slow.end();
  }
}

function test_kernel(){
  let t, pkg;
  t = (lpm_ver, v)=>assert_eq(v, gh_ver(lpm_ver));
  t('', '');
  t('@', '@');
  t('@1.2.3', '@1.2.3');
  t('@semver:=1.2.3', '@=1.2.3');
  0 && t('@^147a849fbc1', '@147a849fbc1'); // XXX git ^commitid
  let lpm_pkg = {lmod: 'npm/self@1.2.3',
    pkg: {lif: {
      dependencies: {
        mod: 'local:/MOD//',
        mod2: '.lif/local/MOD/',
        http1: 'http://localhost:3000/MOD',
        http2: '.lif/http/localhost:3000/MOD/',
        react: '18.3.1',
        reactok: 'npm:react@18.3.1',
        reactbad: 'react@18.3.1', // currently not supported in NPM
        dir: './DIR',
        GIT: 'git://github.com/user/repo@v1',
        over: '99.9.9',
        glob2: '99.9.9',
        optional: '1.0.1',
        net: 'npm:nodejs/net',
        net2: 'npm:nodejs@1.2.3/net',
        galias: 'npm:gtarget/sub',
      },
      peerDependencies: {
        peer: '>=1.0.0',
        gpeer: '99.9.9',
        gpeerdev: '96.9.9',
        gpeer2: '14.0.1',
      },
      devDependencies: {
        dev: '2.0.0',
        gpeerdev: '97.9.9',
        gmod: '99.9.9',
      },
      optionalDependencies: {
        glob2: '14.0.0',
        optional: '1.0.0',
      },
      overrides: {
        gmod: '21.0.0',
        glob2: '15.0.0',
      },
    }},
    parent: {lmod: 'npm/par',
      pkg: {
        dependencies: {
          peer: '1.1.1',
          gparent: '99.9.9',
          gparent2: '99.9.9',
          gpeer: '13.0.1',
          gpeerdev: '13.0.1',
          gtarget: '1.0.0',
        },
        overrides: {
          over: '18.0.0',
          glob2: '99.9.9',
          gparent: '22.0.0',
          nodejs: 'local:/nodejs//',
        },
      },
      parent: {lmod: 'npm/gpar',
        pkg: {overrides: {gtarget: '2.0.0'}},
      },
    },
  };
  t = (lfile, v)=>{
    lpm_in_test(1);
    assert_eq(v, lpm_import_lookup({lpm_pkg, lfile}));
    lpm_in_test(0);
  };
  t('npm/self/dir/main.tsx', 'npm/self@1.2.3/dir/main.tsx');
  t('npm/mod/dir/main.tsx', 'local/MOD//dir/main.tsx');
  t('npm/mod2/dir/main.tsx', 'local/MOD//dir/main.tsx');
  t('npm/http1/dir/main.tsx', 'http/localhost:3000/MOD//dir/main.tsx');
  t('npm/http2/dir/main.tsx', 'http/localhost:3000/MOD//dir/main.tsx');
  t('npm/react', 'npm/react@18.3.1');
  t('npm/react@16.3.1', 'npm/react@16.3.1');
  t('npm/react/file.js', 'npm/react@18.3.1/file.js');
  t('npm/reactok', 'npm/react@18.3.1');
  t('npm/reactbad');
  t('local/file', 'local/file');
  t('npm/dir', 'npm/self@1.2.3/DIR');
  t('npm/peer', 'npm/peer@1.1.1');
  t('npm/over', 'npm/over@18.0.0');
  t('npm/gmod', 'npm/gmod@21.0.0');
  t('npm/gparent', 'npm/gparent@22.0.0');
  t('npm/gparent2', 'npm/gparent2@99.9.9');
  t('npm/gpeer', 'npm/gpeer@13.0.1');
  t('npm/gpeer2', 'npm/gpeer2@14.0.1');
  t('npm/optional', 'npm/optional@1.0.0');
  t('npm/glob2', 'npm/glob2@15.0.0');
  t('npm/gpeerdev', 'npm/gpeerdev@13.0.1');
  t('npm/GIT/dir/file', 'git/github.com/user/repo@v1/dir/file');
  t('git/github.com/user/repo@vX', 'git/github.com/user/repo@vX');
  t('npm/net', 'local/nodejs//net');
  t('npm/galias', 'npm/gtarget@2.0.0/sub');
  t = (pkg, lfile, v)=>assert_eq(v, lpm_import_lookup({lpm_pkg: {pkg}, lfile}));
  t({dependencies: {'lif-kernel': 'local:/lif-kernel//'}}, 'npm/lif-kernel/util.js',
    'local/lif-kernel//util.js');
  // the nodejs modules of the built-in pkg
  let bi = {lmod: lmod_builtin, pkg: {lif: {
    overrides: {'lif-kernel': 'local:/K//'}, dependencies: builtin_nodejs}}};
  t = (pkg, lfile, v)=>assert_eq(v, lpm_import_lookup({
    lpm_pkg: {lmod: 'npm/app@1.0.0', pkg, parent: bi}, lfile}));
  t({}, 'npm/net', 'local/K//net');
  t({}, 'npm/tls', 'local/K//tls');
  t({}, 'npm/dns', 'local/K//dns');
  t({}, 'npm/events');
  t({dependencies: {net: '1.2.3'}}, 'npm/net', 'npm/net@1.2.3');
  t({peerDependencies: {net: '*'}}, 'npm/net', 'local/K//net');
  // lif-kernel of the app: an override is used, a dependency is not
  t({dependencies: {'lif-kernel': 'github:lif-zone/lif-kernel#main'}},
    'npm/net', 'local/K//net');
  t({overrides: {'lif-kernel': 'github:lif-zone/lif-kernel#main'}},
    'npm/net', 'git/github.com/lif-zone/lif-kernel@main/net');
  assert_eq('local/K//net', lpm_import_lookup({lpm_pkg: bi,
    lfile: 'npm/net'}));
  t = (file, alt, v)=>assert_obj_f(v, pkg_alt_get({lif: {alt}}, file));
  t('a/file.js', undefined, undefined);
  t('a/file', undefined, ['.js']);
  t('a/file.ts', undefined, undefined);
  t('a/file', ['.js'], ['.js']);
  t('a/file', ['.xjs', '.js'], ['.xjs', '.js']);
  t('a/file.xjs', ['.xjs', '.js'], undefined);
  t('a/file.ico', ['.xjs'], ['.xjs']);
  t('a/file.abcxyz', ['.xjs'], ['.xjs']);
}
test_kernel();

async function fetch_fn(url, opt){
  let event = {request: new Request(url, opt)};
  let response = await _kernel_fetch(event);
  return response;
}

let boot_chan;
export function boot(sw_boot){
  ({lif_kernel_base, local_dev_enable} = sw_boot);
  boot_chan = new ipc_postmessage();
  boot_chan.method('version', ()=>({version: lif_version}));
  boot_chan.method('app_pkg', async(arg)=>await do_app_pkg(arg));
  boot_chan.method('kernel_stats', ()=>do_kernel_stats());
  sw_boot.on_message = event=>{
    if (boot_chan.accept(event))
      return;
  };
  sw_boot.on_fetch = event=>kernel_fetch(event);
  builtin_pkg_set();
  app_restore_wait = app_restore();
  clog('lif kernel inited: '+lif_kernel_base
    +' sw '+sw_boot.version+' util '+util.version);
}

