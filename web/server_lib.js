// LICENSE_CODE ZON JPL JEM GPL
import http from 'http';
import https from 'https';
import process from 'process';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {ext2mime} from '../mime_db.js';
import '../compat/browser_env.js';
import {esleep, ewait, assert_eq, assert_obj, path_starts, path_join, path_dots,
  qs_enc, OE, path_file, path_is_dir, str, version as util_version, OA,
  url_http_to_ws, lif_url_parse, O,
} from '../util.js';
import {rpc_websocket, rpc_sock_pipe, websocket_pipe} from '../rpc.js';
import {sni_cb, do_ssl, ssl_domains_resolve} from './ssl_s.js';
import {bind_error} from './dns_s.js';
import {WebSocketServer} from 'ws';
import {ws_trunk_accept, rpc_methods_lifnet_trunk, trunk_peer_add,
  trunk_router,
} from '../net/trunk.js';
import {lifnet} from '../net/lifnet.js';
const efs = fs.promises;

let lifcoin_node_url = 'http://localhost:8432';
const lifcoin_electrum_ws_url = 'ws://localhost:8432/electrum';
function http_pipe_lif_kv(req, res){ // obsolete
  let url = new URL(req.url, 'http://x');
  let key = url.searchParams.get('key');
  let lif_kv_url = lifcoin_node_url+'/lif_kv'+qs_enc({key});
  http.get(lif_kv_url, _res=>{
    res.writeHead(_res.statusCode, _res.headers);
    _res.pipe(res);
  }).on('error', err=>{
    res_err(res, 502, 'proxy error: '+err.message);
  });
}

function http_pipe({req, res, url}){
  url = new URL(url);
  const options = {
    hostname: url.hostname,
    port: url.port,
    path: url.pathname + url.search,
    method: req.method,
    headers: {
      ...req.headers,
      host: url.host, // important – overwrite the original host
    },
  };
  const _req = http.request(options, _res=>{
    res.writeHead(_res.statusCode, _res.headers);
    _res.pipe(res);
  });
  _req.on('error', err=>{
    console.error('Proxy error http_pipe:', err);
    res.writeHead(502);
    res.end('Bad Gateway http_pipe');
  });
  req.pipe(_req);
}

async function lifnet_lif_kv_handler(req, res){
  let url = new URL(req.url, 'http://x');
  let key = url.searchParams.get('key');
  let {ret, error} = await lifnet.call('lifcoin/lif_kv', {key});
  if (error)
    return res_err(res, 500, 'proxy error: '+error);
  let {result} = ret;
  res_send(res, {body: result.body, ext: 'json'});
}

async function rpc_websocket_pipe_lif(ws, topic){ // obsolete
  let c = new rpc_websocket({D: 1, jsonrpc: '2.0'});
  c.accept({ws});
  let {sock: s, error} = await lifnet.connect(topic);
  if (error)
    return c.close();
  rpc_sock_pipe(c, s);
}

async function http_pipe_lif(req, res, topic, param){
  let {ret, error} = await lifnet.call(topic, param);
  if (error)
    return res_err(res, 500, 'proxy error: '+error);
  let {result} = ret;
  if (0 && result.status!=200)
    return res_err(res, 500, 'proxy invalid res: status '+result.status);
  if (result.body==null)
    return res_err(res, 500, 'proxy invalid res: missing body');
  if (!result.headers)
    return res_err(res, 500, 'proxy invalid res: missing headers');
  res_send(res, {body: result.body, status: result.status,
    ctype: result.headers['content-type']});
}

function ws_on_trunk_connect(ws){
  let rpc = ws_trunk_accept(ws);
  rpc_methods_lifnet_trunk(rpc);
}

function res_err(res, code, msg){
  res.writeHead(code, msg, {'cache-control': 'no-cache'})
  .end(''+code+' '+msg);
}
let coi_enable = true; // for shared-array-buffer
let cors_enable = true; // to be used by other domains
let g_opt = {};

function headers_set({h, ctype}){
  h['content-type'] = ctype;
  h['cache-control'] = 'no-cache'; // for dev/debug
  if (coi_enable){
    h['cross-origin-embedder-policy'] = 'require-corp';
    h['cross-origin-opener-policy'] = 'same-origin';
    h['cross-origin-resource-policy'] = 'cross-origin';
  }
  if (cors_enable){
    h['access-control-allow-headers'] = '*';
    h['access-control-allow-methods'] = 'GET,HEAD,OPTIONS';
    h['access-control-allow-origin'] = '*';
    h['access-control-expose-headers'] = '*';
  }
}

// the browser holds this answer already: it gets a 304, with no body.
// etag: as express does for a body: its length and its sha1.
// lmod: the time of the file, in ms. if-modified-since holds seconds
function etag_get(body){
  return 'W/"'+Buffer.byteLength(body).toString(16)+'-'+
    crypto.createHash('sha1').update(body).digest('base64').slice(0, 27)+'"';
}
function req_not_modified(req, {etag, lmod}){
  let v;
  if (etag && (v=req.headers['if-none-match']))
    return v.split(',').some(s=>s.trim()==etag);
  if (lmod && (v=Date.parse(req.headers['if-modified-since'])))
    return Math.floor(lmod/1000)*1000<=v;
  return false;
}

// for calculating kernel_etag to force reload the service worker
const kernel_files = ['lif_kernel_sw.js', 'kernel_init.js', 'kernel.js',
  'util.js', 'rpc.js', 'lpm.js', 'reg.js', 'lpm_fetch.js', 'ast.js',
  'sha256.js', 'sha1.js', 'semver.js', 'semver_full.js', 'mime_db.js',
  'compat/events.js'];

// calculate an 'etag' for a version for lif-kernel service worker, to force
// reload upon update of any of its files
function kernel_etag(){
  let dir = path.join(import.meta.dirname, '..');
  let s = '';
  for (let file of kernel_files){
    let e = fs.statSync(path.join(dir, file), {throwIfNoEntry: false});
    s += file+':'+(e ? Math.floor(e.mtimeMs)+':'+e.size : '')+'\n';
  }
  return crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);
}

// tr_cache_t[path]: the last result of tr_file_get() of the file:
// tm: when it was last checked
// tr: the table of the replacements
// e: the stat of the file (its time and size)
// etag: the version of the kernel (of a tr with __CONF__)
// body, body_etag: the body with the replacements made, and its http etag
let tr_cache_t = {};
// checked when the file changed, or a second after the last check. The
// body is made again only if the file or the version of the kernel changed
// url: of the request. printed with the version of the kernel, when its
// first calculated and when it changes
function tr_file_get(_path, tr, e, url){
  let c = tr_cache_t[_path];
  let now = Date.now();
  let file_same = c && c.tr==tr && c.e.mtimeMs==e.mtimeMs &&
    c.e.size==e.size;
  if (file_same && now-c.tm<=1000)
    return c;
  let etag = tr.__CONF__ ? kernel_etag() : undefined;
  if (file_same && c.etag==etag){
    c.tm = now;
    return c;
  }
  if (etag && c?.etag!=etag)
    console.log('kernel etag '+etag+' '+url);
  c = tr_cache_t[_path] = {tm: now, tr, e, etag};
  let body = fs.readFileSync(_path, 'utf8');
  let _tr = {...tr};
  // the conf of index.html: with the version of the kernel
  if (_tr.__CONF__)
    _tr.__CONF__ = {..._tr.__CONF__, kernel_etag: etag};
  for (let [search, replace] of OE(_tr)){
    if (typeof replace!='string')
      replace = JSON.stringify(replace).replaceAll('<', '\\u003c');
    body = body.replaceAll(search, ()=>replace);
  }
  c.body = body;
  c.body_etag = etag_get(body);
  return c;
}

// disk files have lmod and etag. tr generated filed only etag
function res_send_file(req, res, _path){
  let opt;
  if (_path.path){
    opt = _path;
    _path = _path.path;
  }
  let ext = (path.extname(_path)||'').slice(1);
  let ctype = ext2mime[ext]||'plain/text';
  if (_path[0]!='/')
    _path = path.join(g_opt.root, _path);
  let e = fs.statSync(_path, {throwIfNoEntry: false});
  if (!e || !e.isFile())
    return res_err(res, 404, 'file not found');
  let h = {};
  headers_set({h, ctype});
  if (opt?.tr){
    let {body, body_etag: etag} = tr_file_get(_path, opt.tr, e, req.url);
    h['etag'] = etag;
    if (req_not_modified(req, {etag}))
      return res.writeHead(304, h).end();
    return res_send(res, {body, ext, headers: {etag}});
  }
  let etag = h['etag'] = 'W/"'+e.size.toString(16)+'-'+
    Math.floor(e.mtimeMs).toString(16)+'"';
  h['last-modified'] = e.mtime.toUTCString();
  if (req_not_modified(req, {etag, lmod: e.mtimeMs}))
    return res.writeHead(304, h).end();
  res.writeHead(200, h);
  let stream = fs.createReadStream(_path);
  stream.pipe(res);
}

function res_send(res, {body, ext, ctype, json, status=200, headers}){
  if (json!==undefined){
    body = JSON.stringify(json);
    ext = 'json';
  }
  ctype ||= ext2mime[ext]||'plain/text';
  let h = {};
  headers_set({h, ctype});
  OA(h, headers);
  res.writeHead(status, h);
  res.end(body);
}

// The same gateway for lif-gateway and other sites on *.localhost.
let gateway_conf = {
  lif_kernel_base: '/.lif.lif-kernel',
  // hi.js resolves the domain. Only the final app is persisted.
  boot_pkg: {lif: {webapp: 'lif-kernel/hi.js', temp: true}},
};
export const gateway = {
  root: import.meta.dirname+'/..',
  map: {
    '/.lif.lif-kernel': '.',
    '/index.html': {path: './index.html', tr: {__CONF__: gateway_conf}},
  },
};

// A configured app boots directly. hi.js handles redirects in the browser.
function site_pkg(v){
  if (v?.redirect!==undefined){
    if (typeof v.redirect!='string' || !v.redirect || v.webapp!==undefined)
      throw Error('invalid hosts redirect');
    return {lif: {...gateway_conf.boot_pkg.lif, redirect: v.redirect}};
  }
  let pkg = v?.webapp ?? v;
  if (typeof pkg=='string')
    pkg = {lif: {webapp: pkg}};
  let app = pkg?.lif?.webapp || pkg?.webapp;
  if (typeof app!='string' || !app)
    throw Error('invalid hosts webapp');
  return pkg;
}

function site_make(base, boot_pkg){
  let index = base.map['/index.html'];
  let tr = {__CONF__: {...gateway_conf, boot_pkg}};
  let map = {...base.map, '/index.html': {path: index.path||index, tr}};
  return {root: base.root, map};
}

function site_add(opt, domain, hosts){
  if (!hosts || typeof hosts!='object' || Array.isArray(hosts))
    throw Error('hosts must be an object');
  let sites = opt.sites[domain] ||= O();
  for (let [name, v] of OE(hosts)){
    let pkg = site_pkg(v), app = pkg.lif?.webapp || pkg.webapp;
    let base = opt.is_gateway || app.startsWith('local:') ? opt : gateway;
    sites[name.toLowerCase()] = site_make(base, pkg);
  }
}

function site_opt(host, opt){
  if (!host)
    return opt;
  let name = host.toLowerCase().replace(/\.?(:\d+)?$/, '');
  let u = lif_url_parse('http://'+name);
  if (!u)
    return opt;
  // Try both names in the domain's table before the global table.
  let match = sites=>sites?.[u.sub] || u.name && sites?.[u.name];
  let sites = opt.sites[u.root], shared = opt.sites[''];
  let site = match(sites) || match(shared);
  if (site)
    return site;
  if (u.root=='localhost' && u.name==opt.local_name)
    return opt;
  if (u.sub && (u.root=='localhost' || sites || shared))
    return opt.is_gateway ? opt : gateway;
  return opt;
}

function map_uri({uri, opt: {map, root}}){
  let _uri, to, opt;
  if (path_is_dir(uri))
    uri = path_join(uri, 'index.html');
  for (let f in map){
    let _to = map[f], v;
    if (v=path_starts(uri, f)){
      to = _to;
      _uri = v.rest;
      break;
    }
  }
  if (_uri==undefined)
    return;
  if (to.path){
    opt = to;
    to = to.path;
  }
  if (path_starts(to, '.', '..'))
    to = path_join(root, to);
  if (_uri)
    to = path_join(to, _uri);
  to = path_dots(to);
  if (to.endsWith('/'))
    to = path_join(to, path_file(uri)||'index.html');
  if (opt)
    return {...opt, uri, path: to};
  return to;
}

function test_server(){
  let map = {
    '/os': '../',
    '/kernel': '/root/os/kernel',
    '/this': '/that/mod',
    '/sw.js': '/root/os/kernel/sw.js',
    '/tr.html': {path: './index.html', tr: {
      __REPLACE__: 'replacement',
    }},
    '/': './',
  };
  let root = '/ROOT/os';
  let local = {local_name: 'puter-com', root, map, sites: O()};
  let t = (uri, path, opt=local)=>assert_obj(path, map_uri({uri, opt}));
  t('/', '/ROOT/os/index.html');
  t('/util.js', '/ROOT/os/util.js');
  t('/sw.js', '/root/os/kernel/sw.js');
  t('/kernel/kernel.js', '/root/os/kernel/kernel.js');
  t('/os/package.json', '/ROOT/package.json');
  t('/index.html', '/ROOT/os/index.html');
  t('/favicon.ico', '/ROOT/os/favicon.ico');
  t('/kernel/mod/favicon.ico', '/root/os/kernel/mod/favicon.ico');
  t('/this/mod/favicon.ico', '/that/mod/mod/favicon.ico');
  t('/tr.html', {path: '/ROOT/os/index.html', uri: '/tr.html',
    tr: {__REPLACE__: 'replacement'}});
  delete map['/'];
  t('/', undefined);
  t('/util.js', undefined);
  t('/os/package.json', undefined, site_opt('wallet.localhost', local));
  t = (host, v)=>assert_eq(v, site_opt(host, local));
  t('localhost:3000', local);
  t('127.0.0.1:3000', local);
  t('Puter-Com.localhost:4321', local);
  t('wallet.localhost:3000', gateway);
  t('wallet.localhost', gateway);
  let pkg = {lif: {webapp: 'github:lif-zone/puter', args: {app: 'pdf'}}};
  site_add(local, 'localhost', {'': {redirect: 'docs'}, start: 'npm:demo',
    docs: {webapp: pkg}, 'docs--alt': {webapp: 'npm:alt'}});
  t = (host, v)=>assert_obj(v, site_opt(host, local)
    .map['/index.html'].tr.__CONF__.boot_pkg);
  t('localhost:3000', {lif: {...gateway_conf.boot_pkg.lif, redirect: 'docs'}});
  t('START.localhost', {lif: {webapp: 'npm:demo'}});
  t('docs--pdf.localhost', pkg);
  t('docs--alt.localhost', {lif: {webapp: 'npm:alt'}});
  t('unknown.localhost', gateway_conf.boot_pkg);
  site_add(local, '', {'': 'npm:home', docs: 'npm:shared',
    'docs--pdf': 'npm:other', start: 'npm:global'});
  site_add(local, 'pub.site', {docs: {webapp: pkg}});
  site_add(local, 'lif.net', {});
  t('docs--pdf.pub.site', pkg);
  t('docs--pdf.lif.net', {lif: {webapp: 'npm:other'}});
  t('docs--edit.bright.life', {lif: {webapp: 'npm:shared'}});
  t('pub.site', {lif: {webapp: 'npm:home'}});
  t('start.pub.site', {lif: {webapp: 'npm:global'}});
  t('unknown.pub.site', gateway_conf.boot_pkg);
}
test_server();

function http_listener(req, res){
  let url, v;
  try {
    url = new URL(req.url, 'http://x');
  } catch(err){
    return res_err(res, 400, 'error: '+err);
  }
  let uri = decodeURI(url.pathname);
  res.on('finish', ()=>console.log(
    `${uri} ${res.statusCode} ${res.statusMessage}`));
  let dest = req.headers['lif-dest'] || req.headers['sec-fetch-dest'];
  let mode = req.headers['lif-mode'] || req.headers['sec-fetch-mode'];
  let spa = dest=='document' || dest=='iframe' || dest=='frame' ||
    mode=='navigate' || req.headers['accept']?.startsWith('text/html');
  // handle URLs
  if (uri=='/.lif.net/lif_kv')
    return lifnet_lif_kv_handler(req, res);
  if (0) if (uri=='/.lif.net/lif_kv-proxy') // obsolete
    return http_pipe_lif_kv(req, res);
  if (0) if (v=str.starts(req.url, '/lif-explorer/')) // obsolete
    return http_pipe({req, res, url: `http://localhost:1806/lif-explorer/${v.rest}`});
  if (v=str.starts(req.url, '/.lif.net/blockstream/'))
    return http_pipe_lif(req, res, 'lifcoin/blockstream', {uri: '/'+v.rest});
  if (0) if (v=str.starts(req.url, '/blockstream/')) // obsolete
    return http_pipe({req, res, url: `http://localhost:8432/blockstream/${v.rest}`});
  if (uri=='/.lif.net/coinbase/v2/prices/LIF-USD/spot')
    return res_send(res, {json: {data: {amount: "0.01",base: "LIF",currency: "USD"}}});
  let opt = site_opt(req.headers.host, g_opt);
  if (v=map_uri({uri, opt}))
    return res_send_file(req, res, v);
  if (g_opt?.js_map && (v=str.starts(req.url, '/.lif/npm/')) && req.url.endsWith('.map'))
    return res.writeHead(302, {Location: `https://unpkg.com/${v.rest}`}).end();
  if (str.starts(uri, '/.lif/', '/.lif.'))
    return res_err(res, 404, 'invalid /.lif/ uri');
  if (spa)
    return res_send_file(req, res, map_uri({uri: '/', opt}));
  0 && console.log(req.headers);
  return res_err(res, 404, 'no map found');
}

function ws_upgrade_accept(req, socket, head){
  const wss = new WebSocketServer({noServer: true});
  let uri = (new URL(req.url, 'http://x')).pathname;
  let fn;
  if (uri=='/.lif.net' && g_opt.lifnet_trunk)
    fn = ws_on_trunk_connect;
  else if (uri=='/.lif.net/electrum') // obsolete
    fn = ws=>rpc_websocket_pipe_lif(ws, 'lifcoin/electrum');
  else if (uri=='/.lif.net/electrum-proxy') // obsolete
    fn = ws=>websocket_pipe(ws, new WebSocket(lifcoin_electrum_ws_url));
  if (!fn){
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    return socket.destroy();
  }
  return wss.handleUpgrade(req, socket, head, fn);
}

function http_redirect_https(req, res){
  const host = req.headers.host;
  res.writeHead(301, {Location: `https://${host}${req.url}`});
  res.end();
}

let server;
let sserver;
// Listens on the port. Throws at once when the port cannot be bound,
// telling which port and why (permission, in use...).
async function server_listen(server, what, port, address){
  let wait = ewait();
  let on_error = err=>wait.throw(bind_error(what, port, address, err));
  server.once('error', on_error);
  server.listen(port, address, ()=>wait.return());
  await wait;
  server.off('error', on_error);
}

// is_gateway false: serve - the local project and other *.localhost sites.
// is_gateway true: gateway - every site, by its domain ('*'). none of them
// is local.
function port_default(){
  return g_opt.is_gateway ? 1842 : 3000;
}
function cmd_name(){
  return g_opt.is_gateway ? 'lif-gateway' : 'lif-serve';
}

// the port of localhost cannot be bound: why, and how to choose another
function port_error(port, err){
  let cmd = 'npx '+cmd_name();
  let other = port<1024 ? port_default() : port+1;
  let why = err.code=='EADDRINUSE' ? 'Port '+port+' is already in use.' :
    err.code=='EACCES' ? 'Port '+port+' needs permission (a port below '+
    '1024 needs sudo).' : err.message;
  return Error(why+'\nUse another port: '+cmd+' -p '+other+'   (or: PORT='+
    other+' '+cmd+')');
}

// ssl: one domain group or {domains: [group, ...]}
// Throws when a port cannot be bound.
async function server_init({port, ssl}){
  let certs_start;
  if (ssl){
    // production: ssl 433 and http 80 redirect to https
    sserver = https.createServer({SNICallback: sni_cb}, http_listener);
    let sport;
    let resolved = ssl_domains_resolve(ssl);
    for (let [domain, hosts] of OE(resolved.hosts))
      site_add(g_opt, domain, hosts);
    ({sport, certs_start} = await do_ssl(ssl, resolved));
    await server_listen(sserver, 'https', sport);
    console.log(`Serving SSL ${g_opt.root} on https://DOMAIN:${sport}`);
    sserver.on('upgrade', ws_upgrade_accept);
    let server_redir = http.createServer(http_redirect_https);
    await server_listen(server_redir, 'http', 80);
    console.log('Service http://DOMAIN (port 80) redirect https://DOMAIN');
  } else if (g_opt.is_gateway)
    console.log('SSL: off (--domain DOMAIN to enable auto cert generation)');
  // localhost: local lif server, and dev server. Printed before the port is
  // bound: a failure to bind comes after it
  server = http.createServer(http_listener);
  server.on('upgrade', ws_upgrade_accept);
  console.log('Serving '+path.resolve(g_opt.root));
  console.log('Local: http://localhost:'+port);
  if (g_opt.local_name)
    console.log('Local: http://'+g_opt.local_name+'.localhost:'+port);
  try {
    await server_listen(server, 'http', port, '127.0.0.1');
  } catch(err){
    throw port_error(port, err);
  }
  // all the ports are bound: certificates may be asked for
  certs_start?.();
}

function map_defaults(map){
  let lif_kernel;
  if (!(lif_kernel = map['/.lif.lif-kernel']))
    map['/.lif.lif-kernel'] = lif_kernel = import.meta.dirname;
  if (!map['/.lif.kernel_sw.js'])
    map['/.lif.kernel_sw.js'] = lif_kernel+'/lif_kernel_sw.js';
  if (!map['/index.html'])
    map['/index.html'] = lif_kernel+'/index.html';
  if (!map['/favicon.ico'])
    map['/favicon.ico'] = lif_kernel+'/favicon.ico';
}

async function start_web(){
  map_defaults(g_opt.map);
  g_opt.sites = O();
  if (!g_opt.is_gateway){
    map_defaults(gateway.map);
    let pkg = {lif: {webapp: 'local:/'+g_opt.pkg_name+'//', temp: false}};
    g_opt.map = site_make(g_opt, pkg).map;
  }
  if (g_opt.hosts!==undefined)
    site_add(g_opt, '', g_opt.hosts);
  await server_init({port: g_opt.port, ssl: g_opt.ssl});
}

// The JSON file of --conf. See ssl_domains_resolve().
function conf_read(file){
  let conf;
  try {
    conf = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch(err){
    throw Error('failed to read conf '+file+': '+err.message);
  }
  if (!conf || typeof conf!='object' || Array.isArray(conf))
    throw Error('conf '+file+' must be a json object');
  return conf;
}

// the gateway of this machine: --peer local
const peer_local = 'ws://localhost:1842/.lif.net';
export function usage(){
  console.error('lif-kernel usage:');
  console.error('  npx lif-serve: lif-kernel serve');
  console.error('  npx lif-gateway: lif-kernel gateway');
  console.error('  lif-kernel serve [-p PORT] [--pkg-domain DOMAIN]');
  console.error('    [--conf PATH] [--peer PEER[,PEER]] [--no-peer]');
  console.error('  lif-kernel gateway [-p PORT] [--domain DOMAIN[,DOMAIN]]');
  console.error('    [--ip IP[,IP]] [--ip-nat] [--mx MX] [--conf PATH]');
  console.error('    [--peer PEER[,PEER]] [--no-peer]');
  console.error('  -p, --port: the port on localhost. default: 3000 of');
  console.error('    serve, 1842 of gateway. also by PORT of the environment');
  console.error('  --pkg-domain: use DOMAIN.localhost instead of the package');
  console.error('    name for lif-serve');
  console.error('  --peer: connect to these LIF servers, in place of the');
  console.error('    default ones. PEER: a url (https://host/.lif.net), local');
  console.error('    (the gateway of this machine, port 1842), or default');
  console.error('    (the default ones). can be given several times');
  console.error('  --no-peer: connect to no LIF server');
  console.error('  --domain: serve these domains: their DNS (port 53), SSL');
  console.error('    certificates, https (443) and http (80)');
  console.error('  --ip: the addresses to serve on. default: all the public');
  console.error('    addresses of this machine');
  console.error('  --ip-nat: the --ip is a public address that a NAT maps');
  console.error('    to this server (EC2, Google Cloud, Azure...)');
  console.error('  --mx: the mail server of the domains. default: no MX');
  console.error('  --conf: JSON file with domain, ip, ip_nat, mx, dns, hosts');
  console.error('    or a "domains" array and optional global "hosts"');
  console.error('    dns.root, dns.sub and dns.all accept mx and txt records');
  console.error('    hosts maps subdomains ("" for root) to webapp or redirect');
}

// a failure at startup: one line, and exit. An argument that is not known
// also prints the usage.
async function run(opt){
  try {
    await _run(opt);
  } catch(err){
    console.error('lif-kernel: '+(err?.message||err));
    if (err?.usage)
      usage();
    process.exit(1);
  }
}

async function _run(opt){
  let [...argv] = [...process.argv];
  let a, v;
  let conf_file, conf_cli = {};
  let pkg_domain;
  OA(g_opt, opt);
  if (typeof g_opt.is_gateway!='boolean')
    throw Error('server: is_gateway must be true or false');
  let map = g_opt.map = {...opt?.map||{}};
  let peers_default = g_opt.peers||[], peers_cli;
  let lifnet_opt = {uplink: opt.uplink ?? 'default'};
  g_opt.root = opt.root||process.cwd();
  // the port: -p/--port, then PORT of the environment, then the default
  g_opt.port = +(process.env.PORT||port_default());
  g_opt.js_map = true;
  argv.shift();
  argv.shift();
  while ((a=argv.shift())!=undefined){
    if (a=='-p' || a=='--port')
      g_opt.port = +argv.shift();
    else if (a=='-m' || a=='--map')
      map[argv.shift()] = argv.shift();
    else if (a=='--no-js-map')
      g_opt.js_map = false;
    else if (a=='-s' || a=='--ssl')
      throw '--ssl was replaced by --domain DOMAIN';
    else if (v=str.starts(a, '--ip=', '--domain=', '--conf=', '--mx=',
      '--port=', '--pkg-domain='))
      argv.unshift(v.start.slice(0, -1), v.rest);
    else if (a=='--pkg-domain' && !g_opt.is_gateway){
      pkg_domain = argv.shift();
      if (!pkg_domain || pkg_domain.startsWith('-'))
        throw 'missing value of --pkg-domain';
    } else if (a=='--ip')
      conf_cli.ip = argv.shift();
    else if (a=='--domain')
      conf_cli.domain = argv.shift();
    else if (a=='--ip-nat')
      conf_cli.ip_nat = true;
    else if (a=='--mx')
      conf_cli.mx = argv.shift();
    else if (a=='--conf')
      conf_file = argv.shift();
    else if (a=='--web')
      g_opt.web = true;
    else if (a=='--no-peer'){
      delete lifnet_opt.uplink;
      delete g_opt.peers;
      peers_cli = false;
    } else if (a=='--peer'){
      if (!(v = argv.shift()))
        throw {usage: true, message: '--peer needs a peer'};
      // the first --peer replaces the default peers
      if (!peers_cli)
        g_opt.peers = [];
      peers_cli = true;
      for (let url of v.split(',')){
        if (url=='default')
          g_opt.peers.push(...peers_default);
        else if (url=='local')
          g_opt.peers.push(peer_local);
        else
          g_opt.peers.push(url);
      }
    } else
      throw {usage: true, message: 'invalid arg '+a};
  }
  if (argv.length)
    throw {usage: true, message: 'invalid args '+JSON.stringify(argv)};
  if (!Number.isInteger(g_opt.port) || g_opt.port<1 || g_opt.port>65535)
    throw 'invalid port (-p PORT, or PORT in the environment)';
  if (!g_opt.is_gateway){
    // Use a single DNS label for the hostname. Keep the package paths intact.
    let name = pkg_domain ?? opt.pkg_name;
    g_opt.local_name = name.toLowerCase().replace(/[^a-z0-9-]/g, '-')
      .replace(/^-+/, '').slice(0, 63).replace(/-+$/, '');
    if (pkg_domain && !g_opt.local_name)
      throw 'invalid --pkg-domain';
  }
  // what the gateway serves: the conf file, then the command line over it
  let ssl = {...(conf_file ? conf_read(conf_file) : {})};
  for (let k in conf_cli){
    if (conf_cli[k]==null)
      throw 'missing value of --'+k;
    ssl[k] = conf_cli[k];
  }
  if (!conf_file && !ssl.domain && (ssl.ip || ssl.ip_nat || ssl.mx))
    throw '--ip, --ip-nat and --mx need --domain DOMAIN';
  if (conf_file && Object.keys(ssl).length==1 && 'hosts' in ssl)
    g_opt.hosts = ssl.hosts;
  else
    g_opt.ssl = conf_file || ssl.domain ? ssl : null;
  if (!g_opt.web && !g_opt.lifnet_trunk){
    g_opt.web = true;
    g_opt.lifnet_trunk  = true;
  }
  lifnet_opt.client_name = g_opt.lifnet_trunk
    ? (g_opt.peers?.length ? 'tpeer'+g_opt.port : 'tmain'+g_opt.port)
    : 'lif_s';
  lifnet.set_opt(lifnet_opt);
  if (g_opt.lifnet_trunk)
    lifnet.init_router(trunk_router());
  await start_web();
  for (let url of (g_opt.peers||[]))
    trunk_peer_add(url);
}

export default run;
