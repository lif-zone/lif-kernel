#!/usr/bin/env node
import server from './server_lib.js';
import fs from 'fs';
import process from 'process';

let dirname = import.meta.dirname;
let root = process.cwd();
let map = {};
// the package.json of the project that is served: its name is needed
function pkg_read(){
  let file = root+'/package.json', text, pkg;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch(err){
    if (err.code=='ENOENT'){
      throw 'serve needs a package.json in the current directory ('+root+
        '), with at least {"name": "a-name"}';
    }
    throw 'cannot read '+file+': '+err.message;
  }
  try { pkg = JSON.parse(text); }
  catch(err){ throw file+': invalid json: '+err.message; }
  if (!pkg?.name || typeof pkg.name!='string')
    throw file+': missing "name"';
  return pkg;
}
let pkg;
try { pkg = pkg_read(); }
catch(err){
  console.error('lif-kernel: '+err);
  process.exit(1);
}
map['/.lif.lif-kernel'] = dirname+'/..';
let conf = {
  // or a cdn: 'https://unpkg.com/lif-kernel@latest'
  lif_kernel_base: '/.lif.lif-kernel',
  boot_pkg: {lif: {
    webapp: 'local:/'+pkg.name+'//',
    temp: false, // loading directly the final app
  }},
};
map['/index.html'] = {path: dirname+'/../index.html', tr: {__CONF__: conf}};
map['/'+pkg.name] = '.';
// as the gateway. --peer local: only the gateway of this machine
let peers = [
  'https://lifnet.net/.lif.net',
  'https://zon.life/.lif.net',
  'https://fartyfart.com/.lif.net',
];
// Use a single DNS label for the hostname. Keep the package paths intact.
let local_name = pkg.name.toLowerCase().replace(/[^a-z0-9-]/g, '-')
  .replace(/^-+/, '').slice(0, 63).replace(/-+$/, '');
server({map, root, peers, is_gateway: false, local_name});
