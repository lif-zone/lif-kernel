import assert from 'node:assert/strict';
import dns2 from 'dns2';
import {ssl_conf_resolve} from '../web/ssl_s.js';
import {hosts_domains} from '../web/hosts.js';
import {E, dns_server_handler, set_domains, set_txt, rm_txt, start, stop}
  from '../web/dns_s.js';

const {Packet} = dns2;
const root = 'pub.site', sub = 'app.pub.site', mail = 'mx.example.org';
function setup(dns, mx){
  let conf = ssl_conf_resolve({domain: root, dns, mx}, ['60.1.2.3']);
  set_domains(hosts_domains(conf));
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
    .map(r=>r.exchange || r.data.join('')), expected);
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
