// LICENSE_CODE JPL vue.js - add-on: a .vue file (SFC) to a module.
// Loaded only when an app has a .vue file.
// The compiler is the browser build of @vue/compiler-sfc. It is to be of the
// vue of the app, or older.
// <style lang> (scss...), <style module> and <template lang> (pug...) are
// not supported.
const sfc_npm = '@vue/compiler-sfc@3.5.45/dist/compiler-sfc.esm-browser.js';
const {imp_uri} = await import('./lpm.js');
const {path_ext_split} = await import('./util.js');
const {sha256_hex} = await import('./lpm_fetch.js');
const json = JSON.stringify;
let sfc;

// The types of other files: defineProps<Props>() takes the props of the
// component from a type, and the type can be of another file, or of a
// package (its .d.ts). The compiler reads a file by a sync fs, and its
// browser build follows only a relative import. So:
// - the compiler is given a fs of one directory (t_dir), kept in memory
// - every import of a file given to it is replaced by a relative import of a
//   file of this directory, a type file: './lif_t_N'
// - a type file is fetched only when the compiler asked for it and did not
//   get it: the compile is then run again
// A type file is kept for one load of the app: see tr_vue_clear().
const t_dir = '/lif_t/';
let t_files = {}; // path -> text
let t_list = []; // N -> type file
let t_uris = {}; // the uri of an import (imp_uri()) -> type file
let t_missing; // the type files the compiler asked for, and are not loaded

// file: the type file an import leads to.
// lfile: the file that imports. spec: the import, as written in it.
// uri: of the import. name: its name in an import of a given text.
// Once it is loaded: path: its file. h: the hash of its text. imports: the
// type files its text imports
function t_file(lfile, spec){
  let uri = imp_uri('/.lif/'+lfile, spec);
  if (t_uris[uri])
    return t_uris[uri];
  let file = t_uris[uri] = {uri,
    name: 'lif_t_'+t_list.length+(spec.endsWith('.vue') ? '.vue' : '')};
  t_list.push(file);
  return file;
}

// The imports of a text lead to type files.
// specs: the .vue file itself: filled with type file name -> the import as
// written. Its import of 'vue' stays, unless it is an import type: the
// compiler looks for what is imported from 'vue'.
// Returns {text, imports: the type files}
function t_imports(text, lfile, specs){
  let imports = [];
  // XXX: by a regex, not a parser: use @babel/parser (sfc.babelParse())
  text = text.replace(/(\bfrom\s*|\bimport\s*\(\s*)(['"])([^'"\n]+)\2/g,
    (all, pre, q, spec, at)=>{
    // XXX: ugly: an import of 'vue' is told from an import type by a regex
    if (specs && spec=='vue' && !/^import\s+type\b/.test(
      text.slice(text.lastIndexOf('import', at))))
    {
      return all;
    }
    let file = t_file(lfile, spec);
    imports.push(file);
    if (specs)
      specs[file.name] = spec;
    return pre+q+'./'+file.name+q;
  });
  return {text, imports};
}

// deps: {uri: h}: the type files that are loaded, of imports and of what
// they import. h: '' of one with no types
function t_deps(imports, deps={}){
  for (let file of imports){
    if (!file.loaded || file.uri in deps)
      continue;
    deps[file.uri] = file.h||'';
    t_deps(file.imports||[], deps);
  }
  return deps;
}

// the imports of the output: as they were written
function t_imports_restore(text, specs){
  return text.replace(/\.\/(lif_t_\d+(\.vue)?)/g, (all, name)=>specs[name]);
}

// the ext the compiler is to find a type file by: it tells a .d.ts, a
// source file and a component apart by it
function t_ext(lfile){
  if (lfile.endsWith('.vue'))
    return '';
  if (/\.d\.(mts|cts|ts)$/.test(lfile))
    return '.d.ts';
  return lfile.endsWith('.tsx') ? '.tsx' : '.ts';
}

// The types of an import. uri: of the import (imp_uri()).
// opt.file({lfile, alt}): by the kernel: the first file there is of lfile,
// lfile+alt[0]...: {lfile, blob, h_body, lpm_pkg}, or none.
// - './file.js': file.d.ts. A .d.ts imports so, and there may be no file.js
// - else the file it leads to, or a t_alt of it
// - when that is a js: of the main of a package: the types of its
//   package.json. else its .d.ts
// Returns {lfile, h: the hash of its text, blob}, or none
const js_ext = ['.js', '.mjs', '.cjs'];
const t_alt = ['.d.ts', '.ts', '.tsx', '/index.d.ts', '/index.ts'];
let t_types_t = {}; // of this load of the app: uri -> t_types()
async function _t_types(uri, opt){
  let lfile = uri.slice('/.lif/'.length), s = path_ext_split(lfile), f;
  if (js_ext.includes(s.ext) && !lfile.includes('/.lif.imp/'))
    f = await opt.file({lfile: s.path+'.d.ts'});
  else
    f = await opt.file({lfile, alt: t_alt});
  if (f && js_ext.includes((s = path_ext_split(f.lfile)).ext)){
    let {pkg, lmod} = f.lpm_pkg, main = pkg.exports?.['.'];
    let pkg_types = main?.types || main?.import?.types || pkg.types ||
      pkg.typings;
    if (typeof pkg_types=='string' && lfile.endsWith('/.lif.imp/'+pkg.name))
      f = await opt.file({lfile: lmod+'/'+pkg_types.replace(/^\.\//, '')});
    else
      f = await opt.file({lfile: s.path+'.d'+s.ext.replace('js', 'ts')});
  }
  return f && {lfile: f.lfile, blob: f.blob,
    h: f.h_body || sha256_hex(await f.blob.text())};
}
function t_types(uri, opt){
  return t_types_t[uri] ||= _t_types(uri, opt);
}

// deps: see t_deps(). Whether they are the types of now
export async function tr_vue_deps_valid(deps, opt){
  let valid = await Promise.all(Object.entries(deps).map(async([uri, h])=>
    ((await t_types(uri, opt))?.h||'')==h));
  return valid.every(Boolean);
}

// opt: see _t_types()
async function t_load(file, opt){
  let types = await t_types(file.uri, opt);
  if (types){
    let {text, imports} = t_imports(await types.blob.text(), types.lfile);
    file.path = t_dir+file.name+t_ext(types.lfile);
    file.h = types.h;
    file.imports = imports;
    t_files[file.path] = text;
  }
  file.loaded = true;
}

// the type files are of a load of the app: the next one fetches them again
export function tr_vue_clear(){
  for (let path in t_files)
    sfc.invalidateTypeCache(path);
  t_files = {};
  t_list = [];
  t_uris = {};
  t_types_t = {};
}

const t_fs = {
  fileExists(path){
    let file = t_list[path.match(/^\/lif_t\/lif_t_(\d+)/)?.[1]];
    if (!file)
      return false;
    if (!file.loaded)
      t_missing.add(file);
    return file.path==path;
  },
  readFile: path=>t_files[path],
  realpath: path=>path,
};

// id: of the component, for the css of its <style scoped>.
// Returns {code, type: 'js' | 'ts' | 'tsx'}
function sfc_compile(vue, filename, id){
  let parse = text=>{
    let {descriptor, errors} = sfc.parse(text, {filename});
    if (errors.length)
      throw errors[0];
    return descriptor;
  };
  let d = parse(vue), scoped = d.styles.some(style=>style.scoped);
  let code = 'const __sfc__ = {};', lang, bindings;
  if (d.script || d.scriptSetup){
    ({content: code, lang, bindings} = sfc.compileScript(d, {id, isProd: true,
      inlineTemplate: true, genDefaultAs: '__sfc__', fs: t_fs}));
  }
  // with <script setup> the template is in the script
  if (d.template && !d.scriptSetup){
    let res = sfc.compileTemplate({source: d.template.content, filename, id,
      scoped, isProd: true, compilerOptions: {bindingMetadata: bindings}});
    if (res.errors.length)
      throw res.errors[0];
    code += '\n'+res.code.replace('export function render', 'function render')
      +'\n__sfc__.render = render;';
  }
  let css = '';
  for (let style of d.styles){
    if (style.lang && style.lang!='css' || style.module)
      throw Error('<style lang> and <style module> are not supported');
    let res = sfc.compileStyle({source: style.content, filename, id,
      scoped: style.scoped, isProd: true});
    if (res.errors.length)
      throw res.errors[0];
    css += res.code+'\n';
  }
  if (scoped)
    code += '\n__sfc__.__scopeId = '+json('data-v-'+id)+';';
  if (css){
    code += '\ndocument.head.appendChild(Object.assign('
      +'document.createElement("style"), {textContent: '+json(css)+'}));';
  }
  return {code: code+'\nexport default __sfc__;\n', type: lang||'js'};
}

// vue: the text of the .vue file. lfile: its lfile. id: see sfc_compile().
// opt: see _t_types().
// Returns {code, type, deps: see t_deps()} or {error}
export async function tr_vue({vue, lfile, id}, opt){
  sfc ||= await globalThis.import_npm(sfc_npm);
  let filename = t_dir+lfile.split('/').pop();
  let specs = {}, imports;
  ({text: vue, imports} = t_imports(vue, lfile, specs));
  for (;;){
    let res, err;
    t_missing = new Set();
    try {
      res = sfc_compile(vue, filename, id);
    } catch(e){
      err = e;
    }
    if (t_missing.size){
      await Promise.all([...t_missing].map(file=>file.wait ||=
        t_load(file, opt)));
      continue;
    }
    if (err)
      return {error: 'vue tr: '+err};
    res.code = t_imports_restore(res.code, specs);
    res.deps = t_deps(imports);
    return res;
  }
}
