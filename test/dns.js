import assert from 'node:assert/strict';
import dns2 from 'dns2';
import {ssl_domains_resolve} from '../web/ssl_s.js';
import {E, dns_server_handler, set_domains, set_txt, rm_txt, start, stop}
  from '../web/dns_s.js';

const {Packet} = dns2;
const root = 'pub.site', sub = 'app.pub.site', mail = 'mx.example.org';
const ip = '60.1.2.3', ip2 = '60.1.2.4';
function setup(dns, mx){
  set_domains(ssl_domains_resolve({domain: root, dns, mx}, [ip]).domains);
}
function query(name, type){
  let req = new Packet(), answers;
  req.questions.push({name, type: Packet.TYPE[type], class: Packet.CLASS.IN});
  dns_server_handler(req, res=>answers = Packet.parse(res.toBuffer()).answers);
  return answers;
}

describe('Gateway DNS', ()=>{
  let saved = E.domains;
  before(()=>start({ips: []}));
  after(()=>{
    stop();
    set_domains(saved);
  });
  let t = (name, type, expected)=>assert.deepEqual(query(name, type)
    .map(r=>r.address || r.exchange || r.data.join('')), expected);
  it('serves independent groups on shared addresses', ()=>{
    let {domains, bind_ips} = ssl_domains_resolve({domains: [
      {domain: [root, 'bright.life'], ip, dns: {root: {mx: mail}}},
      {domain: 'lif.net', ip: [ip, ip2], dns: {all: {txt: 'other'}}},
    ]}, [ip, ip2]);
    assert.deepEqual(bind_ips, [ip, ip2]);
    set_domains(domains);
    t(root, 'MX', [mail]);
    t('bright.life', 'MX', [mail]);
    t('lif.net', 'MX', []);
    t('app.lif.net', 'TXT', ['other']);
    t(sub, 'TXT', []);
    t(root, 'A', [ip]);
    t('lif.net', 'A', [ip, ip2]);
  });
  it('keeps host overrides within each domain group', ()=>{
    let hosts = {'': {redirect: 'docs'}, docs: 'npm:demo'};
    let shared = {start: 'npm:shared'};
    let conf = ssl_domains_resolve({hosts: shared, domains: [
      {domain: [root, 'bright.life'], hosts}, {domain: 'lif.net'},
    ]}, [ip]);
    let t = (domain, expected)=>assert.equal(conf.hosts[domain], expected);
    t('', shared);
    t(root, hosts);
    t('bright.life', hosts);
    t('lif.net', undefined);
  });
  it('binds shared NAT addresses once and advertises each public IP', ()=>{
    let local = ['10.0.0.1'];
    let {domains, bind_ips} = ssl_domains_resolve({domains: [
      {domain: root, ip, ip_nat: true}, {domain: 'lif.net', ip: ip2, ip_nat: true},
    ]}, local);
    assert.deepEqual(bind_ips, local);
    set_domains(domains);
    t(sub, 'A', [ip]);
    t('lif.net', 'A', [ip2]);
  });
  it('rejects invalid groups and duplicate domains', ()=>{
    let t = (conf, err)=>assert.throws(()=>ssl_domains_resolve(conf, [ip]), err);
    t({domains: []}, /non-empty array/);
    t({domains: {}}, /non-empty array/);
    t({domain: root, domains: [{domain: 'lif.net'}]}, /invalid key conf.domain/);
    t({domains: [null]}, /must be an object/);
    t({domains: [{domain: root, bad: true}]}, /invalid key/);
    t({domains: [{domain: root}, {domain: 'lif.net,PUB.SITE'}]},
      /duplicate domain pub.site/);
  });
  it('keeps the defaults and the original mx option', ()=>{
    setup();
    t(root, 'MX', []);
    t(sub, 'MX', [sub]);
    setup({all: {mx: 'other.example.org'}}, mail);
    t(root, 'MX', [mail]);
    t(sub, 'MX', ['other.example.org']);
  });
  it('keeps root and sub records separate', ()=>{
    setup({root: {mx: [mail, 'MX2.example.org'], txt: 'Key=A,b'}});
    t(root, 'MX', [mail, 'mx2.example.org']);
    t(root, 'TXT', ['Key=A,b']);
    t(sub, 'MX', [sub]);
    t(sub, 'TXT', []);
    setup({sub: {mx: mail, txt: ['one', 'two']}});
    t(root, 'MX', []);
    t(root, 'TXT', []);
    t(sub, 'TXT', ['one', 'two']);
    t('ip--127-0-0-1.pub.site', 'MX', [mail]);
  });
  it('overrides all per record type', ()=>{
    setup({all: {mx: mail, txt: 'shared'}});
    t(root, 'MX', [mail]);
    t(sub, 'MX', [mail]);
    t(root, 'TXT', ['shared']);
    t(sub, 'TXT', ['shared']);
    setup({all: {mx: mail, txt: 'shared'}, root: {txt: 'only'}, sub: {mx: []}});
    t(root, 'MX', [mail]);
    t(root, 'TXT', ['only']);
    t(sub, 'MX', []);
    t(sub, 'TXT', ['shared']);
  });
  it('keeps temporary certificate records alongside configured TXT', ()=>{
    setup({all: {txt: 'shared'}});
    set_txt(sub, 'challenge');
    t(sub, 'TXT', ['shared', 'challenge']);
    rm_txt(sub, 'challenge');
    t(sub, 'TXT', ['shared']);
  });
  it('rejects invalid records at startup', ()=>{
    let t = (dns, err)=>assert.throws(()=>setup(dns), err);
    t({roots: {}}, /dns.roots/);
    t({root: {mx: 'bad'}}, /dns.root.mx/);
    t({sub: {mx: null}}, /dns.sub.mx/);
    t({sub: {txt: 'ü'.repeat(128)}}, /dns.sub.txt/);
    t({all: {txt: [1]}}, /dns.all.txt/);
  });
});
