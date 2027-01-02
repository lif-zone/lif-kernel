// LICENSE_CODE ZON JPL JEM GPL
import fs from 'fs';
import os from 'os';
import tls from 'tls';
import net from 'net';
import '../compat/browser_env.js';
import {esleep, O} from '../util.js';
import x509 from '@peculiar/x509';
import {E as dns_s, domain_lookup, start as dns_s_start, set_domains,
  set_txt, rm_txt, domain_parent} from './dns_s.js';
import {E as acme, request_cert, init as acme_init} from './ssl_acme.js';
import {hosts_domains} from './hosts.js';
import {dns_setup_check} from './dns_check.js';
import {is_ip_no_route} from '../net/ip_util.js';
let D = +process.env.D || 0;

// DNS Setup
// #web: godaddy setup:
// https://dcc.godaddy.com/control/portfolio/arik.center/settings?tab=dns
// on https://dcc.godaddy.com/control/portfolio/arik.center/settings?tab=dns&subtab=hostnames
// verify two entries (ns1, ns2) that set to 50.7.176.34
// on https://dcc.godaddy.com/control/portfolio/arik.center/settings?tab=dns&subtab=nameservers
// verify two entries ns1.arik.center and ns2.arik.center
//
// DNS Testing
// #web: https://dns.google/query?name=arik.center
// $ dig @50.7.176.34 ns1.arik.center # verify dns is running properly on 50.7.176.34
// $ dig @8.8.8.8 ns1.arik.center # verify dns is correct on google dns
// $ dig ns1.arik.center # verify dns is correct on local dns

const MS = {
  SEC: 1000,
  MIN: 60*1000,
  WEEK: 7*24*3600*1000,
  MONTH: 30*24*3600*1000,
};
const ssl_dir = process.env.HOME+'/lif.ssl';
// the certificates are checked every acme_check_ms. After a certificate
// that failed to be issued the next try is in acme_retry_ms.
const acme_check_ms = MS.WEEK;
const acme_retry_ms = 10*MS.MIN;
let acme_cert_key, acme_account_key;

// XXX: copy from date.js
function pad(num, size){ return (''+num).padStart(size, '0'); }
function to_sql_ms(d){
  d = d||new Date();
  if (isNaN(d))
    return '0000-00-00 00:00:00.000';
  return pad(d.getUTCFullYear(), 4)+'-'+pad(d.getUTCMonth()+1, 2)
    +'-'+pad(d.getUTCDate(), 2)
    +' '+pad(d.getUTCHours(), 2)+':'+pad(d.getUTCMinutes(), 2)
    +':'+pad(d.getUTCSeconds(), 2)
    +'.'+pad(d.getUTCMilliseconds(), 3);
}
function to_sql(d){ return to_sql_ms(d).replace(/( 00:00:00)?....$/, ''); }

// make the log cleaner by ignoring requests by scanners
let ignore_domains = ['doh.pub'];
export function sni_cb(server_name, cb){
  if (ignore_domains.includes(server_name))
    return cb('domain ignored '+server_name, null);
  let domain = domain_lookup(server_name);
  if (!domain){
    let err = 'domain not handled '+server_name;
    D>=1 && console.error('sni: %s', err);
    return cb(err, null);
  }
  console.log('sni_cb %s parent %s', server_name, domain.parent);
  let ctx = ssl_cert[domain.parent]?.ctx;
  if (!ctx){
    let err = 'failed to get ssl ctx for '+server_name;
    console.error('server: %s', err);
    return cb(err, null);
  }
  cb(null, ctx);
}

function get_acme_cert_files(domain){
  return {cert: ssl_dir+'/acme_star_'+domain+'.crt',
    key: ssl_dir+'/acme_star_'+domain+'.key'};
}

async function load_cert(domain, opt){
  let file_cert = opt.cert, file_key = opt.key, cert, key;
  try {
  cert = fs.readFileSync(file_cert);
  } catch(err){
    return void console.log(`cert not found ${file_cert}`);
  }
  key = key_read(file_key);
  await set_cert(domain, file_cert, file_key, cert, key);
  return true;
}

const ssl_cert = {};

function cert_valid_for(valid_from, valid_to){
  let ts = new Date();
  if (!valid_from || !valid_to)
    return 0;
  if (valid_from > ts)
    return 0;
  if (valid_to < ts)
    return 0;
  return valid_to - ts;
}

// A private key file is readable and writable by its owner only
const key_mode = 0o600;
function key_write(file, data){
  fs.writeFileSync(file, data, {mode: key_mode});
  // the mode of writeFileSync() is used only when it creates the file
  fs.chmodSync(file, key_mode);
}
// reads a key file, and closes its permissions when they were left open
function key_read(file){
  let data = fs.readFileSync(file);
  let st = fs.statSync(file);
  if ((st.mode&0o777)!=key_mode)
    fs.chmodSync(file, key_mode);
  return data;
}

async function get_key(opt){
  let file = ssl_dir+'/'+opt.file, pem;
  fs.mkdirSync(ssl_dir, {recursive: true});
  try {
    pem = key_read(file);
  } catch(err){ console.log('ssl: acme key not found at %s ', file); }
  if (pem)
    return new Buffer(pem);
  let key = await opt.func();
  console.log('ssl: save acme key at %s', file);
  key_write(file, key.toString());
  return key;
}
const get_acme_account_key = ()=>get_key({file: 'acme_account_key.pem',
  func: acme.create_account_key});
const get_acme_cert_key = ()=>get_key({file: 'acme_cert_key.pem',
  func: acme.create_cert_key});

const set_cert = async(domain, file_cert, file_key, cert, key)=>{
  let cert_o = new x509.X509Certificate(cert);
  if (cert_o.subject.toLowerCase().search(domain)==-1) // XXX need api
    throw Error('domain not found in cert '+domain);
  let ts = new Date(), ctx;
  let valid_from = new Date(cert_o.notBefore);
  let valid_to = new Date(cert_o.notAfter);
  let valid_for = cert_valid_for(valid_from, valid_to);
  if (!valid_for){
    console.error('ssl: %s cert expired valid from %s to %s now %s', domain,
      to_sql(valid_from), to_sql(valid_to), to_sql(ts));
  } else if (valid_for < MS.WEEK){
    console.error('ssl: %s cert expire soon valid from %s to %s', domain,
      to_sql(valid_from), to_sql(valid_to));
  }
  // XXX TODO: check *.domain
  ctx = tls.createSecureContext({key, cert});
  ssl_cert[domain] = {ts, file_cert, file_key, cert, key, valid_from, valid_to,
    ctx};
  console.log('ssl: set cert %s valid from %s to %s', domain,
    to_sql(valid_from), to_sql(valid_to));
};

// returns true when a certificate failed to be issued
const _acme_check_if_need_ssl = async()=>{
  let failed = false;
  try {
    console.log('ssl: acme_check_if_need_ssl');
    let queue = [];
    for (let name in dns_s.domains||{}){
      if (dns_s.domains[name].ssl)
        queue.push(name);
    }
    for (let name of queue){
      let cert;
      console.log('ssl: load_cert domain %s', name);
      try { await load_cert(name, get_acme_cert_files(name)); }
      catch(err){ console.log('ssl: failed load acme cert %s', err); }
      let info = ssl_cert[name];
      if (info){
        let valid_for = cert_valid_for(info.valid_from,
          info.valid_to);
        if (valid_for > MS.MONTH)
          continue;
        console.log('ssl: cert %s will expire soon, renew', name);
      }
      // a certificate is asked for only once the DNS leads to this server
      let dns_err = await dns_setup_check(name, dns_s.domains[name].ip);
      if (dns_err){
        // no valid certificate: the domain cannot be served. exit, so that
        // the message is seen
        if (!info || !cert_valid_for(info.valid_from, info.valid_to)){
          console.error('lif-kernel: '+dns_err);
          process.exit(1);
        }
        // a valid certificate that is to be renewed: keep serving
        console.error('ssl: '+dns_err);
        failed = true;
        continue;
      }
      try {
        console.log('ssl: request_cert %s', name);
        cert = await request_cert({domain: name,
          account_key: acme_account_key, cert_key: acme_cert_key});
      } catch(err){
        console.error('ssl: failed issue acme cert %s %s', name, err);
        failed = true;
        continue;
      }
      let o = get_acme_cert_files(name);
      try {
        fs.writeFileSync(o.cert, cert.toString());
      } catch(err){
        console.error('ssl: failed save cert %s %s', o.cert, err);
      }
      try {
        key_write(o.key, acme_cert_key.toString());
      } catch(err){
        console.error('ssl: failed save key %s %s', o.key, err);
      }
      await set_cert(name, o.cert, o.key, cert, acme_cert_key);
    }
  } catch(err){ console.error('acme: check_if_need_ssl failed %O',
    err.stack);
    failed = true;
  }
  return failed;
};

const acme_check_if_need_ssl = async()=>{
  while (1){
    let failed = await _acme_check_if_need_ssl();
    if (failed)
      console.log('ssl: retry in %s minutes', acme_retry_ms/MS.MIN);
    await esleep(failed ? acme_retry_ms : acme_check_ms);
  }
};

// the IPv4 addresses of the interfaces, without loopback
function get_local_ips(){
  let interfaces = os.networkInterfaces();
  let ret = [];
  for (let infos of Object.values(interfaces)){
    for (const info of infos){
      if (!info.internal && info.family=='IPv4')
        ret.push(info.address);
    }
  }
  return ret;
}

// 'a,b' or ['a', 'b'] -> ['a', 'b']
function conf_list(v, name){
  if (v==null)
    return [];
  if (typeof v=='string')
    v = v.split(',');
  if (!Array.isArray(v) || v.some(e=>typeof e!='string'))
    throw Error(name+' must be a string or a list of strings');
  return [...new Set(v.map(e=>e.trim().toLowerCase()).filter(e=>e))];
}

const domain_valid = d=>d.length<=253 &&
  /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(d);

function conf_check(v, name, keys){
  if (!v || typeof v!='object' || Array.isArray(v))
    throw Error(name+' must be an object');
  for (let k in v){
    if (!keys.includes(k))
      throw Error('invalid key '+name+'.'+k);
  }
}

function conf_dns({dns={}, mx}){
  conf_check(dns, 'dns', ['all', 'root', 'sub']);
  let records = {};
  for (let scope in dns){
    let v = dns[scope], name = 'dns.'+scope;
    conf_check(v, name, ['mx', 'txt']);
    let r = records[scope] = {};
    if (v.mx!==undefined)
      r.mx = conf_mx(v.mx, name+'.mx');
    if (v.txt!==undefined){
      r.txt = Array.isArray(v.txt) ? v.txt : [v.txt];
      if (r.txt.some(s=>typeof s!='string' || Buffer.byteLength(s)>255))
        throw Error(name+'.txt needs strings of at most 255 bytes each');
    }
  }
  let {all, root, sub} = records;
  let ret = {mx: [], ...all, ...root, sub: {...all, ...sub}};
  if (mx!=null)
    ret.mx = conf_mx(mx, 'mx');
  return ret;
}

function conf_mx(v, name){
  if (v==null)
    throw Error(name+' must be a string or a list of strings');
  let mx = conf_list(v, name);
  for (let m of mx){
    if (!domain_valid(m))
      throw Error('invalid '+name+' '+m);
  }
  return mx;
}

// The IPs and domains the gateway serves: exactly what the command line
// gave (--ip --ip-nat --domain --mx --conf), no guessing.
// conf: {ip, ip_nat, domain, mx, dns}. ip, domain and mx: 'a,b' or a list.
// ip: each one must be an address of this machine. Without ip: all the
// public addresses of this machine.
// ip_nat: the ips are public addresses that a NAT maps to this machine
// (EC2, Google Cloud, Azure...): they are not on its interfaces. The ports
// are bound on all the addresses of the machine.
// mx: overrides dns.root.mx. dns.all gives defaults for root and sub.
// local_ips: for tests
// ips: answered in DNS. bind_ips: the addresses to bind.
// Throws when it cannot be served as asked.
export function ssl_conf_resolve(conf, local_ips){
  let domains = conf_list(conf.domain, 'domain');
  let ips = conf_list(conf.ip, 'ip');
  let dns = conf_dns(conf);
  local_ips ||= get_local_ips();
  let public_ips = local_ips.filter(ip=>!is_ip_no_route(ip));
  let found = 'the addresses of this machine: '+
    (local_ips.join(', ')||'none');
  // a private address and no public one: probably a public ip mapped by NAT
  let nat_hint = local_ips.length && !public_ips.length ?
    ' If it is EC2, Google Cloud, Azure or similar, where the public ip'+
    ' is mapped to this server by NAT, add --ip-nat' : '';
  if (!domains.length)
    throw Error('missing --domain DOMAIN');
  for (let d of domains){
    if (!domain_valid(d))
      throw Error('invalid domain '+d);
    // the browser side takes the last two parts of a host name as the
    // domain, see util.js lif_root_get()
    if (d.split('.').length!=2){
      throw Error('domain '+d+' is not supported: only a two part domain'+
        ' (as example.com) supported. '+
        'example.co.uk and example.company.com are not supported yet');
    }
  }
  for (let ip of ips){
    if (!net.isIPv4(ip))
      throw Error('invalid ip '+ip);
  }
  if (conf.ip_nat){
    if (!ips.length)
      throw Error('--ip-nat needs --ip IP: the public ip of this server');
    for (let ip of ips){
      if (is_ip_no_route(ip)){
        throw Error('ip '+ip+' is a private address: --ip-nat needs the '+
          'public ip of this server');
      }
    }
    if (!local_ips.length)
      throw Error('no address to bind found on this machine');
    return {ips, bind_ips: local_ips, domains, ...dns};
  }
  for (let ip of ips){
    if (local_ips.includes(ip))
      continue;
    if (nat_hint){
      throw Error('there is no public ip on this server. '+found+'.'+
        nat_hint);
    }
    throw Error('ip '+ip+' is not an address of this machine. '+found);
  }
  if (!ips.length){
    ips = public_ips;
    if (!ips.length){
      throw Error('there is no public ip on this server. '+found+'.'+
        (nat_hint && nat_hint+' and --ip IP (the public ip)'));
    }
  }
  return {ips, bind_ips: ips, domains, ...dns};
}

// Each group advertises its own IPs. Bind each local address once.
export function ssl_domains_resolve(conf, local_ips){
  let groups = [conf], domains = O(), hosts = O(), bind_ips = new Set();
  if ('domains' in conf){
    conf_check(conf, 'conf', ['domains', 'hosts']);
    if (conf.hosts!==undefined)
      hosts[''] = conf.hosts;
    groups = conf.domains;
    if (!Array.isArray(groups) || !groups.length)
      throw Error('domains must be a non-empty array');
  }
  for (let [i, group] of groups.entries()){
    let name = conf.domains ? 'domains['+i+']' : 'conf';
    conf_check(group, name, ['ip', 'domain', 'ip_nat', 'mx', 'dns', 'hosts']);
    local_ips ||= get_local_ips();
    let resolved = ssl_conf_resolve(group, local_ips);
    hosts_domains(resolved, domains);
    if (group.hosts!==undefined){
      for (let d of resolved.domains)
        hosts[d] = group.hosts;
    }
    for (let ip of resolved.bind_ips)
      bind_ips.add(ip);
  }
  return {domains, hosts, bind_ips: [...bind_ips]};
}

// Throws when the dns port cannot be bound.
// Returns {sport, certs_start}. certs_start(): starts getting the
// certificates: called once all the ports are bound.
export async function do_ssl(opt, resolved=ssl_domains_resolve(opt||{})){
  let {domains, bind_ips} = resolved;
  let dns_s_opt = {ips: []};
  let sport = opt?.sport||443;
  for (let ip of bind_ips)
    dns_s_opt.ips.push({address: ip, port: 53});
  await dns_s_start(dns_s_opt);
  console.log('service DNS port 53');
  acme_init({set_txt, rm_txt});
  acme_account_key = await get_acme_account_key();
  acme_cert_key = await get_acme_cert_key();
  set_domains(domains);
  console.log('dns+ssl bound on '+bind_ips.join(', ')+' %O', domains);
  console.log('SSL: auto '+ssl_dir);
  // background: dont wait
  return {sport, certs_start: ()=>{ acme_check_if_need_ssl(); }};
}
