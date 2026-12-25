// LICENSE_CODE JPL tailwind.js - add-on: a tailwind css file (tailwind 4) to
// the css of the page. Loaded only when an app imports a tailwind css.
// As the tailwind build for a browser (@tailwindcss/browser): the css is
// made of the classes that are on the page, and again when a new class
// comes. Unlike it: the css can @import the css of any package.
// tailwind is the one of the app (its dependency).
// @plugin and @config are not supported.
import {imp_uri, pkg_exports_lookup} from './lpm.js';
import {html_elm} from './util.js';
let lif = globalThis.$lif;

async function fetch_ok(uri){
  let res = await fetch(uri);
  if (!res.ok)
    throw Error('tailwind: failed fetch '+uri);
  return res;
}

// The css file an @import leads to. from: the uri of the css that imports.
// Of a package: its "style", as vite and webpack.
async function css_uri(id, from){
  if (id[0]=='.' || id[0]=='/')
    return imp_uri(from, id);
  let p = id.split('/'), name = p.splice(0, id[0]=='@' ? 2 : 1).join('/');
  let file = p.length ? './'+p.join('/') : '.';
  let pkg = await (await fetch_ok(imp_uri(from, name+'/package.json'))).json();
  let style = pkg_exports_lookup(pkg, file, {style: true}) || file;
  if (!style.endsWith('.css'))
    style += '.css';
  return imp_uri(from, name+'/'+style.replace(/^\.\//, ''));
}

// url(./file) of a css: the css moves into the page, so by its own place
function css_urls(css, uri){
  return css.replace(/url\((['"]?)(\.\.?\/[^'")]+)\1\)/g, (all, q, file)=>
    'url("'+new URL(file, new URL(uri, location)).pathname+'")');
}

async function css_load(uri){
  let res = await fetch_ok(uri);
  let path = new URL(res.url).pathname;
  return {path, base: path, content: css_urls(await res.text(), path)};
}

// uri: of the tailwind css file
export default async function tailwind(uri){
  let {compile} = await lif.boot.import_esm(uri, ['tailwindcss']);
  let css = await css_load(uri);
  let compiler = await compile(css.content, {base: css.base,
    loadStylesheet: async(id, base)=>await css_load(await css_uri(id, base)),
    // XXX: support @plugin and @config: import the js module
    loadModule(){
      throw Error('tailwind: @plugin and @config are not supported');
    }});
  let style = html_elm('style');
  document.head.appendChild(style);
  let classes = new Set(), added = [];
  let add = elm=>{
    for (let c of elm.classList){
      if (classes.has(c))
        continue;
      classes.add(c);
      added.push(c);
    }
  };
  let scan = node=>{
    if (node.nodeType!=1)
      return;
    add(node);
    for (let elm of node.querySelectorAll('[class]'))
      add(elm);
  };
  let build = ()=>{
    style.textContent = compiler.build(added);
    added = [];
  };
  scan(document.documentElement);
  build();
  // XXX: the classes of a shadow DOM are not seen: observe its root too
  new MutationObserver(records=>{
    for (let r of records){
      if (r.type=='attributes')
        add(r.target);
      else {
        for (let node of r.addedNodes)
          scan(node);
      }
    }
    if (added.length)
      build();
  }).observe(document.documentElement, {attributes: true,
    attributeFilter: ['class'], childList: true, subtree: true});
}
