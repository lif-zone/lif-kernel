// LICENSE_CODE JPL lpm.js
let lpm_version = '2026.8.30';
export const version = lpm_version;
let D = 0; // Debug
let in_test = 0;
const {T, Tf, str, assert, OE, _O_has, assert_obj, assert_obj_f, assert_eq,
  url_parse, T_url_parse, URL_parse, url_proto_parse, _path_ext,
} = await import('./util.js');
const mime_db = await import('./mime_db.js');
const {semver_parse, semver_range_max, semver_range_parse, semver_cmp,
  semver_range_includes,
} = await import('./semver.js');
const qw = str.qw;

export function lpm_in_test(set){
  in_test += set ? +1 : -1;
}

export function lfile_append(lfile, add){
  return lfile.at(-1)=='/' && add[0]=='/' ? lfile+add.slice(1) : lfile+add;
}

function path_parts(parts){
  return parts.length ? '/'+parts.join('/') : '';
}
function git_repo_ver_split(repo){
  let [name, ref, extra] = repo.split('@');
  if (!name)
    throw Error('Missing Git repository name');
  if (extra!=undefined)
    throw Error('Use only one Git reference');
  if (ref=='')
    throw Error('Missing Git branch, tag or commit');
  return {name, ver: ref==undefined ? '' : '@'+ref};
}
export function T_lfile_parse(lfile, is_lmod){
  let l = {};
  let p = lfile.split('/');
  let i = 0;
  let is_npm;
  function next(err){
    let v = p[i++];
    if (typeof v!='string')
      throw Error('lfile_parse missing'+err+': '+lfile);
    if (v=='')
      throw Error('lfile_parse empty element: '+lfile);
    return v;
  }
  function next_submod(){
    let j = p.indexOf('', i);
    if (j<0)
      return '';
    if (p[i]=='.lif.imp')
      return '';
    if (!is_lmod && j+1==p.length)
      return ''; // its a directory path (ends with /), not a submod
    let submod = '/'+p.slice(i, j).join('/')+'/';
    i = j+1;
    return submod;
  }
  function ver_split(name){
    let n = name.split('@');
    if (n.length==1)
      return {name: name, ver: ''};
    if (n.length==2)
      return {name: n[0], ver: '@'+n[1]};
    throw Error('lfile_parse invalid ver inname: '+name);
  }
  let v, lmod, repo;
  l.reg = next('registry (npm, git, bitcoin, lifcoin, ipfs)');
  switch (l.reg){
  case 'npm':
    is_npm = 1;
    l.name = next('module name');
    if (l.name=='@') // a directory by lif.dependencies: @/x of vite, nextjs
      v = {name: '@', ver: ''};
    else if (l.name[0]=='@'){
      l.scoped = true;
      let scoped = next('scoped module name');
      v = ver_split(scoped);
      l.name = l.name+'/'+v.name;
    } else {
      v = ver_split(l.name);
      l.name = v.name;
    }
    l.ver = v.ver;
    if (l.ver)
      l.ver_type = semver_parse(l.ver.slice(1)) ? 'final' : 'semver';
    l.lmod = l.reg+'/'+l.name+l.ver;
    break;
  case 'git': {
    l.host = next('host');
    l.user = next('user');
    repo = next('repo');
    v = git_repo_ver_split(repo);
    l.repo = v.name;
    l.name = l.user+'/'+l.repo;
    l.ver = v.ver;
    let ver = l.ver ? l.ver.slice(1) : '';
    if (!ver);
    else if (/^[0-9a-f]+$/.test(ver)){
      l.ver_type = ver.length==40 || ver.length==64 ? 'final' : // sha1 sha256
        ver.length>=7 && ver.length<=20 ? 'final_commitish' :
        'final';
    } else if (ver.startsWith('semver:'))
      l.ver_type = 'semver';
    else
      l.ver_type = 'tag';
    l.lmod = l.reg+'/'+l.host+'/'+l.name+l.ver;
    break; }
  case 'bittorrent':
    l.infohash = next('InfoHash');
    break;
  case 'lifcoin': {
    l.liftype = next('liftype');
    let lmod = l.reg+'/'+l.liftype;
    switch (l.liftype){
    case 'block':
      l.blockid = next('BlockID');
      l.lmod = lmod+'/'+l.blockid;
      break;
    case 'inscription':
      l.inscription = next('OrdinalID');
      l.lmod = lmod+'/'+l.inscription;
      break;
    default:
      throw Error('unsupported lifcoin type '+l.liftype);
    }
    break; }
  case 'bitcoin': {
    l.btctype = next('btctype');
    let lmod = l.reg+'/'+l.btctype;
    switch (l.btctype){
    case 'block':
      l.blockid = next('BlockID');
      l.lmod = lmod+'/'+l.blockid;
      break;
    case 'inscription':
      l.inscription = next('OrdinalID');
      l.lmod = lmod+'/'+l.inscription;
      break;
    default:
      throw Error('unsupported bitcoin type '+l.btctype);
    }
    break; }
  case 'ethereum':
    throw Error('unsupported ethereum '+lfile);
    break;
  case 'ipfs':
    l.cid = next('cid');
    l.lmod = l.reg+'/'+l.cid;
    break;
  case 'ipns':
    l.name = next('name');
    l.lmod = l.reg+'/'+l.name;
    break;
  case 'local':
    l.lmod = l.reg;
    break;
  case 'https': case 'http':
    l.host = next('host');
    l.lmod = l.reg+'/'+l.host;
    break;
  default:
    throw Error('invalid registry: '+lfile);
  }
  l.submod = next_submod();
  if (l.submod=='//')
    throw Error('invalid empty submod: '+lfile);
  l.lmod += l.submod;
  let _p = p.slice(i);
  if (is_lmod){
    if (_p.length)
      throw Error('invalid lmod has path: '+lfile);
    l.path = '/';
    return l;
  }
  l.path = path_parts(_p);
  return l;
}
export const lfile_parse = Tf(T_lfile_parse);
export function T_lmod_parse(lmod){
  return T_lfile_parse(lmod, true);
}
export function lmod_parse(lmod){
  return lfile_parse(lmod, true);
}
export function T_lfile_str(l, is_lmod){
  let submod_path = l.submod+(is_lmod ? '' : l.path);
  switch (l.reg){
  case 'npm':
    return l.reg+'/'+l.name+l.ver+submod_path;
  case 'git':
    return l.reg+'/'+l.host+'/'+l.name+l.ver+submod_path;
  case 'bittorrent':
    return l.reg+'/'+l.infohash+submod_path;
  case 'lifcoin':
    switch (l.liftype){
    case 'block':
      return l.reg+'/block/'+l.blockid;
    case 'inscription':
      return l.reg+'/inscription/'+l.inscription;
    throw Error('invalid liftype: '+l.liftype);
    }
    break;
  case 'bitcoin':
    switch (l.btctype){
    case 'block':
      return l.reg+'/block/'+l.blockid;
    case 'inscription':
      return l.reg+'/inscription/'+l.inscription;
    throw Error('invalid btctype: '+l.btctype);
    }
    break;
  case 'ethereum':
    throw Error('unsupported ethereum');
  case 'ipfs':
    return l.reg+'/'+l.cid+submod_path;
  case 'ipns':
    return l.reg+'/'+l.name+submod_path;
  case 'local':
    return l.reg+submod_path;
  case 'https': case 'http':
    return l.reg+'/'+l.host+'/'+submod_path;
  default:
    throw Error('invalid registry: '+l.reg);
  }
}
export const lfile_str = Tf(T_lfile_str);
export function T_lmod_str(lmod){
  return T_lfile_str(lmod, true);
}
export function lmod_str(lmod){
  return lfile_str(lmod, true);
}
export function npm_str(u){
  return lfile_to_npm(lfile_str(u));
}

export function T_lfile_lmod(lfile){
  let u = lfile;
  if (typeof lfile=='string')
    u = T_lfile_parse(lfile);
  return u.lmod;
}
export const lfile_lmod = Tf(T_lfile_lmod);

// An lfile for a registry (reg.js). A submod is a notion of lpm: a registry
// has none, there its a part of the path of the file.
// The lfile is parsed with no submod: its lmod is of the package, and its
// path holds the submod
export function T_lfile_parse_no_submod(lfile){
  let u = T_lfile_parse(lfile);
  if (!u.submod)
    return u;
  u.lmod = u.lmod.slice(0, -u.submod.length);
  u.path = u.submod.slice(0, -1)+u.path;
  u.submod = '';
  return u;
}
// the lfile itself, with no submod: npm/a@1.0.0/sub//x.js ->
// npm/a@1.0.0/sub/x.js
export function lfile_no_submod(lfile){
  let u = T_lfile_parse_no_submod(lfile);
  return u.lmod+u.path;
}

function http_https_to_lfile(url){
  let v;
  if (!(v=str.starts(url, 'http://', 'https://')))
    throw Error('invalid http: https:');
  let u = url_parse(url);
  return T_lfile_str({reg: u.protocol.slice(0, -1), host: u.host,
    submod: u.path=='/' ? '' : u.path.slice(1)+'/', path: ''});
}
function git_to_lfile(url){
  let u = new URL(url), host = u.host;
  let v;
  if (!git_host_t[host]){
    git_host_t[host] = url;
    console.warn('unknown git host '+host+': '+url);
  }
  let p = u.pathname.slice(1).split('/');
  let user = p.shift();
  if (!user || !p.length)
    throw Error('Missing Git user or repository');
  // github:user/repo@ref/path and github:user/repo/path#ref
  let hash = u.hash ? '@'+u.hash.slice(1) : '';
  let {name: repo, ver} = git_repo_ver_split(p.shift()+hash);
  if (v=str.ends(repo, '.git'))
    repo = v.rest;
  let _path = p.map(p=>'/'+p).join('');
  return 'git/'+host+'/'+user+'/'+repo+ver+_path;
}

// parse-package-name: package.json:dependencies
export function T_npm_import_parse({lmod_self, lfile, dep, pkg_name}){
  let u = T_lfile_parse(lfile);
  let lmod = u.lmod;
  let path = u.path;
  let d = dep, v;
  if (v=str.starts(d, 'local:')){
    if (v.rest[0]!='/')
      throw Error('only local:/ supported: '+dep);
    return lfile_append('local'+v.rest, path);
  }
  if (d[0]=='/')
    throw Error('use local: instead of /: '+dep);
  if (v=str.starts(d, './'))
    return lmod_self+(v.rest?'/'+v.rest:'')+path;
  if (v=str.starts(d, 'https://github.com/', 'github:'))
    d = 'git://github.com/'+v.rest;
  if (v=str.starts(d, 'https://gitlab.com/', 'gitlab:'))
    d = 'git://gitlab.com/'+v.rest;
  if (v=str.starts(d, 'https://bitbucket.org/', 'bitbucket:'))
    d = 'git://bitbucket.org/'+v.rest;
  if (v=d.match(/^[a-z0-9-]+\/[a-z0-9._-]+#[^#\/]*$/i))
    d = 'git://github.com/'+d;
  if (v=str.starts(d, 'git:', 'git+https:'))
    return git_to_lfile(d)+path;
  if (v=str.starts(d, 'http://', 'https://'))
    return http_https_to_lfile(d)+path;
  if (v=str.starts(d, 'npm:', '.npm/')){
    let _lfile = 'npm/'+v.rest+path;
    let u = lfile_parse(_lfile);
    if (u.name==pkg_name)
      return lmod_self+u.path;
    return _lfile;
  }
  if (v=str.starts(d, 'node:'))
    return 'npm/node:'+v.rest+path;
  if (v=str.starts(d, 'lif:', '.lif/'))
    return v.rest+path;
  if (v=str.starts(dep, 'file:')){
    let file = v.rest;
    if (!(v=str.starts(file, './')))
      throw Error('only ./ files supported: '+dep);
    let base = lmod_self+'/'+v.rest;
    if (lmod_self.at(-1)=='/' && v.rest.includes('//'))
      base = lmod_self+v.rest;
    return lfile_append(base, path);
  }
  let ver = semver_range_parse(d) ? d : null;
  return ver ? lmod+'@'+ver+path : undefined;
}
export const npm_import_parse = Tf(T_npm_import_parse, '');

export const git_reg_t = {
  'github': 'github.com',
  'gitlab': 'gitlab.com',
  'bitbucket': 'bitbucket.org',
};
const git_host_t = Object.fromEntries(OE(git_reg_t).map(([k, v])=>[v, k]));

export function _npm_parse(npm){
  let v, m;
  if (!npm)
    return {rest: npm, error: 'invalid empty npm'};
  if (npm[0]=='/')
    return {rest: npm, error: 'use local:/ instead of /'};
  let {proto, proto_name, rest} = url_proto_parse(npm);
  if (v=str.starts(npm, '.lif/')){
    proto = 'lif:';
    rest = v.rest;
  }
  if (proto=='lif:'){
    if (!(m = rest.match(/^([^\/]+)\//)))
      return {rest: npm, error: 'invalid lif: '+npm};
    return {reg: m[1], rest: rest.slice(m[0].length)};
  }
  if (proto=='local:'){
    if (rest[0]!='/')
      return {rest: npm, error: 'invalid local path: '+npm};
    return {reg: 'local', rest: rest.slice(1)};
  }
  if (v=git_reg_t[proto_name]){
    proto = 'git:';
    rest = '//'+v+'/'+rest;
  }
  if (v=npm.match(/^[a-z0-9-]+\/[a-z0-9._-]+#[^#\/]*$/i)){
    proto = 'git:';
    rest = '//github.com/'+npm;
  }
  if (str.is(proto, 'git:', 'git+https:')){
    v = git_to_lfile(proto+rest);
    return {reg: 'git', rest: v.slice(4)};
  }
  if (proto=='npm:')
    return {reg: 'npm', rest};
  if (proto=='node:')
    return {reg: 'npm', rest: 'node:'+rest};
  if (proto=='http:' || proto=='https:'){
    // missing support for https://github.com gitlab.com bitbucket.org
    if (!(v=str.starts(rest, '//')))
      return {rest: npm, error: 'invalid http/https host '+npm};
    return {reg: proto_name, rest: v.rest};
  }
  if (proto)
    return {rest: npm, error: 'invalid proto '+proto};
  return {reg: 'npm', rest: npm};
}
export function npm_norm(npm){
  let p = _npm_parse(npm);
  if (p.error)
    throw Error(p.error);
  if (p.reg=='npm')
    return p.rest;
  if (p.reg)
    return '.lif/'+p.reg+'/'+p.rest;
  return npm;
}
export function T_npm_to_lfile(npm){
  let p = _npm_parse(npm);
  if (p.error)
    throw Error(p.error);
  return p.reg+'/'+p.rest;
}
export const npm_to_lfile = Tf(T_npm_to_lfile);

export function T_npm_parse(npm){
  return T_lfile_parse(T_npm_to_lfile(npm));
}
export const npm_parse = Tf(T_npm_parse);

export function T_lfile_to_npm(lfile){
  let u = typeof lfile=='string' ? T_lfile_parse(lfile) : lfile;
  if (u.reg=='npm')
    return u.lmod.slice(4)+u.path;
  return '.lif/'+u.lmod+u.path;
}
export const lfile_to_npm = Tf(T_lfile_to_npm);

export function lfile_to_sw_passthrough(lfile){
  let l = lfile_parse(lfile);
  switch (l.reg){
  case 'local':
    return l.submod.slice(0, -1)+l.path;
  case 'https': case 'http':
    return l.reg+'://'+l.host+l.submod.slice(0, -1)+l.path;
  }
  return '/.lif/'+lfile;
}

export function lfile_imp_rel(imp, lfile_self){
  let depth = lfile_parse(lfile_self).path.split('/').length-2;
  let rel_root = depth<=0 ? './' : '../'.repeat(depth);
  return rel_root+'.lif.imp/'+imp;
}

export function url_uri_type(url_uri){
  if (!url_uri)
    throw Error('empty url_uri');
  let u = URL_parse(url_uri);
  if (u){
    if (u.protocol=='node:')
      return 'mod';
    return 'url';
  }
  if (url_uri[0]=='/')
    return 'uri';
  let dir = url_uri.split('/')[0];
  if (dir=='.' || dir=='..')
    return 'rel';
  return 'mod';
}

export function __uri_parse(uri, base){
  if (base && base[0]!='/')
    throw Error('invalid base '+base);
  let u = T_url_parse(uri, 'xxx://x'+(base||''));
  u.host = u.hostname = u.origin = u.href = u.protocol = '';
  return u;
}

// the uri that a require()/import of imp in the file uri_self leads to.
// uri_self: '/.lif/<lfile>' (or none). imp: as written in the code: a module
// name, a relative path, a uri or a url (returned as is).
// boot.js (npm_imp_uri) and kernel.js (?meta) give the same uri
export function imp_uri(uri_self, imp){
  let t = url_uri_type(imp);
  if (t=='url' || t=='uri')
    return imp;
  if (t=='rel'){
    if (!uri_self)
      throw Error('imp_uri('+imp+') rel without base');
    return __uri_parse(imp, uri_self).path;
  }
  if (!uri_self)
    return '/.lif/'+T_npm_to_lfile(imp);
  let u_self = T_lfile_parse(str.starts(uri_self, '/.lif/').rest);
  let u = T_npm_parse(imp);
  if (u.lmod==u_self.lmod)
    return '/.lif/'+T_npm_to_lfile(imp);
  let with_ver = lfile_ver_from_base(u, u_self);
  if (with_ver)
    return '/.lif/'+with_ver;
  return '/.lif/'+u_self.lmod+'/.lif.imp/'+imp;
}

export function lfile_ver_missing(u){
  u = _lfile_parse(u);
  return str.is(u.reg, 'npm', 'git') ? !u.ver : false;
}
export function lfile_ver_type(u){
  u = _lfile_parse(u);
  return str.is(u.reg, 'npm', 'git') && !u.ver ? 'missing' : u.ver_type;
}
export function lfile_ver_final(u){
  u = _lfile_parse(u);
  return str.is(u.reg, 'npm', 'git') ? u.ver_type=='final' : true;
}
export function lfile_is_perm(u){
  u = _lfile_parse(u);
  if (str.is(u.reg, 'npm', 'git'))
    return u.ver_type=='final' && !u.path.startsWith('/.lif.imp/');
  return str.is(u.reg, 'local', 'https', 'http') ? false : true;
}

export function _lfile_parse(lfile){
  return typeof lfile=='string' ? lfile_parse(lfile) : lfile;
}
export function lfile_same_base(lfile_a, lfile_b){
  let a = _lfile_parse(lfile_a), b = _lfile_parse(lfile_b);
  return a.reg==b.reg && a.name==b.name;
}
export function lfile_ver_from_base(lfile, base){
  if (!base)
    return;
  let u = _lfile_parse(lfile);
  base = _lfile_parse(base);
  if (!(lfile_same_base(u, base) && lfile_ver_missing(u) && base.ver))
    return;
  return lfile_str({...u, ver: base.ver});
}
export function npm_ver_from_base(npm, base){
  if (!base)
    return;
  let v = lfile_ver_from_base(npm_to_lfile(npm), npm_to_lfile(base));
  if (!v)
    return;
  return lfile_to_npm(v);
}

export function T_npm_url_base(url_uri, base_uri){
  let t = url_uri_type(url_uri);
  let tbase = base_uri ? url_uri_type(base_uri) : null;
  let u, is = {};
  if (t=='rel' && !tbase)
    throw Error('npm_url_base('+url_uri+') rel without base');
  if (t=='rel')
    is.rel = 1;
  if (t=='url' || t=='rel' && tbase=='url'){
    let u = url_parse(url_uri, t=='rel' ? base_uri : undefined);
    u.is = is;
    if (u.protocol=='blob:')
      u.is.blob = 1;
    else if (u.protocol=='data:')
      u.is.data = 1;
    // XXX: add handling node:util which is 'node:' protocol
    is.url = 1;
    return u;
  }
  if (t=='uri' || t=='rel' && tbase=='uri'){
    u = __uri_parse(url_uri, t=='rel' ? base_uri : undefined);
    u.is = is;
    is.uri = 1;
    return u;
  }
  is.mod = 1;
  let base = tbase=='mod' ? T_npm_parse(base_uri) : undefined;
  if (t=='mod'){
    let lpm = T_npm_parse(url_uri);
    let uri = url_uri;
    if (lfile_ver_from_base(lpm, base)){
      is.rel_ver = 1;
      lpm.ver = base.ver;
      uri = npm_str(lpm);
    }
    u = __uri_parse('/'+uri);
    u.is = is;
    u.path = u.pathname = u.path.slice(1);
    u.dir = u.dir.slice(1);
    u.lpm = T_npm_parse(u.path);
    return u;
  }
  if (t=='rel' && tbase=='mod'){
    base.path = __uri_parse(url_uri, base.path).path;
    u = __uri_parse('/'+npm_str(base));
    u.is = is;
    u.path = u.pathname = u.path.slice(1);
    u.dir = u.dir.slice(1);
    u.lpm = T_npm_parse(u.path);
    return u;
  }
  throw Error('npm_url_base('+url_uri+','+base_uri+') failed');
}
export const npm_url_base = Tf(T_npm_url_base);

export function npm_ver_lookup({pkg_ver, date, range}){
  let time = pkg_ver.time;
  let r = range && semver_range_parse(range);
  if (date)
    date = +new Date(date);
  let created = +new Date(time.created);
  let modified = +new Date(time.modified);
  let found, second;
  for (let [ver, tm] of OE(pkg_ver.time)){
    if (str.is(ver, 'created', 'modified'))
      continue;
    tm = +new Date(tm);
    let rel = semver_parse(ver).rel;
    let cur = {ver, tm, rel};
    if (range && !semver_range_includes(ver, range))
      continue;
    if (date && tm>date)
      continue;
    if (found && semver_cmp(found.ver, ver)>0)
      continue;
    found = cur;
  }
  if (found)
    return found.ver;
}

// https://webpack.js.org/guides/package-exports/
// check works with https://app.unpkg.com/rxjs@7.8.2/files/package.json
// "exports": {
//    ".": {
//      "types": "./dist/types/index.d.ts",
//    },
//    "./ajax": {
//      "types": "./dist/types/ajax/index.d.ts",
//    },
//    "./internal/*": {
//      "types": "./dist/types/internal/*.d.ts",
//    },
// }
// only single * allowed in exports
// exports_glob does reverse lookup: checks if path matches dst, and if so,
// it looks up the relative src file for it.
export function export_path_match(path, match, tr){
  if (path==match)
    return tr||true;
  let m = match.split('*');
  if (m.length==1)
    return;
  if (m.length>2)
    return void !in_test && console.warn('exports invalid match '+match);
  if (path.length<m[0].length+m[1].length)
    return;
  if (!path.startsWith(m[0]) || !path.endsWith(m[1]))
    return;
  if (!tr)
    return true;
  // validate the '*' does not include '/'
  let replace = path.slice(m[0].length, -m[1].length||undefined);
  let t = tr.split('*');
  // match replacement can be a directory only in special case where '*'
  // is at the end of both match and tr
  if (replace.includes('/') && (m[1] || t[1]))
    return;
  if (t.length!=2)
    return void !in_test && console.warn('exports invalid target '+tr);
  return t[0]+replace+t[1];
}

let proto_re = /^[a-z][a-z0-9_+-]+:/;
function export_file_fixup(file){
  if (!file)
    return;
  if (file.startsWith('./'))
    return file.length>2 ? file : undefined;
  if (proto_re.test(file))
    return file;
  if (file[0]=='/' || file[0]=='.')
    return void !in_test && console.warn('invalid export '+file);
  return './'+file;
}
export function pkg_exports_lookup(pkg, file, opt){
  // opt.all: collect all the files the export can lead to, and return them
  // opt.style: the css of the package: its "style", before its js
  let all = opt?.all && [];
  let pattern; // the './*' export that matched: its target -> the file
  function found(v){
    if (pattern!==undefined){
      // avoid redirect loops ./*->./esm/* of ./esm/file->./esm/esm/file
      v = export_path_match(file, v) ? file :
        export_path_match(file, pattern, v);
    }
    if (!all)
      return v;
    if (!all.includes(v))
      all.push(v);
  }
  function check_val(dst){
    if (typeof dst!='string')
      return;
    let v;
    if (v=export_file_fixup(dst))
      return found(v);
  }
  function parse_target(tr){
    if (typeof tr=='string')
      return check_val(tr);
    if (!tr || typeof tr!='object')
      return;
    if (Array.isArray(tr)){
      for (let e of tr){
        let v;
        if (v=parse_target(e))
          return v;
      }
      return;
    }
    return parse_target(opt?.style && tr.style) ||
      parse_target(tr.browser) ||
      parse_target(tr.module) ||
      parse_target(tr.import) ||
      parse_target(tr.default) ||
      parse_target(tr.require);
  }
  function parse_section(sec){
    if (!sec)
      return;
    let tr = sec[file];
    if (tr)
      return parse_target(tr);
    let best = '';
    for (let [match, _tr] of OE(sec)){
      if (match.length<=best.length || !match.includes('*'))
        continue;
      if (!export_path_match(file, match))
        continue;
      best = match;
      tr = _tr;
    }
    pattern = best;
    tr = parse_target(tr);
    pattern = undefined;
    return tr;
  }
  function parse_pkg(){
    let sec, v;
    if (sec=pkg.lif?.exports){
      if (typeof sec=='string')
        sec = {'.': sec};
      if (v=parse_section(sec))
        return v;
    }
    if (sec=pkg.exports){
      // a string, or conditions with no './file' keys: of the main
      if (typeof sec=='string' || !Object.keys(sec).some(k=>k[0]=='.'))
        sec = {'.': sec};
      if (v=parse_section(sec))
        return v;
    }
    if (file=='.'){
      v = check_val(opt?.style && pkg.style) ||
        check_val(pkg.browser) ||
        check_val(pkg.module) ||
        check_val(pkg.main);
    } else {
      // browser: {'./file': false}: a file that is not for a browser. an
      // empty module
      if (pkg.browser?.[file]===false)
        return found('npm:lif-kernel/empty');
      v = parse_section(pkg.browser);
    }
    return v;
  }
  // start package.json lookup
  if (file=='./package.json')
    return all ? [file] : file;
  if (file=='./')
    file = '.';
  let v;
  let f = parse_pkg();
  if (all)
    return all;
  if (!f)
    return;
  if (f!=file) // redirect
    D && console.log('export_lookup redirect '+file+' -> '+f);
  return f;
}

export function pkg_web_exports_lookup(pkg, file){
  function lookup(exports){
    if (!exports)
      return;
    let tr = exports[file];
    if (tr)
      return tr;
    let best = '';
    for (let [match, _tr] of OE(exports)){
      let v;
      if (match.length<=best.length || !match.includes('*'))
        continue;
      if (!(v=export_path_match(file, match, _tr)))
        continue;
      // A wildcard such as './*' -> './public/*' must resolve to a file.
      // Let the server handle '/' and other directory requests.
      if (v.endsWith('/'))
        continue;
      best = match;
      tr = v;
    }
    return tr;
  }
  let v;
  if (v=lookup(pkg.lif?.web_exports))
    return v;
  if (v=lookup(pkg.web_exports))
    return v;
}

// XXX merge glob_match with pkg_exports_lookup() file matching
function glob_match(pattern, path){
  let re = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '(?:.+/)?')
    .replace(/\*/g, '[^/]*');
  return new RegExp('^'+re+'$').test(path);
}

// XXX add unit-tests
export function pkg_transform_lookup(pkg, path){
  let transform = pkg.lif?.transform;
  if (!transform)
    return;
  let rel = '.'+path;
  for (let [pattern, tr] of OE(transform)){
    if (glob_match(pattern, rel))
      return tr;
  }
}

export function pkg_transform_type(pkg, path){
  let tr = pkg_transform_lookup(pkg, path);
  if (!tr?.type)
    return;
  return tr.type.replace(/^\./, '');
}

// https://docs.npmjs.com/cli/v11/configuring-npm/package-json
export function pkg_import_lookup({lmod_self, pkg, lfile}){
  let u = T_lfile_parse(lfile);
  if (u.reg!='npm')
    return {};
  let npm_imp = u.name;
  let v = u.ver;
  // "name/path" as a key (as in an import map): this import exactly. Its
  // target is used as it is, no path is added to it
  let path_key = u.path ? npm_imp+u.path : undefined;
  function get_imp(deps, is_peer){
    let d, v;
    if (path_key && (d = deps?.[path_key])){
      return npm_import_parse({lmod_self, lfile: u.lmod, dep: d,
        pkg_name: pkg.name});
    }
    if (!(d = _O_has(deps, npm_imp)))
      return;
    if (v = npm_import_parse({lmod_self, lfile, dep: d, pkg_name: pkg.name}))
      return v;
    if (is_peer)
      return d; // we dont currently use peer's version range
    !in_test && console.warn('invalid import('+pkg.name+') format '+lfile, d);
    return '';
  }
  // "browser" of package.json (a convention of the bundlers): a module that
  // the pkg imports is, in a browser, another module ('name'), a file of
  // the pkg ('./file'), or none (false: an empty module). The key is the
  // import as it is written: 'name', 'name/path'
  function get_browser(){
    let b = pkg.browser;
    if (!b || typeof b!='object')
      return;
    let d = _O_has(b, u.name+u.path);
    if (d===false)
      return 'npm/lif-kernel/empty';
    if (typeof d!='string' || d[0]=='/')
      return;
    if (d.startsWith('./'))
      return lmod_self+'/'+d.slice(2);
    return lfile_parse('npm/'+d) ? 'npm/'+d : undefined;
  }
  let found = {};
  found.over = get_imp(pkg.lif?.overrides);
  found.over ||= get_imp(pkg.overrides);
  if (v)
    return found;
  found.browser = get_browser();
  found.optional = get_imp(pkg.lif?.optionalDependencies);
  found.optional ||= get_imp(pkg.optionalDependencies);
  found.reg = get_imp(pkg.lif?.dependencies);
  found.reg ||= get_imp(pkg.dependencies);
  found.dev = get_imp(pkg.lif?.devDependencies);
  found.dev ||= get_imp(pkg.devDependencies);
  found.peer = get_imp(pkg.lif?.peerDependencies, true);
  found.peer ||= get_imp(pkg.peerDependencies, true);
  return found;
}

// lpm_pkg: a pkg of the loaded pkg tree. Only these fields of it are read
// (nothing is changed):
// lmod: the id of the pkg
// pkg: its package.json
// parent: the lpm_pkg that loaded it. The last parent is the built-in pkg.

// an override of lfile: of the pkg itself, or of the nearest parent
function lpm_over_lookup(lpm_pkg, lfile){
  for (let p = lpm_pkg; p; p = p.parent){
    let l = pkg_import_lookup({lmod_self: p.lmod, pkg: p.pkg, lfile});
    if (l.over)
      return l.over;
  }
}

// another npm name without a version (net -> lif-kernel/net): still open
function lfile_is_open(lfile){
  let u = lfile_parse(lfile);
  return u && u.reg=='npm' && lfile_ver_missing(u);
}

// What lfile (an import of lpm_pkg) is: by lpm_pkg and its parents.
// As npm: an override (of the pkg, or of a parent) comes before the
// dependencies of the pkg itself.
// An override is checked again on what a dependency gave: net that is
// lif-kernel/net by the dependencies of a parent is of the lif-kernel that
// lpm_pkg (or a parent) overrides.
// "browser" of the pkg itself comes after the overrides, and before its
// dependencies. What it gave (no_browser: not looked up again in it) is
// looked up as an import of the pkg: its version is by the dependencies.
export function lpm_import_lookup({lpm_pkg, lfile, no_browser}){
  let u;
  if (!(u = lfile_parse(lfile)))
    return;
  if (!lfile_ver_missing(u))
    return lfile;
  let _lfile = lfile_ver_from_base(lfile, lpm_pkg.lmod);
  if (_lfile)
    return _lfile;
  let is_peer;
  let resolved = lpm_over_lookup(lpm_pkg, lfile);
  if (!resolved){
    // self: optional -> reg -> peer -> dev
    let l = pkg_import_lookup({lmod_self: lpm_pkg.lmod, pkg: lpm_pkg.pkg,
      lfile});
    if (l.browser && !no_browser){
      return lpm_import_lookup({lpm_pkg, lfile: l.browser,
        no_browser: true}) || l.browser;
    }
    resolved = l.optional || l.reg || l.peer || l.dev;
    is_peer = !l.optional && !l.reg && !!l.peer;
  }
  // parents: what self left open (nothing, a peer, or another npm name
  // without a version): over and then reg
  for (let p = lpm_pkg.parent; p; p = p.parent){
    if (resolved && !is_peer && !lfile_is_open(resolved))
      break;
    let name = is_peer ? lfile : resolved || lfile;
    let over = name!=lfile && lpm_over_lookup(lpm_pkg, name);
    if (over){
      resolved = over;
      is_peer = false;
      continue;
    }
    let l = pkg_import_lookup({lmod_self: p.lmod, pkg: p.pkg, lfile: name});
    if (l.reg){
      resolved = l.reg;
      is_peer = false;
    }
  }
  if (!resolved)
    return;
  // what the last pkg gave
  if (!is_peer && resolved!=lfile && lfile_is_open(resolved))
    resolved = lpm_over_lookup(lpm_pkg, resolved) || resolved;
  return resolved;
}

// lif.patches keys are module names in npm form: rxjs, rxjs@7.8.2,
// github:user/repo, git://github.com/user/repo, lif:git/github.com/user/repo.
// returns a copy keyed by the normalized lmod, so a module is looked up by
// its lmod, with and without version
export function pkg_patches_lmod(pkg, lmod_self){
  let patches = pkg?.lif?.patches;
  if (!patches)
    return;
  let res = {};
  for (let [mod, files] of OE(patches)){
    let v;
    if (v=str.starts(mod, './')){
      if (!lmod_self){
        !in_test && console.error('relative lif.patches key without'
          +' lmod_self: '+mod);
        continue;
      }
      let rel = v.rest;
      if (!rel){
        res[lmod_self] = files;
        continue;
      }
      let submod_end = rel.indexOf('//');
      if (submod_end<0){
        !in_test && console.error('relative lif.patches submod key'
          +' missing //: '+mod);
        continue;
      }
      let submod = rel.slice(0, submod_end);
      let sep = lmod_self.endsWith('/') ? '' : '/';
      res[lmod_self+sep+submod+'/'] = files;
      continue;
    }
    let u = npm_parse(mod);
    if (!u){
      !in_test && console.error('invalid lif.patches key: '+mod);
      continue;
    }
    res[u.lmod] = files;
  }
  return res;
}

// patches_t: the lfiles that the lif.patches of the loaded packages patch.
// A patched lfile is never read from the end-to-end cache (caches): the
// cached result may be of before the patch. kernel.js fills it upon every
// package.json load.
// patches: result of pkg_patches_lmod(). returns the patched lfiles
// (lmod+path), with version only if the lif.patches key has it
export function patches_lfiles(patches){
  let res = [];
  for (let [lmod, files] of OE(patches||{})){
    for (let [file] of OE(files||{})){
      let v;
      if (v=str.starts(file, './'))
        res.push(lmod+'/'+v.rest);
    }
  }
  return res;
}

// is lfile patched: by its version, or by all versions (lfile without ver)
export function patches_has(patches_t, lfile){
  if (patches_t[lfile])
    return true;
  let u = lfile_parse(lfile);
  if (!u?.ver)
    return false;
  u.ver = '';
  return !!patches_t[T_lfile_str(u)];
}

export function file_ctype_binary(path){
  let ext = _path_ext(path);
  let ctype = ctype_get(ext)?.ctype;
  if (!ctype)
    return false;
  if (str.starts(ctype, 'audio/', 'image/', 'video/', 'font/'))
    return true;
  return false;
}

export function file_ctype(path){
  let ext = _path_ext(path);
  if (file_ctype_binary(path))
    return 'binary';
  if (ext=='json')
    return 'json';
  if (ext=='css')
    return 'css';
  return 'js';
}

const ctype_map = { // content-type
  js: {ctype: 'application/javascript'},
  mjs: {ctype: 'application/javascript', js_module: 'mjs'},
  ts: {tr: 'ts', ctype: 'application/javascript'},
  tsx: {tr: ['ts', 'jsx'], ctype: 'application/javascript'},
  jsx: {tr: 'jsx', ctype: 'application/javascript'},
  json: {ctype: 'application/json'},
  css: {ctype: 'text/css'},
  wasm: {ctype: 'application/wasm'},
  text: {ctype: 'plain/text'},
  bin: {ctype: 'application/octet-stream'},
  ico: {ctype: 'image/x-icon'},
};
export function ctype_get(ext){
  let t = _O_has(ctype_map, ext);
  if (!t){
    if (!(t = mime_db.ext2mime[ext]))
      return;
    return {ctype: t};
  }
  t = {...t};
  t.ext = ext;
  return t;
}

export function patch_json(json, patch){
  if (!patch.json)
    return;
  function do_patch(_json, _patch, key){
    for (let [k, v] of OE(_patch)){
      if (v==null)
        delete _json[k];
      else if (typeof v!='object')
        _json[k] = v;
      else if (typeof _json[k]!='object')
        _json[k] = v;
      else if (Array.isArray(_patch[k]))
        _json[k] = v;
      else
        do_patch(_json[k], _patch[k]);
    }
  }
  do_patch(json, patch.json);
  return json;
}

// replace_line patch: {"from line(s)": "to line(s)"}. from is located as
// whole line(s), ignoring leading/trailing whitespace of each line. only the
// first match is replaced. missing: the from keys that were not found
export function patch_replace_line(text, patch){
  let lines = text.split('\n');
  let missing = [];
  for (let [from, to] of OE(patch.replace_line)){
    let f = from.split('\n').map(l=>l.trim());
    let found = -1;
    for (let i=0; found<0 && i+f.length<=lines.length; i++){
      let j;
      for (j=0; j<f.length; j++){
        if (lines[i+j].trim()!=f[j])
          break;
      }
      if (j==f.length)
        found = i;
    }
    if (found<0){
      missing.push(from);
      continue;
    }
    lines.splice(found, f.length, ...to.split('\n'));
  }
  return {text: lines.join('\n'), missing};
}

function test_lpm_import_lookup(){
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
  let t = (lfile, v)=>assert_eq(v, lpm_import_lookup({lpm_pkg, lfile}));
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
  let bi = {lmod: 'local/.lif.kernel/', pkg: {lif: {
    overrides: {'lif-kernel': 'local:/K//'},
    dependencies: {net: 'npm:lif-kernel/net', tls: 'npm:lif-kernel/tls',
      dns: 'npm:lif-kernel/dns'}}}};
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
  // browser of the pkg: false is an empty module, of the lif-kernel in use
  t({browser: {fs: false}}, 'npm/fs', 'local/K//empty');
  t({browser: {fs: false}}, 'npm/fs/promises');
  t({browser: {'fs/promises': false}}, 'npm/fs/promises', 'local/K//empty');
  t({browser: {'@sc/fs': false}}, 'npm/@sc/fs', 'local/K//empty');
  t({browser: {net: false}}, 'npm/net', 'local/K//empty');
  t({browser: {fs: false}, dependencies: {fs: '1.2.3'}}, 'npm/fs',
    'local/K//empty');
  t({browser: {fs: false}, overrides: {fs: '1.2.3'}}, 'npm/fs',
    'npm/fs@1.2.3');
  t({browser: './br.js'}, 'npm/fs');
  // another module: its version is by the dependencies of the pkg
  t({browser: {stream: 'stream-b'}}, 'npm/stream', 'npm/stream-b');
  t({browser: {stream: 'stream-b'}, dependencies: {'stream-b': '^3.0.0'}},
    'npm/stream', 'npm/stream-b@^3.0.0');
  t({browser: {stream: 'stream-b/sub.js'},
    dependencies: {'stream-b': '^3.0.0'}}, 'npm/stream',
    'npm/stream-b@^3.0.0/sub.js');
  t({browser: {stream: 'net'}}, 'npm/stream', 'local/K//net');
  // a file of the pkg
  t({browser: {ws: './br.js'}}, 'npm/ws', 'npm/app@1.0.0/br.js');
  // not looked up again in browser
  t({browser: {a: 'b', b: 'a'}}, 'npm/a', 'npm/b');
  t({browser: {a: 'a'}, dependencies: {a: '1.0.0'}}, 'npm/a', 'npm/a@1.0.0');
  // an override on what a dependency gave: of the same pkg
  t = (pkg, parent, v)=>assert_eq(v, lpm_import_lookup({
    lpm_pkg: {lmod: 'npm/app@1.0.0', pkg, parent}, lfile: 'npm/net'}));
  let pkg = {dependencies: {net: 'npm:nodejs/net'},
    overrides: {nodejs: 'local:/N//'}};
  t(pkg, undefined, 'local/N//net');
  // also when a parent has it as a dependency, or overrides it
  t(pkg, {lmod: 'npm/par@1.0.0', pkg: {dependencies: {nodejs: '1.0.0'}}},
    'local/N//net');
  t(pkg, {lmod: 'npm/par@1.0.0', pkg: {overrides: {nodejs: '2.0.0'}}},
    'local/N//net');
  // no override: the dependency of the parent
  t({dependencies: {net: 'npm:nodejs/net'}},
    {lmod: 'npm/par@1.0.0', pkg: {dependencies: {nodejs: '1.0.0'}}},
    'npm/nodejs@1.0.0/net');
}

function test_lpm(){
  in_test = 1;
  let t = (url_uri, v)=>assert_obj(v, url_uri_type(url_uri));
  t('http://site.com/', 'url');
  t('http://site.com/a/b', 'url');
  t('https://site.com/a/b', 'url');
  t('blob:abcd', 'url');
  t('/dir', 'uri');
  t('/dir/a/b', 'uri');
  t('.', 'rel');
  t('./dir/a/b', 'rel');
  t('..', 'rel');
  t('../dir/a/b', 'rel');
  t('module', 'mod');
  t('module/a/b', 'mod');
  t('node:module', 'mod');
  t('node:module/a/b', 'mod');
  t = (npm, v)=>assert_obj(v, npm_norm(npm));
  t('mod', 'mod');
  t('.lif/npm/mod', 'mod');
  t('local:/mod//file', '.lif/local/mod//file');
  t('.lif/local/mod//file', '.lif/local/mod//file');
  t('git://github.com/user/repo', '.lif/git/github.com/user/repo');
  t('git+https://github.com/user/repo', '.lif/git/github.com/user/repo');
  t('git://github.com/user/repo/submod//file#ver',
    '.lif/git/github.com/user/repo@ver/submod//file');
  t('.lif/git/github.com/user/repo@ver/submod//file',
    '.lif/git/github.com/user/repo@ver/submod//file');
  t('github:user/repo/submod//file#ver',
    '.lif/git/github.com/user/repo@ver/submod//file');
  t('user/repo#ver', '.lif/git/github.com/user/repo@ver');
  t('user/repo', 'user/repo'); // notice: in NPM this is github:user/repo
  t('user/repo#', '.lif/git/github.com/user/repo');
  t('https://site.com/dir/file', '.lif/https/site.com/dir/file');
  // XXX: missing detection of git hosts
  t('https://github.com/user/repo', '.lif/https/github.com/user/repo');
  t = (npm, v)=>assert_obj_f(v, T_npm_parse(npm));
  t('@noble/hashes@1.2.0/esm/utils.js',
    {name: '@noble/hashes', scoped: true,
    ver: '@1.2.0',
    lmod: 'npm/@noble/hashes@1.2.0', path: '/esm/utils.js'});
  t('@noble/hashes@1.2.0/esm/utils.js',
    {name: '@noble/hashes', scoped: true,
    ver: '@1.2.0',
    lmod: 'npm/@noble/hashes@1.2.0', path: '/esm/utils.js'});
  t = (lfile, v)=>{
    let t;
    assert_obj_f(v, t=lfile_parse(lfile));
    if (v)
      assert_eq(lfile, T_lfile_str(t));
  };
  t('local/package.json', {reg: 'local', submod: '',
    lmod: 'local', path: '/package.json'});
  t('local/mod/sub/package.json', {reg: 'local', submod: '',
    lmod: 'local', path: '/mod/sub/package.json'});
  t('local/mod/sub//package.json', {reg: 'local', submod: '/mod/sub/',
    lmod: 'local/mod/sub/', path: '/package.json'});
  t('local/mod/sub//dir/file', {reg: 'local', submod: '/mod/sub/',
    lmod: 'local/mod/sub/', path: '/dir/file'});
  t('local/mod/dir/', {reg: 'local', submod: '',
    lmod: 'local', path: '/mod/dir/'});
  t('local/mod/sub//', {reg: 'local', submod: '/mod/sub/',
    lmod: 'local/mod/sub/', path: '/'});
  t('npm/mod/dir/file', {reg: 'npm', submod: '',
    lmod: 'npm/mod', path: '/dir/file'});
  t('npm/mod/dir/file', {reg: 'npm', submod: '',
    lmod: 'npm/mod', path: '/dir/file'});
  t('npm/mod/dir/', {reg: 'npm', submod: '',
    lmod: 'npm/mod', path: '/dir/'});
  t('npm/mod/.lif.imp/', {reg: 'npm', submod: '',
    lmod: 'npm/mod', path: '/.lif.imp/'});
  t('npm/mod/.lif.imp/dir/', {reg: 'npm', submod: '',
    lmod: 'npm/mod', path: '/.lif.imp/dir/'});
  t('npm/mod/sub//', {reg: 'npm', submod: '/sub/',
    lmod: 'npm/mod/sub/', path: '/'});
  t('npm/mod/', {reg: 'npm', submod: '', lmod: 'npm/mod', path: '/'});
  t = (v, lfile)=>assert_eq(v, !!lfile_parse(lfile));
  t(true, 'npm/mod/dir/file.js');
  t(true, 'npm/mod/dir//file.js');
  t(false, 'git/github.com/user/repo@/package.json');
  t = (imp, lmod_self, v)=>assert_eq(v, lfile_imp_rel(imp, lmod_self));
  t('mod', 'npm/self/file.js', './.lif.imp/mod');
  t('mod', 'npm/self/a/file.js', '../.lif.imp/mod');
  t('mod', 'npm/self/a/b/file.js', '../../.lif.imp/mod');
  t('mod', 'npm/self/a//b/file.js', '../.lif.imp/mod');
  t('mod', 'git/github/repo/user/a/b/file.js', '../../.lif.imp/mod');
  t('mod', 'git/github/repo/user/a//b/file.js', '../.lif.imp/mod');
  t('mod@1.2.3', 'npm/self/a/b/file.js', '../../.lif.imp/mod@1.2.3');
  t('mod/b', 'npm/self/a/b/file.js', '../../.lif.imp/mod/b');
  t = (dep, v, opt={})=>assert_eq(v,
    npm_import_parse({lmod_self: 'npm/self@4.5.6', lfile: 'npm/xxx', dep, ...opt}));
  t('npm:react', 'npm/react');
  t('npm:react/index.js', 'npm/react/index.js');
  t('npm:@mod/sub@1.2.3/index.js', 'npm/@mod/sub@1.2.3/index.js');
  t('1.2.3', 'npm/xxx@1.2.3');
  t('=1.2.3', 'npm/xxx@=1.2.3');
  t('~1.2.3', 'npm/xxx@~1.2.3');
  t('^1.2.3', 'npm/xxx@^1.2.3');
  t('>=1.2.3', 'npm/xxx@>=1.2.3');
  t('git://github.com/mochajs/mocha', 'git/github.com/mochajs/mocha');
  t('git+https://github.com/mochajs/mocha', 'git/github.com/mochajs/mocha');
  t('github:mochajs/mocha', 'git/github.com/mochajs/mocha');
  t('git://github.com/mochajs/mocha.git#4727d357ea',
    'git/github.com/mochajs/mocha@4727d357ea');
  // XXX temporarily ignore ^. real fix should be in version lookup code.
  // lookup newest release on branch
  0 && t('git://github.com/mochajs/mocha.git#^4727d357ea',
    'git/github.com/mochajs/mocha@4727d357ea');
  0 && t('git://github.com/mochajs/mocha.git#=4727d357ea',
    'git/github.com/mochajs/mocha@4727d357ea');
  t('git://github.com/mochajs/mocha.git/index.js#4727d357ea',
    'git/github.com/mochajs/mocha@4727d357ea/index.js');
  t('git://github.com/mochajs/mocha/dir/file.js',
    'git/github.com/mochajs/mocha/dir/file.js');
  t('git://github.com/npm/cli.git#v1.0.27', 'git/github.com/npm/cli@v1.0.27');
  t('git://github.com/npm/cli.git#semver:~1.0.27',
    'git/github.com/npm/cli@semver:~1.0.27');
  t('https://github.com/npm/cli.git#v1.0.27',
    'git/github.com/npm/cli@v1.0.27');
  t('https://github.com/npm/cli#v1.0.27', 'git/github.com/npm/cli@v1.0.27');
  t('https://gitlab.com/npm/cli#v1.0.27', 'git/gitlab.com/npm/cli@v1.0.27');
  t('https://any.com/dir', 'https/any.com/dir/');
  t('http://any.com/dir', 'http/any.com/dir/');
  t('https://any.com:9000/dir', 'https/any.com:9000/dir/');
  t('http://any.com:9000/dir', 'http/any.com:9000/dir/');
  t('file:./dir/index.js', 'npm/self@4.5.6/dir/index.js');
  t('file:./dir//index.js', 'npm/self@4.5.6/dir//index.js');
  t('file:./dir/index.js', 'local/mod//dir/index.js',
    {lmod_self: 'local/mod/'});
  t('file:./dir//index.js', 'local/mod/dir//index.js',
    {lmod_self: 'local/mod/'});
  t('file:./dir/index.js', 'git/github.com/user/repo/mod//dir/index.js',
    {lmod_self: 'git/github.com/user/repo/mod/'});
  t('file:./dir//index.js', 'git/github.com/user/repo/mod/dir//index.js',
    {lmod_self: 'git/github.com/user/repo/mod/'});
  t('file:./dir/pkg//', 'local/mod/dir/pkg//',
    {lmod_self: 'local/mod/'});
  t('file:./dir/pkg//', 'local/mod/dir/pkg//sub/file.js',
    {lmod_self: 'local/mod/', lfile: 'npm/xxx/sub/file.js'});
  t('file:./dir/pkg//', 'local/mod/dir/pkg//package.json',
    {lmod_self: 'local/mod/', lfile: 'npm/xxx/package.json'});
  t('file:./dir/pkg//', 'local/mod/dir/pkg//sub/file.js',
    {lmod_self: 'local/mod/', lfile: 'npm/@scope/xxx/sub/file.js'});
  t('file:./dir/pkg//', 'git/github.com/user/repo/mod/dir/pkg//sub/file.js',
    {lmod_self: 'git/github.com/user/repo/mod/', lfile: 'npm/xxx/sub/file.js'});
  t('file:./dir', 'local/mod//dir/sub/file.js',
    {lmod_self: 'local/mod/', lfile: 'npm/xxx/sub/file.js'});
  t('file:./dir', 'npm/self@4.5.6/dir/sub/file.js',
    {lfile: 'npm/xxx/sub/file.js'});
  t('./dir/index.js', 'npm/self@4.5.6/dir/index.js');
  t('npm:self/dir/index.js', 'npm/self/dir/index.js');
  t('npm:self/dir/index.js', 'npm/self@4.5.6/dir/index.js',
    {pkg_name: 'self'});
  t('node:path', 'npm/node:path');
  t('node:path/a/b', 'npm/node:path/a/b');
  t('http://localhost:3000/lif-kernel', // XXX
    'http/localhost:3000/lif-kernel//util.js',
    {lfile: 'npm/lif-kernel/util.js'});
  t('git://github.com/mochajs/mocha',
    'git/github.com/mochajs/mocha/mod.js',
    {lfile: 'npm/mochajs/mod.js'});
  t('lif:npm/react', 'npm/react');
  t('.lif/npm/react', 'npm/react');
  t('lif:git/github.com/npm/cli@v1.0.27','git/github.com/npm/cli@v1.0.27');
  t('user/repo#ver', 'git/github.com/user/repo@ver');
  t('user/repo'); // notice: in NPM this is github:user/repo
  t('user/repo#', 'git/github.com/user/repo');
  t('local:/mod', 'local/mod');
  t('local:/mod/', 'local/mod/');
  t('local:/mod//', 'local/mod//');
  t('local:/mod', 'local/mod/f', {lfile: 'npm/MOD/f'});
  t('local:/mod/', 'local/mod/f', {lfile: 'npm/MOD/f'});
  t('local:/mod//', 'local/mod//f', {lfile: 'npm/MOD/f'});
  t = (lfile, dep, v)=>
    assert_eq(v, npm_import_parse({lmod_self: 'npm/mod', lfile, dep}));
  t('npm/react', '^18.3.1', 'npm/react@^18.3.1');
  t('npm/react/file', '^18.3.1', 'npm/react@^18.3.1/file');
  t('npm/xxx', 'local:/', 'local/');
  t('npm/xxx/file', 'local:/', 'local/file');
  t('npm/xxx/file', 'local:/DIR', 'local/DIR/file');
  t('npm/xxx/file', 'local:/DIR//', 'local/DIR//file');
  t('npm/react', '18.3.1', 'npm/react@18.3.1');
  t('npm/react', '=18.3.1', 'npm/react@=18.3.1');
  t('npm/react', '>=18.3.1', 'npm/react@>=18.3.1');
  t('npm/react', '^18.3.1', 'npm/react@^18.3.1');
  t('npm/react/index.js', '^18.3.1', 'npm/react@^18.3.1/index.js');
  t('npm/pages/_app.tsx', './pages', 'npm/mod/pages/_app.tsx');
  t('npm/loc/file.js', 'local:/loc//', 'local/loc//file.js');
  t('npm/rmod', 'npm:react@18.3.1', 'npm/react@18.3.1');
  t('npm/os/dir/index.js', '.lif/git/github.com/repo/mod',
    'git/github.com/repo/mod/dir/index.js');
  t('npm/mod2/dir/main.tsx', '.lif/local/MOD/',
    'local/MOD//dir/main.tsx');
  t('npm/http1/dir/main.tsx', 'http://localhost:3000/MOD',
    'http/localhost:3000/MOD//dir/main.tsx');
  t('npm/http2/dir/main.tsx', 'http://localhost:3000/MOD',
    'http/localhost:3000/MOD//dir/main.tsx');
  t('npm/https1/dir/main.tsx', 'https://localhost:3000/MOD',
    'https/localhost:3000/MOD//dir/main.tsx');
  t('npm/http2/dir/main.tsx', '.lif/http/localhost:3000/MOD/',
    'http/localhost:3000/MOD//dir/main.tsx');
  //t('npm/os/dir/index.js', 'git:user/github.com/repo/mod',
  //  'git/github.com/repo/mod/dir/index.js');
  t = (npm, v)=>assert_eq(v, npm_to_lfile(npm));
  t('mod', 'npm/mod');
  t('mod/dir/file', 'npm/mod/dir/file');
  t('@mod/sub', 'npm/@mod/sub');
  t('@mod/sub/', 'npm/@mod/sub/');
  t('@mod/sub/file', 'npm/@mod/sub/file');
  t('.lif/npm/mod', 'npm/mod');
  t('npm:mod', 'npm/mod');
  t('npm:mod/a/b', 'npm/mod/a/b');
  t('node:mod', 'npm/node:mod');
  t('node:mod/a/b', 'npm/node:mod/a/b');
  t('.lif/npm/mod/dir/file', 'npm/mod/dir/file');
  t('.lif/git/github.com/a_user/a_repo', 'git/github.com/a_user/a_repo');
  t('git://github.com/a_user/a_repo', 'git/github.com/a_user/a_repo');
  t('github:a_user/a_repo', 'git/github.com/a_user/a_repo');
  t('github:lif-zone/lif@br_lif', 'git/github.com/lif-zone/lif@br_lif');
  t('github:lif-zone/lif#br_lif', 'git/github.com/lif-zone/lif@br_lif');
  t('github:user/repo.git@dev/file.js', 'git/github.com/user/repo@dev/file.js');
  t('github:user/repo@');
  t('github:user/repo#', 'git/github.com/user/repo');
  t('github:user/repo@main#dev');
  t('.lif/git/github.com/a_user/a_repo/dir/file',
    'git/github.com/a_user/a_repo/dir/file');
  t('.lif/local/file.js', 'local/file.js');
  t('local:/file.js', 'local/file.js');
  t('.lif/local/file.js', 'local/file.js');
  t('.lif/local/mod//file.js', 'local/mod//file.js');
  t('http://site/dir', 'http/site/dir');
  t('https://site/dir', 'https/site/dir');
  // XXX need to make _npm_parse more strict
  0 && t('npm:a space');
  0 && t('a space');
  0 && t('npm:..');
  0 && t('..');
  0 && t(':x');
  t = (lfile, v)=>assert_eq(v, lfile_to_npm(lfile));
  t('npm/mod', 'mod');
  t('npm/mod/file.js', 'mod/file.js');
  t('npm/mod/sub//file.js', 'mod/sub//file.js');
  t(lfile_parse('npm/mod/sub//file.js'), 'mod/sub//file.js');
  t('git/github.com/user/repo', '.lif/git/github.com/user/repo');
  t('git/gitlab.com/user/repo/file.js',
    '.lif/git/gitlab.com/user/repo/file.js');
  t('local', '.lif/local');
  t('local/file.js', '.lif/local/file.js');
  t('local/dir/file.js', '.lif/local/dir/file.js');
  t('local/sub//dir/file.js', '.lif/local/sub//dir/file.js');
  t = (lfile, lmod, path)=>{
    let u = T_lfile_parse(lfile);
    assert_eq(path, u.path);
    assert_eq(lmod, u.lmod);
    assert_eq(lmod, T_lfile_lmod(lfile));
    assert_eq(lfile, T_lfile_str(u));
  };
  t('local', 'local', '');
  t('local/main.tsx', 'local', '/main.tsx');
  t('local/mod//dir/main.tsx', 'local/mod/', '/dir/main.tsx');
  t('local/mod//', 'local/mod/', '/');
  1 && t('local/mod/', 'local', '/mod/');
  t('npm/mod', 'npm/mod', '');
  t('npm/mod/dir/main.tsx', 'npm/mod', '/dir/main.tsx');
  t('npm/@/lib/utils', 'npm/@', '/lib/utils'); // @/x of vite, nextjs
  t('git/github.com/user/repo', 'git/github.com/user/repo', '');
  t('git/github.com/user/repo/dir/file.js',
    'git/github.com/user/repo', '/dir/file.js');
  t('git/github.com/user/repo/mod//dir/file.js',
    'git/github.com/user/repo/mod/', '/dir/file.js');
  t('git/github.com/user/repo@ver/mod//dir/file.js',
    'git/github.com/user/repo@ver/mod/', '/dir/file.js');
  t = (lmod, submod)=>{
    let u = T_lmod_parse(lmod);
    assert_eq('/', u.path);
    assert_eq(lmod, u.lmod);
    assert_eq(submod, u.submod);
    assert_eq(lmod, T_lmod_str(u));
  };
  t('local', '');
  t('local/submod/', '/submod/');
  t('local/submod/sub/', '/submod/sub/');
  t('npm/mod', '');
  t('npm/mod/dir/', '/dir/');
  t('git/github.com/user/repo', '');
  t('git/github.com/user/repo/submod/sub/', '/submod/sub/');
  t = (lfile)=>assert_eq(lfile, T_lfile_str(T_lfile_parse(lfile)));
  t('npm/mod/dir/main.tsx');
  t('npm/mod/dir//main.tsx');
  t('lifcoin/inscription/1234');
  t('bitcoin/inscription/1234');
  t('lifcoin/block/1234');
  t('bitcoin/block/1234');
  t = (lmod)=>assert_eq(lmod, T_lmod_str(T_lmod_parse(lmod)));
  t('npm/mod');
  t('npm/mod@1.2.3');
  t('npm/mod/submod/sub/');
  t('git/github.com/user/repo');
  t('git/github.com/user/repo/submod/');
  t = (lfile, v)=>assert_eq(v||lfile, lfile_no_submod(lfile));
  t('npm/react@18.3.1/index.js');
  t('git/github.com/a/b@1.2.3/web/m.js');
  t('https/site.com/a/b.js');
  t('npm/a/--ver');
  t('npm/lif-kernel@1.2.3/compat//net.js', 'npm/lif-kernel@1.2.3/compat/net.js');
  t('npm/@scope/a@1.0.0/sub/dir//x/y.js', 'npm/@scope/a@1.0.0/sub/dir/x/y.js');
  t('git/github.com/a/b@1.2.3/web//m.js', 'git/github.com/a/b@1.2.3/web/m.js');
  t('git/github.com/a/b@1.2.3/web//', 'git/github.com/a/b@1.2.3/web/');
  t('local/.lif.lif-kernel//hi.js', 'local/.lif.lif-kernel/hi.js');
  t = (v, url_uri, base)=>assert_obj_f(v, T_npm_url_base(url_uri, base));
  t({path: '/a/b', origin: 'http://dns', is: {url: 1}},
    'http://dns/a/b', 'http://oth/c/d');
  t({path: '/c/a/b', origin: 'http://oth', is: {url: 1, rel: 1}},
    './a/b', 'http://oth/c/d');
  t({path: '/c/d', is: {uri: 1}}, '/c/d', '/dir/a/b');
  t({path: '/c//d', is: {uri: 1}}, '/c//d', '/dir/a/b');
  t({path: '/dir/a/c/d', is: {uri: 1, rel: 1}}, './c/d', '/dir/a/b');
  t({path: '/dir/c/d', is: {uri: 1, rel: 1}}, '../c/d', '/dir/a/b');
  t({path: '/c/d', is: {uri: 1, rel: 1}}, '../../../../c/d', '/dir/a/b');
  t({path: 'mod/c/d', is: {mod: 1}}, 'mod/c/d', 'mod/a/b');
  t({path: 'mod/a/c/d', is: {mod: 1, rel: 1}}, './c/d', 'mod/a/b');
  t({path: 'mod/c/d', is: {mod: 1, rel: 1}}, '../c/d', 'mod/a/b');
  t({path: 'mod/c/d', is: {mod: 1, rel: 1}}, '../../../c/d', 'mod/a/b');
  t({path: '@mod/v/c/d', is: {mod: 1, rel: 1}},
    '../../../c/d', '@mod/v/a/b');
  t({path: 'mod@1.2.3/c/c/d', is: {mod: 1, rel: 1}},
    './c/d', 'mod@1.2.3/c/a');
  t({path: 'mod@1.2.3/c/d', is: {mod: 1, rel_ver: 1}},
    'mod/c/d', 'mod@1.2.3/c/a');
  t({path: 'mod@4.5.6/c/d', is: {mod: 1}}, 'mod@4.5.6/c/d', 'mod@1.2.3/c/a');
  t({path: 'mod/c/d', is: {mod: 1}}, 'mod/c/d', 'other@1.2.3/c/a');
  t({path: '.lif/git/github.com/user/repo@v1.2.3/c/d',
      is: {mod: 1, rel_ver: 1}},
    '.lif/git/github.com/user/repo/c/d',
    '.lif/git/github.com/user/repo@v1.2.3/c/a');
  t({path: '.lif/git/github.com/user/repo/c/d', is: {mod: 1}},
    '.lif/git/github.com/user/repo/c/d',
    '.lif/git/github.com/other/repo@v1.2.3/c/a');
  t({path: 'mod/sub//a/c/d', is: {mod: 1, rel: 1}}, './c/d', 'mod/sub//a/b');
  t({path: '@mod/sub/a/c/d', is: {mod: 1, rel: 1}}, './c/d', '@mod/sub/a/b');
  t({path: '.lif/git/github.com/user/repo@1.2.3/a/c/d', is: {mod: 1, rel: 1}},
    './c/d', '.lif/git/github.com/user/repo@1.2.3/a/b');
  t = (lfile, v)=>assert_eq(v, lfile_to_sw_passthrough(lfile));
  t('local/dir/file.js', '/dir/file.js');
  t('local/dir//file.js', '/dir/file.js');
  t('http/localhost:3000/dir//file.js', 'http://localhost:3000/dir/file.js');
  t('npm/mod/file.js', '/.lif/npm/mod/file.js');
  t = (lfile, v)=>{
    assert_eq(v.type=='missing', lfile_ver_missing(lfile));
    assert_eq(!!v.perm, lfile_is_perm(lfile));
    assert_eq(!!v.final, lfile_ver_final(lfile));
    assert_eq(v.type, lfile_ver_type(lfile));
  };
  t('npm/mod@1.2.3/file', {perm: true, final: true, type: 'final'});
  t('npm/mod@1.2.3/.lif.imp/mod2', {perm: false, final: true, type: 'final'});
  t('npm/mod/dir', {type: 'missing'});
  t('npm/other@1.2.3/file', {perm: true, final: true, type: 'final'});
  t('npm/node:path', {type: 'missing'});
  t('npm/node:path@26.1.0', {perm: true, final: true, type: 'final'});
  t('npm/node:path@^26.1.0', {type: 'semver'});
  t('local/dir/file', {final: true});
  t('local/dir@1.2.3/file', {final: true}); // useless and invalid
  t('git/github.com/user/repo/dir', {type: 'missing'});
  t('git/github.com/user/repo@a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7/dir',
    {perm: true, final: true, type: 'final'});
  t('git/github.com/user/repo@a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7b6b6b6b6b6b6b6b6b6b6b6b6/dir',
    {perm: true, final: true, type: 'final'});
  t('git/github.com/user/repo@a7a7a7a7/dir', {type: 'final_commitish'});
  t('git/github.com/user/repo@1.2.3/file', {type: 'tag'});
  t('git/github.com/user/repo@v1.2.3/file', {type: 'tag'});
  t('git/github.com/user/repo@semver:1.2.3/file', {type: 'semver'});
  t = (uri_self, imp, v)=>assert_eq(v, imp_uri(uri_self, imp));
  t('/.lif/npm/mod@1.2.3/x', './a/f', '/.lif/npm/mod@1.2.3/a/f');
  t('/.lif/npm/mod@1.2.3/c/d', '../a/f', '/.lif/npm/mod@1.2.3/a/f');
  t('/.lif/local/mod//x/y', './a/f', '/.lif/local/mod//x/a/f');
  t('/.lif/npm/mod@1.2.3/x', 'MOD/f', '/.lif/npm/mod@1.2.3/.lif.imp/MOD/f');
  t('/.lif/npm/mod@1.2.3/x', 'MOD@4.5.6/f',
    '/.lif/npm/mod@1.2.3/.lif.imp/MOD@4.5.6/f');
  t('/.lif/npm/mod@1.2.3/x', 'mod/f', '/.lif/npm/mod@1.2.3/f');
  t('/.lif/npm/mod@1.2.3/x', 'mod@1.2.3/f', '/.lif/npm/mod@1.2.3/f');
  t('/.lif/npm/mod@1.2.3/x', 'mod@4.5.6/f',
    '/.lif/npm/mod@1.2.3/.lif.imp/mod@4.5.6/f');
  t(null, 'mod/f', '/.lif/npm/mod/f');
  t('/.lif/npm/mod@1.2.3/x', 'https://x.y/z', 'https://x.y/z');
  t('/.lif/npm/mod@1.2.3/x', '/.lif/npm/mod@4.5.6/x', '/.lif/npm/mod@4.5.6/x');
  t('/.lif/npm/mod@1.2.3/x', 'node:path/a/b',
    '/.lif/npm/mod@1.2.3/.lif.imp/node:path/a/b');
  t = (lfile, base, v)=>assert_eq(v, lfile_ver_from_base(lfile, base));
  t('npm/mod/dir', 'npm/mod@1.2.3/file', 'npm/mod@1.2.3/dir');
  t('npm/mod/dir', 'npm/mod/file');
  t('npm/mod/dir', 'npm/mod/dir');
  t('npm/mod/dir', 'npm/other@1.2.3/file');
  t('local/dir/file', 'local/dir@1.2.3/file');
  t('git/github.com/user/repo/dir', 'git/github.com/user/repo@1.2.3/file',
    'git/github.com/user/repo@1.2.3/dir');
  t = (path, match, tr, v)=>assert_obj(v, export_path_match(path, match, tr));
  t('./file', './file', './file', './file');
  t('.', '.', '.', '.');
  t('.', './abc', './def', undefined);
  t('file', 'f', 'd', undefined);
  t('.', '.', './index.js', './index.js');
  t('./file', './file', './file.js', './file.js');
  t('.', './f', './d', undefined);
  t('./abc/file.js', './abc/*', './def/*', './def/file.js');
  t('./abc/dir/file.js', './abc/*', './def/*', './def/dir/file.js');
  t('./abc/file.js', './abc/*.js', './def/*', './def/file');
  t('./abc/dir/file.js', './abc/*.js', './def/*', undefined);
  t('./abc/file.js', './abc/*', './def/*.js', './def/file.js.js');
  t('./abc/dir/file.js', './abc/*', './def/*.js', undefined);
  t('./abc/file.js', './*/file.js', './def/*.js', './def/abc.js');
  t('./abc/xxx/file.js', './*/file.js', './def/*.js', undefined);
  t('./abc/file.js', './*/file.js', './def/*', './def/abc');
  t('./abc/xxx/file.js', './*/file.js', './def/*', undefined);
  t = (path, match, v)=>assert_eq(v, export_path_match(path, match));
  t('./esm/file.js', './esm/*', true);
  t('./esm/file.js', './esm/*.js', true);
  t('./esm/file.js', './esm/*.css');
  t('./esm/file.js', './esm');
  t('./esm/file.js', './file.js');
  t('./esm/file.js', './*/file.js', true);
  t('./file.js', './file.jss');
  t = (file, fix)=>assert_eq(fix, export_file_fixup(file));
  t(undefined, undefined);
  t('.', undefined);
  t('./', undefined);
  t('/abc', undefined);
  t('./abc', './abc');
  t('abc', './abc');
  t('npm:abc', 'npm:abc');
  t('npm:mod/abc', 'npm:mod/abc');
  t('github:user/repo/abc', 'github:user/repo/abc');
  t = (pkg, file, v)=>assert_obj(v, pkg_exports_lookup(pkg, file));
  t({}, '.', undefined);
  t = (pkg, file, v)=>assert_obj(v, pkg_exports_lookup(pkg, file,
    {all: 1}));
  t({}, '.', []);
  t({exports: {'.': './exp'}}, '.', ['./exp']);
  t({exports: './exp', main: './Main'}, '.', ['./exp', './Main']);
  t({exports: {'.': './exp'}}, './package.json', ['./package.json']);
  t({exports: {'.': {require: './r.js', import: './i.mjs'}}}, '.',
    ['./i.mjs', './r.js']);
  t({exports: {'.': {import: './a.js', default: './a.js'}}}, '.', ['./a.js']);
  // uint8array-tools@0.0.9: conditions with no '.'
  t({main: './n.cjs', exports: {node: {import: './n.js'}, browser: './b.js',
    default: './b.js'}}, '.', ['./b.js', './n.cjs']);
  // async-function@1.0.0
  t({main: './index.js', exports: {'.': [{'module-sync': './require.mjs',
    import: './index.mjs', default: './index.js'}, './index.js']}}, '.',
    ['./index.mjs', './index.js']);
  t({exports: {'./*': {import: './esm/*', require: './cjs/*'}}}, './a.js',
    ['./esm/a.js', './cjs/a.js']);
  t({main: './Main', module: './Mod', browser: './Br'}, '.',
    ['./Br', './Mod', './Main']);
  t({browser: {'./a.js': false}}, './a.js', ['npm:lif-kernel/empty']);
  t = (pkg, file, v)=>assert_obj(v, pkg_exports_lookup(pkg, file,
    {style: true}));
  t({exports: {'.': {style: './a.css', import: './a.mjs'}}}, '.', './a.css');
  t({exports: {'./*.css': './css/*.css'}}, './a.css', './css/a.css');
  t({style: 'a.css', main: 'a.js'}, '.', './a.css');
  t({main: 'a.js'}, '.', './a.js');
  t = (pkg, file, v)=>assert_obj(v, pkg_exports_lookup(pkg, file));
  t({exports: {'.': './exp'}}, '.', './exp');
  t({exports: {'.': './exp'}}, './', './exp');
  t({exports: {'.': './exp'}}, './exp');
  t({exports: {'.': './exp'}}, './package.json', './package.json');
  t({exports: {'./package.json': './x'}}, './package.json', './package.json');
  t({exports: {'.': './exp'}, lif: {exports: {'.': './abc'}}}, '.', './abc');
  t({main: './Main', exports: {'.': './exp'}}, '.', './exp');
  t({main: './Main', exports: {'./x': './exp'}}, '.', './Main');
  t({main: './Main', lif: {exports: {'.': './exp'}}}, '.', './exp');
  t({main: './Main', lif: {exports: {'./x': './exp'}}}, '.', './Main');
  t({main: './Main'}, '.', './Main');
  t({main: './Main'}, './Main');
  t({main: 'Main'}, './Main');
  t({main: './Main', module: './Mod'}, './Mod');
  t({main: './Main', module: 'Mod'}, './Mod');
  t({main: './Main', exports: './Exp'}, './Exp');
  t({exports: {'.': {server: './ser', default: './def'}}}, '.', './def');
  t({exports: {'.': {default: './def', import: './imp', module: './mod'}}},
    '.', './mod');
  t({exports: {'.': {default: './def'}}, default: './Def'}, '.', './def');
  t({exports: {'.': {default: './def'}}, import: './Imp'}, '.', './def');
  t({exports: {'.': {import: './imp'}}, module: './Mod'}, '.', './imp');
  t({exports: {'.': './imp'}, module: './Mod'}, '.', './imp');
  t({exports: {'.': {require: './req'}}}, '.', './req');
  t({exports: {'.': './exp'}}, './a');
  t({exports: {'./a': './b'}}, './a', './b');
  t({exports: {'./a': {default: './Def', import: './Imp'}}}, './a', './Imp');
  t({exports: {'./a': './b'}}, './a', './b');
  t({exports: {'./a/*': './b/*'}}, './a/A', './b/A');
  t({exports: {'./a/*.js': './b/*.esm'}}, './a/A'); // * allowed only at end
  t({exports: {'./a/*': './b/*.esm'}}, './a/A', './b/A.esm');
  t({exports: {'./a/*': './b/*.esm'}}, './a/A', './b/A.esm');
  t({exports: {'./a/*': './b/*.esm'}}, './a/A', './b/A.esm');
  t({browser: './br'}, '.', './br');
  t({browser: 'br'}, '.', './br');
  t({browser: './br', exports: './ex'}, '.', './ex');
  t({browser: {'./a' : './br'}}, './a', './br');
  t({browser: {'./a' : {default: './Def',  import: './Imp'}}}, './a', './Imp');
  t({browser: {'./a': false}}, './a', 'npm:lif-kernel/empty');
  t({browser: {'./a': false}}, './b');
  t({browser: {'./a': false}, exports: {'./a': './ex'}}, './a', './ex');
  t({exports: {'./a': ['./b']}}, './a', './b');
  t({exports: {'./a': ['./b']}}, './a', './b');
  t({exports: {'./a': [{default: './c'}, './b']}}, './a', './c');
  t({exports: {'./a': [{default: null}, null, './b']}}, './a', './b');
  t({exports: {'./a*': './1*', './ab*': './2*'}}, './abc', './2c');
  t({exports: {'./ab*': './1*', './a*': './2*'}}, './abc', './1c');
  t({exports: {'./*': './B*', './abc': './A'}}, './abc', './A');
  t({exports: {'./dir/*': 'npm:mod/*'}}, './dir/a/b', 'npm:mod/a/b');
  t({exports: {'./*': './esm/*'}}, './esm/a', './esm/a');
  t = (pkg, file, v)=>assert_obj(v, pkg_web_exports_lookup(pkg, file));
  t({web_exports: {'./abc': './def'}}, './abc', './def');
  t({web_exports: {'./abc': './def'}}, './abc/x');
  t({web_exports: {'./abc/*': './def/*'}}, './abc');
  t({web_exports: {'./abc/*': './def/*'}}, './abc/x', './def/x');
  t({web_exports: {'./abc/*': './def/*'}}, './abc/x/y', './def/x/y');
  t({web_exports: {'./abc/*/test': './def/*'}}, './abc/x/test', './def/x');
  t({web_exports: {'./abc/*/test': './def/*'}}, './abc/x/y/test');
  t({web_exports: {'./abc/*.js': './def/*.css'}}, './abc/x.js', './def/x.css');
  t({web_exports: {'./abc/*.js': './def/*.css'}}, './abc/x/y.js');
  t({web_exports: {'./dir/*': 'npm:mod/*'}}, './dir/a/b', 'npm:mod/a/b');
  t = (pkg, uri, v)=>assert_obj(v, pkg_web_exports_lookup(pkg, uri));
  let pkg = {web_exports: {
    './dir': './dir',
    './d1/d2/*': './other/*',
    './d1/file': './d1/d2/d3',
    './d1/dd': './',
    './*': './public/*',
    './abc/*.js': './def/*.esm',
  }};
  t(pkg, './');
  t(pkg, './dir/');
  t(pkg, './d1/d2/');
  t({lif: {web_exports: {'./': './index.html', './*': './public/*'}}},
    './', './index.html');
  t({web_exports: {'./*/': './*/index.html'}}, './docs/', './docs/index.html');
  t(pkg, './file', './public/file');
  t(pkg, './dir/file', './public/dir/file');
  t(pkg, './dir', './dir');
  t(pkg, './dir/*', './public/dir/*');
  t(pkg, './d1/d2/file', './other/file');
  t(pkg, './d1/dd/file', './public/d1/dd/file');
  t(pkg, './d1/dd', './');
  t(pkg, './abc/x.js', './def/x.esm');
  delete pkg.web_exports['./*'];
  t(pkg, './file', undefined);
  t(pkg, './dir/file', undefined);
  t(pkg, './dir', './dir');
  t(pkg, './dir/', undefined);
  t(pkg, './d1/d2/file', './other/file');
  t(pkg, './d1/dd/file', undefined);
  t(pkg, './d1/dd', './');
  t = (patches, v)=>assert_obj(v, pkg_patches_lmod({lif: {patches}}));
  t({'rxjs': 1, '@cycle/run': 2, 'rxjs@7.8.2': 3},
    {'npm/rxjs': 1, 'npm/@cycle/run': 2, 'npm/rxjs@7.8.2': 3});
  t({'github:user/repo': 1}, {'git/github.com/user/repo': 1});
  t({'lif:git/github.com/user/repo': 1}, {'git/github.com/user/repo': 1});
  t({'github:user/repo#5eea40e': 1}, {'git/github.com/user/repo@5eea40e': 1});
  t({'': 1, 'rxjs': 2}, {'npm/rxjs': 2});
  // relative keys: ./ and ./sub/dir//
  t = (patches, lmod_self, v)=>assert_obj(v,
    pkg_patches_lmod({lif: {patches}}, lmod_self));
  // ./ resolves to self
  t({'./': 1}, 'local/bluewallet/', {'local/bluewallet/': 1});
  t({'./': 1}, 'git/github.com/lif-zone/BlueWallet',
    {'git/github.com/lif-zone/BlueWallet': 1});
  t({'./': 1}, 'git/github.com/lif-zone/BlueWallet@5eea40e',
    {'git/github.com/lif-zone/BlueWallet@5eea40e': 1});
  t({'./': 1}, 'npm/my-pkg', {'npm/my-pkg': 1});
  // ./sub// resolves to self + submod
  t({'./blue_modules/bc-ur//': 1}, 'local/bluewallet/',
    {'local/bluewallet/blue_modules/bc-ur/': 1});
  t({'./blue_modules/bc-ur//': 1}, 'git/github.com/lif-zone/BlueWallet',
    {'git/github.com/lif-zone/BlueWallet/blue_modules/bc-ur/': 1});
  t({'./blue_modules/bc-ur//': 1},
    'git/github.com/lif-zone/BlueWallet@5eea40e',
    {'git/github.com/lif-zone/BlueWallet@5eea40e/blue_modules/bc-ur/': 1});
  // mixed relative and absolute
  t({'./': 1, 'rxjs': 2, './sub//': 3}, 'local/app/',
    {'local/app/': 1, 'npm/rxjs': 2, 'local/app/sub/': 3});
  t = (patches, lmod_self, v)=>assert_obj(v,
    patches_lfiles(pkg_patches_lmod({lif: {patches}}, lmod_self)));
  t(undefined, 'npm/app@1.0.0', []);
  t({'./': {'./a/b.js': 1, './c.js': 1}}, 'git/github.com/u/r@5eea40e',
    ['git/github.com/u/r@5eea40e/a/b.js', 'git/github.com/u/r@5eea40e/c.js']);
  t({'./sub/dir//': {'./dist/a.js': 1}}, 'git/github.com/u/r@5eea40e',
    ['git/github.com/u/r@5eea40e/sub/dir//dist/a.js']);
  t({'rxjs': {'./dist/x.js': 1}, 'rxjs@7.8.2': {'./y.js': 1},
    '@cycle/run': {'./package.json': 1}, 'github:user/repo': {'./z.js': 1}},
    'npm/app@1.0.0', ['npm/rxjs/dist/x.js', 'npm/rxjs@7.8.2/y.js',
    'npm/@cycle/run/package.json', 'git/github.com/user/repo/z.js']);
  t({'rxjs': {'dist/x.js': 1}}, 'npm/app@1.0.0', []);
  let patches_t = {
    'npm/rxjs/dist/x.js': 1,
    'npm/rxjs@7.8.2/y.js': 1,
    'git/github.com/u/r@5eea40e/sub/dir//dist/a.js': 1,
  };
  t = (lfile, v)=>assert_eq(v, patches_has(patches_t, lfile));
  t('npm/rxjs@7.8.2/dist/x.js', true);
  t('npm/rxjs@7.0.0/dist/x.js', true);
  t('npm/rxjs@7.8.2/dist/z.js', false);
  t('npm/rxjs@7.8.2/y.js', true);
  t('npm/rxjs@7.0.0/y.js', false);
  t('npm/rx@7.8.2/dist/x.js', false);
  t('git/github.com/u/r@5eea40e/sub/dir//dist/a.js', true);
  t('git/github.com/u/r@5eea40f/sub/dir//dist/a.js', false);
  t('git/github.com/u/r@5eea40e/sub/dir/dist/a.js', false);
  t('local/app//a.js', false);
  t = (lfile, v)=>assert_eq(v, patches_has({}, lfile));
  t('npm/rxjs@7.8.2/dist/x.js', false);
  let lpm_pkg = {lmod: 'npm/lif_os', pkg: {
    lif: {
      dependencies: {over: '2.0.0', optional: '^1.0.1'},
      optionalDependencies: {optional: '1.0.0'},
      overrides: {overg: '2.0.0'},
    },
    dependencies: {pages: './pages', loc: 'local:/loc//', react: '^18.3.1',
      'react/jsx': 'npm:other@1.0.0/x.js', 'pages/a.js': './b.js',
      dom: '>=18.3.1', os: '.lif/git/github.com/repo/mod', over: '1.0.0'},
    peerDependencies: {react_p: '^18.3.1', dom_p: '>=18.3.1'},
    overrides: {glb: '1.2.0', overg: '1.0.0'},
  }};
  t = (lfile, v)=>{
    let res = pkg_import_lookup({lmod_self: lpm_pkg.lmod, pkg: lpm_pkg.pkg,
      lfile});
    assert.eq(v.over, res.over);
    assert.eq(v.optional, res.optional);
    assert.eq(v.reg, res.reg);
    assert.eq(v.dev, res.dev);
    assert.eq(v.peer, res.peer);
  };
  t('npm/pages/_app.tsx', {reg: 'npm/lif_os/pages/_app.tsx'});
  t('npm/loc/file.js', {reg: 'local/loc//file.js'});
  t('npm/react', {reg: 'npm/react@^18.3.1'});
  t('npm/react/index.js', {reg: 'npm/react@^18.3.1/index.js'});
  t('npm/react/jsx', {reg: 'npm/other@1.0.0/x.js'});
  t('npm/react/jsx/deep', {reg: 'npm/react@^18.3.1/jsx/deep'});
  t('npm/pages/a.js', {reg: 'npm/lif_os/b.js'});
  t('npm/dom', {reg: 'npm/dom@>=18.3.1'});
  t('npm/react_p', {peer: 'npm/react_p@^18.3.1'});
  t('npm/dom_p', {peer: 'npm/dom_p@>=18.3.1'});
  t('npm/os/dir/index.js', {reg: 'git/github.com/repo/mod/dir/index.js'});
  t('npm/glb', {over: 'npm/glb@1.2.0'});
  t('npm/over', {reg: 'npm/over@2.0.0'});
  t('npm/overg', {over: 'npm/overg@2.0.0'});
  t('npm/optional', {optional: 'npm/optional@1.0.0',
    reg: 'npm/optional@^1.0.1'});
  t = (arg, v)=>assert_eq(v, npm_ver_lookup({pkg_ver, ...arg}));
  let pkg_ver = {time: {
    created: '2024-02-13T16:33:48.639Z',
    modified: '2024-05-27T21:37:19.361Z',
    '3.1.1': '2024-02-13T16:33:48.811Z',
    '3.1.2': '2024-02-13T16:38:16.974Z',
    '3.1.4': '2024-02-13T17:36:12.881Z',
    '3.2.0': '2024-03-17T22:32:47.128Z',
    '3.2.0-experimental': '2024-03-17T22:32:47.126Z',
    '3.2.0-experimental-2': '2024-03-17T22:32:47.129Z',
    '3.2.1-experimental': '2024-03-17T22:32:47.129Z',
    '3.2.2-experimental-2': '2024-03-17T22:32:47.129Z',
  }};
  t({}, '3.2.0');
  t({date: '2024-02-13T16:38:16.973Z'}, '3.1.1');
  t({date: '2024-02-13T16:38:16.974Z'}, '3.1.2');
  t({date: '2024-02-13T16:38:16.975Z'}, '3.1.2');
  t({date: '2024-03-17T22:32:47.128Z'}, '3.2.0');
  t({date: '2024-03-17T22:32:47.130Z'}, '3.2.0');
  t({date: '2024-03-13T16:33:48.639Z'}, '3.1.4');
  t({date: '2024-03-13T16:33:48.638Z'}, '3.1.4');
  t({date: '2024-01-01T00:00:00.000Z'}); // closest 3.1.1
  t({date: '2024-04-01700:00:00.000Z'}, '3.2.0');
  if (0)
  t({ver: ''}, '@3.2.0');
  pkg_ver = {time: {
    created: '2024-02-13T16:33:48.639Z',
    modified: '2024-05-27T21:37:19.361Z',
    '3.2.0-experimental': '2024-03-17T22:32:47.126Z',
    '3.2.0-experimental-2': '2024-03-17T22:32:47.129Z',
    '3.2.1-experimental': '2024-03-17T22:32:47.129Z',
    '3.2.2-experimental-2': '2024-03-17T22:32:47.129Z',
  }};
  t({date: '2024-01-01T00:00:00.000Z'});
  t({date: '2024-03-13T16:33:48.638Z'});
  t({date: '2024-03-13T16:33:48.639Z'});
  t({date: '2024-03-17T22:32:47.126Z'}, '3.2.0-experimental');
  t({date: '2024-03-17T22:32:47.129Z'}, '3.2.2-experimental-2');
  t({date: '2024-04-01700:00:00.000Z'}, '3.2.2-experimental-2');
  t = (text, replace_line, v, missing=[])=>assert_obj({text: v, missing},
    patch_replace_line(text, {replace_line}));
  t('a\nb\nc', {b: 'B'}, 'a\nB\nc');
  t('a\n  b;  \nc', {'b;': 'B;'}, 'a\nB;\nc');
  t('a\nb\nc', {' b ': 'B'}, 'a\nB\nc');
  t('a\nbb\nc', {b: 'B'}, 'a\nbb\nc', ['b']);
  t('a\nb c\nc', {b: 'B'}, 'a\nb c\nc', ['b']);
  t('a\nb\nc', {b: ''}, 'a\n\nc');
  t('a\nb\nc', {b: 'B1\nB2'}, 'a\nB1\nB2\nc');
  t('a\n  b\n  c\nd', {'b\nc': 'X'}, 'a\nX\nd');
  t('a\nb\nd\nc', {'b\nc': 'X'}, 'a\nb\nd\nc', ['b\nc']);
  t('b\na\nb', {b: 'B'}, 'B\na\nb');
  t('a\nb\nc', {a: 'A', c: 'C', x: 'X'}, 'A\nb\nC', ['x']);
  t('a\r\nb\r\nc', {b: 'B'}, 'a\r\nB\nc');
  t = (json, patch, v)=>assert_obj(v, patch_json(json, {json: patch}));
  t({a: 1}, {b: 2}, {a: 1, b: 2});
  t({a: 1}, {a: 2}, {a: 2});
  t({a: 1}, {a: '2'}, {a: '2'});
  t({a: 1}, {a: null}, {});
  t({a: 1}, {a: undefined}, {});
  t({a: 1}, {a: false}, {a: false});
  t({a: 1}, {a: {b: 1}}, {a: {b: 1}});
  t({a: 1}, {a: [1]}, {a: [1]});
  t({a: {b: 1, c: 3}}, {a: {b: 2}}, {a: {b: 2, c: 3}});
  t({a: {b: 1, c: 3}}, {a: 'a'}, {a: 'a'});
  t({a: [1, 2]}, {a: ['1']}, {a: ['1']});
  t({a: 1, b: 2}, {b: null}, {a: 1});
  test_lpm_import_lookup();
  in_test = 0;
}
test_lpm();

