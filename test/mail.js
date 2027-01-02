import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {Readable} from 'node:stream';
import {Lifnet} from '../net/lifnet.js';
import {page_key, login_text, mail_client, mail_wallet}
  from 'lif-kernel/mail';
import {mail_db, mail_handler, domain_policy} from '../net/mail_s.js';
import {mailbox, smtp_options} from '../net/mail_in_s.js';
import {sender, outgoing, mail_transport} from '../net/mail_out_s.js';

const domain = 'office.pub.site', from = 'admin@'+domain;
const to = ['buyer@example.org'];
const raw = 'From: '+from+'\r\nTo: '+to+'\r\nSubject: test\r\n\r\nHello!\r\n';

function smtp_data(smtp, recipients, data=raw){
  let rcptTo = recipients.map(address=>({address}));
  return new Promise((resolve, reject)=>smtp.onData(
    Readable.from([Buffer.from(data)]), {envelope: {rcptTo, mailFrom: {address: from}}},
    err=>err ? reject(err) : resolve()));
}

describe('LIF mail', ()=>{
  let db, box;
  beforeEach(()=>{
    db = mail_db(':memory:');
    box = mailbox(db);
  });
  afterEach(()=>db.close());

  it('routes sign-in to the wallet of the email gateway', ()=>{
    let t = (domain, wallet)=>assert.equal(mail_wallet(domain), wallet);
    t('my-domain.lif.net', 'https://wallet.lif.net');
    t('me.pub.site', 'https://wallet.pub.site');
    t('office.bright.life', 'https://wallet.bright.life');
    t('lif.net', 'https://wallet.lif.net');
    t('my-domain.lif.net.example.org');
  });

  it('maps allowed domains to LIF names', ()=>{
    let t = (d, expected)=>assert.equal(owner(d), expected);
    let {owner} = domain_policy({domains: ['pub.site', 'lif.net'],
      roots: {'pub.site': 'gateway'}});
    t('pub.site', 'gateway');
    t(domain, 'office');
    t('other.pub.site', 'other');
    t('x.office.pub.site');
    t('office--x.pub.site');
    t('office.pub.site.example');
    t('office.lif.net', 'office');
    t('office.bright.life');
    assert.throws(()=>domain_policy({domains: []}));
    ({owner} = domain_policy({domains: ['*'], roots: {'pub.site': 'gateway',
      'custom.example.org': 'office'}}));
    t(domain, 'office');
    t('office.lif.net', 'office');
    t('pub.site', 'gateway');
    t('custom.example.org', 'office');
    t('office.example.org');
    t('example.org');
    t('office--x.pub.site');
    ({owner} = domain_policy({domains: ['private.test']}));
    t('office.private.test', 'office');
    t(domain);
    let {accepts} = domain_policy({domains: ['pub.site']});
    t = (d, expected)=>assert.equal(accepts(d), expected);
    t('pub.site', true);
    t(domain, true);
    t('x.office.pub.site', false);
    t('office.lif.net', false);
    t('notpub.site', false);
  });

  it('accepts supported SMTP recipients and stores one copy per domain', async()=>{
    let smtp = smtp_options({domains: [domain]}, box.receive);
    let t = (address, code)=>smtp.onRcptTo({address}, {}, err=>
      assert.equal(err?.responseCode, code));
    t(from);
    t('sales+tag@OFFICE.pub.site');
    t('admin@other.pub.site', 550);
    t('admin@pub.site', 550);
    for (let domains of ['*', ['*']]){
      let any = smtp_options({domains}, box.receive);
      let t = (address, code)=>any.onRcptTo({address}, {}, err=>
        assert.equal(err?.responseCode, code));
      t('buyer@example.org');
      t('a@deep.sub.example.org');
      t('admin@pub.site');
      t('invalid', 550);
    }
    let rcptTo = [from, 'sales@'+domain];
    await smtp_data(smtp, rcptTo);
    let {items} = box.handle(domain, 'list');
    assert.equal(items.length, 1);
    let {id, size, read} = items[0];
    assert(id);
    assert.equal(read, 0);
    assert.equal(size, Buffer.byteLength(raw));
    t = (d, op)=>box.handle(d, op, {id});
    assert.throws(()=>t(domain, 'delete'));
    assert.throws(()=>t('other.pub.site', 'read'));
    let msg = t(domain, 'read');
    assert.deepEqual(msg.recipients, rcptTo);
    assert.equal(atob(msg.raw), raw);
    assert.equal(box.handle(domain, 'list').items[0].read, 1);
    assert.throws(()=>t('other.pub.site', 'delete'));
    assert.deepEqual(t(domain, 'read'), msg);
    for (let op of ['move', 'sent', 'stat'])
      assert.throws(()=>t(domain, op));
    t(domain, 'delete');
    assert.throws(()=>t(domain, 'read'));
    assert.deepEqual(box.handle(domain, 'list').items, []);
  });

  it('routes only the root to its LIF destination and preserves aliases', async()=>{
    let dest = 'pub-site-owner.pub.site';
    let conf = {domains: ['pub.site', 'lif.net'],
      root_forward: 'pub-site-owner'};
    let smtp = smtp_options(conf, box.receive);
    await smtp_data(smtp, ['a@PUB.SITE', 'b@pub.site', 'a@'+dest, from, 'c@lif.net']);
    let t = (d, recipients)=>{
      let {items} = box.handle(d, 'list');
      assert.equal(items.length, recipients ? 1 : 0);
      if (recipients)
        assert.deepEqual(box.handle(d, 'read', items[0]).recipients, recipients);
    };
    t('pub.site');
    t(dest, ['a@'+dest, 'b@'+dest]);
    t(domain, [from]);
    t('lif.net');
    t('pub-site-owner.lif.net', ['c@pub-site-owner.lif.net']);
    t = (root, target)=>assert.throws(()=>smtp_options(
      {domains: '*', root_forward: {[root]: target}}, box.receive));
    t(domain, 'admin@example.org');
    t('pub.site', 'admin@pub.site');
    t('pub.site', 'owner.other.site');
    t('pub.site', 'pub-site-owner.pub.site');
    t('pub.site', 'invalid--args');
  });

  it('forwards once to a fixed address and waits for SMTP acceptance', async()=>{
    let dest = 'owner@example.org', messages = [], accepted = [];
    let transport = {sendMail: async msg=>{ messages.push(msg); return {accepted}; }};
    let smtp = smtp_options({domains: ['pub.site', 'lif.net'],
      root_forward: {'pub.site': dest, 'lif.net': 'lif-net-owner'}},
      box.receive, transport);
    let send = ()=>smtp_data(smtp, ['a@pub.site', 'b@pub.site', 'c@lif.net', from]);
    await assert.rejects(send(), {responseCode: 451});
    assert.equal(box.handle(domain, 'list').items.length, 0);
    accepted = [dest];
    await send();
    assert.equal(messages.length, 2);
    assert.equal(box.handle('lif-net-owner.lif.net', 'list').items.length, 1);
    assert.deepEqual(messages[1].envelope, {from, to: [dest]});
    assert(messages[1].raw.toString().endsWith(raw));
    assert.equal(box.handle('pub.site', 'list').items.length, 0);
    assert.equal(box.handle(domain, 'list').items.length, 1);
    await assert.rejects(smtp_data(smtp, ['a@pub.site'],
      'Received: loop\r\n'.repeat(100)+raw), {responseCode: 554});
    assert.equal(messages.length, 2);
    smtp = smtp_options({domains: ['pub.site', 'lif.net'], root_forward: dest},
      box.receive, transport);
    await smtp_data(smtp, ['admin@pub.site', 'admin@lif.net']);
    assert.equal(messages.length, 3);
    assert.deepEqual(messages[2].envelope.to, [dest]);
  });

  it('keeps delivery order and stable IDs across pages and removals', ()=>{
    let list = after=>box.handle(domain, 'list', {after});
    for (let i=0; i<101; i++)
      box.receive('', [from], Buffer.from('message '+i));
    let {items, cursor} = list();
    assert.equal(items.length, 100);
    assert.equal(new Set(items.map(m=>m.id)).size, 100);
    let t = (m, i)=>assert.equal(atob(box.handle(domain, 'read', m).raw),
      'message '+i);
    t(items[0], 0);
    t(items[99], 99);
    box.handle(domain, 'delete', items[0]);
    assert.equal(list().items[0].id, items[1].id);
    t(list(cursor).items[0], 100);
  });

  it('limits senders, recipients and outgoing usage', async()=>{
    let t = args=>assert.throws(()=>outgoing(domain, {from, to, raw, ...args}));
    t({from: 'admin@other.pub.site'});
    t({raw: raw.replace(from, 'a@other.pub.site')});
    t({raw: 'From: '+from+'\r\n'+raw});
    t({raw: 'Sender: me@example.org\r\n'+raw});
    t({to: ['bad\r\nBcc: a@example.org']});
    let send = sender(db, {sendMail: async()=>({accepted: to})}, 1);
    await send(domain, 'send', {from, to, raw});
    await assert.rejects(send(domain, 'send', {from, to, raw}), /limit/);
  });

  it('groups direct deliveries by domain and fails over in MX order', async()=>{
    let calls = [];
    let dns = {
      resolveMx: async name=>name=='example.org' ? [
        {priority: 30, exchange: 'third.test'},
        {priority: 20, exchange: 'second.test.'},
        {priority: 10, exchange: 'first.test'},
      ] : [{priority: 0, exchange: name}],
      resolve4: async()=>['1.2.3.4'],
    };
    let smtp = {createTransport: opt=>({sendMail: async msg=>{
      calls.push([opt, msg]);
      if (opt.tls.servername=='first.test')
        throw Object.assign(Error('offline'), {originalCode: 'ECONNREFUSED'});
      return {accepted: msg.envelope.to.slice(0, 1)};
    }})};
    let tr = await mail_transport({hostname: 'our.test'}, smtp, dns);
    let other = 'buyer@other.test', last = 'missing@example.org';
    let res = await sender(db, tr)(domain, 'send',
      {from, raw, to: ['buyer@EXAMPLE.org', other, last, ...to]});
    assert.deepEqual(res, {accepted: [...to, other], rejected: [last]});
    let order = [];
    for (let [opt, msg] of calls){
      assert.equal(opt.port, 25);
      assert.equal(opt.auth, undefined);
      assert.equal(opt.name, 'our.test');
      assert.equal(msg.raw.toString(), raw);
      let name = opt.tls.servername;
      if (name!='other.test')
        order.push(name);
      assert.deepEqual(msg.envelope, {from, to: name=='other.test' ?
        [other] : [...to, last]});
    }
    assert.equal(calls.length, 3);
    assert.deepEqual(order, ['first.test', 'second.test']);
  });

  it('uses implicit MX only for absent records and filters IPv4 via is_ip_no_route', async()=>{
    let hosts = [], lookups = [];
    let smtp = {createTransport: opt=>({sendMail: async()=>{
      hosts.push([opt.host, opt.tls.servername]);
      return {accepted: to};
    }})};
    let t = async(mx, expected, ips=['192.0.2.1'])=>{
      hosts = [];
      lookups = [];
      let dns = {
        async resolveMx(){
          if (typeof mx=='string')
            throw Object.assign(Error(mx), {code: mx});
          return mx;
        },
        resolve4: async name=>{
          lookups.push(name);
          return ['127.0.0.1', '10.0.0.1', '169.254.169.254', '192.168.0.1',
            '0.0.0.0', '172.16.0.1', ...ips];
        },
        resolve6: async name=>{ lookups.push('AAAA '+name); return []; },
      };
      let tr = await mail_transport({}, smtp, dns);
      let send = sender(db, tr)(domain, 'send', {from, to, raw});
      if (expected)
        assert.deepEqual((await send).accepted, to);
      else
        await assert.rejects(send, {code: 'delivery_failed'});
      assert.deepEqual(hosts, expected ? [[ips[0], expected]] : []);
    };
    await t('ENODATA', 'example.org');
    await t([], 'example.org');
    await t([{priority: 0, exchange: '.'}]);
    assert.deepEqual(lookups, []);
    await t([{priority: 0, exchange: ''}]);
    await t('ESERVFAIL');
    await t([{priority: 0, exchange: 'internal.test'}], undefined, []);
    assert.deepEqual(lookups, ['internal.test']);
  });

  it('uses only the configured authenticated relay when present', async()=>{
    let relay = {host: 'smtp.test', port: 587, user: 'sender',
      pass_env: 'LIF_TEST_RELAY_PASSWORD'};
    let verified = false, transport = {verify: async()=>{ verified = true; }};
    let smtp = {createTransport: opt=>{
      assert.equal(opt.host, relay.host);
      assert.equal(opt.port, relay.port);
      assert.equal(opt.requireTLS, true);
      assert.deepEqual(opt.auth, {user: relay.user, pass: 'test'});
      return transport;
    }};
    let old = process.env[relay.pass_env];
    try {
      delete process.env[relay.pass_env];
      await assert.rejects(mail_transport({relay}, smtp), /relay.user/);
      process.env[relay.pass_env] = 'test';
      assert.equal(await mail_transport({relay}, smtp), transport);
      assert(verified);
    } finally {
      if (old===undefined)
        delete process.env[relay.pass_env];
      else
        process.env[relay.pass_env] = old;
    }
  });

  it('checks wallet, page, KV ownership and replay on both topics', async function(){
    let url;
    try { url = import.meta.resolve('lif-wallet/login.js'); }
    catch(err){
      if (err.code=='ERR_MODULE_NOT_FOUND')
        this.skip(); // Optional mail service dependencies.
      throw err;
    }
    let {login_message} = await import(url);
    let {sign_message} = await import(new URL('./sign_message.js', url));
    let require = createRequire(url);
    let ecc = require('@bitcoinerlab/secp256k1');
    let bitcoin = require('bitcoinjs-lib');
    let privateKey = crypto.getRandomValues(new Uint8Array(32));
    let network = {bech32: 'lif'};
    let {address} = bitcoin.payments.p2wpkh({network,
      pubkey: ecc.pointFromScalar(privateKey)});
    let pair = await page_key();
    let conf = {domains: ['*'], roots: {'example.org': 'office'}};
    let sign = fields=>{
      let message = login_message({origin: 'https://mail.pub.site', address,
        name: 'office', key: pair.pub, text: login_text(domain),
        issued: new Date().toISOString(),
        expires: new Date(Date.now()+60000).toISOString(), ...fields});
      return {message, address, signature: sign_message(message, {privateKey}, network)};
    };
    let session = {...pair, address: from, login: sign()};
    let net = new Lifnet(), sent = [], last, owner = address;
    net.inited = true;
    net._.status = 'online'; // Lifnet loopback only.
    let deliver = sender(db, {sendMail: async msg=>{
      sent.push(msg);
      return {accepted: to};
    }});
    let incoming = await mail_handler('mail/in', conf, db, box.handle);
    let send = await mail_handler('mail/out', conf, db, deliver);
    net.listen('mail/in', args=>incoming(args));
    net.listen('mail/out', args=>send(last = args));
    let orig = globalThis.fetch, kv_key = 'dns/office';
    globalThis.fetch = async url=>{
      assert.equal(url.searchParams.get('key'), kv_key);
      return Response.json({addr: owner});
    };
    try {
      let client = mail_client(session, net);
      box.receive('', ['sales@'+domain, from], Buffer.from(raw));
      let {items} = await client.list();
      assert.equal(items.length, 1);
      let {id} = items[0];
      assert.equal(Buffer.from((await client.read(id)).raw).toString(), raw);
      assert.equal((await client.list()).items[0].read, 1);
      await client.send(raw, to);
      assert.deepEqual(sent[0].envelope, {from, to});
      assert.equal(sent[0].raw.toString(), raw);
      let {body} = last.msg.params;
      assert.equal(JSON.parse(body).args.raw, raw);
      assert.match((await send(last)).result.error, /denied/);
      let altered = JSON.parse(body);
      altered.nonce = crypto.randomUUID();
      altered.args.to = ['changed@example.org'];
      let params = {...last.msg.params, body: JSON.stringify(altered)};
      assert.match((await send({msg: {params}})).result.error, /denied/);
      let t = overrides=>assert.rejects(mail_client({...session, ...overrides},
        net).list(), /denied/);
      await t({address: 'admin@other.pub.site'});
      let other = d=>mail_client({...session, address: 'admin@'+d,
        login: sign({text: login_text(d)})}, net);
      await assert.rejects(other('office.example.org').list(), /denied/);
      await assert.rejects(other('office.example.org').send(
        raw.replace(domain, 'office.example.org'), to), /denied/);
      await assert.rejects(client.send(raw.replace(domain, 'other.pub.site'),
        to), /From must match/);
      let restricted = {...conf, domains: ['other.pub.site']};
      let wildcard = send;
      send = await mail_handler('mail/out', restricted, db, deliver);
      await assert.rejects(client.send(raw, to), /denied/);
      send = wildcard;
      for (let d of ['office.lif.net', 'example.org']){
        let c = other(d);
        assert.deepEqual((await c.list()).items, []);
        await c.send(raw.replace(domain, d), to);
        assert.equal(sent.at(-1).envelope.from, 'admin@'+d);
      }
      await t({priv: (await page_key()).priv});
      await t({login: {...session.login, signature: 'forged'}});
      await t({login: sign({expires: new Date(0).toISOString()})});
      await t({login: sign({origin: 'https://other.pub.site'})});
      owner = 'new owner';
      await assert.rejects(client.list(), /denied/);
      await assert.rejects(client.read(id), /denied/);
      await assert.rejects(client.delete(id), /denied/);
      owner = address;
      await client.delete(id);
      assert.deepEqual((await client.list()).items, []);
      owner = 'new owner';
      await assert.rejects(client.send(raw, to), /denied/);
      assert.equal(sent.length, 3);

      let name = 'pub-site-owner', dest = name+'.pub.site';
      let cfg = {domains: ['pub.site'], root_forward: 'pub-site-owner'};
      incoming = await mail_handler('mail/in', cfg, db, box.handle);
      await smtp_data(smtp_options(cfg, box.receive), ['admin@pub.site']);
      assert.equal(domain_policy(cfg).owner(dest), name);
      assert.equal(domain_policy(cfg).accepts(dest), true);
      assert.equal(domain_policy(cfg).owner('pub.site'), undefined);
      kv_key = 'dns/'+name;
      let login = d=>mail_client({...session, address: 'admin@'+d,
        login: sign({name, text: login_text(d)})}, net);
      let dest_client = login(dest);
      await assert.rejects(dest_client.list(), /denied/);
      owner = address;
      await assert.rejects(login('pub.site').list(), /denied/);
      await assert.rejects(other(dest).list(), /denied/);
      let forwarded = (await dest_client.list()).items[0];
      let msg = await dest_client.read(forwarded.id);
      assert.deepEqual(msg.recipients, ['admin@'+dest]);
      owner = 'new owner';
      await assert.rejects(dest_client.read(forwarded.id), /denied/);
      await assert.rejects(dest_client.delete(forwarded.id), /denied/);
      owner = address;
      await dest_client.delete(forwarded.id);
    } finally {
      globalThis.fetch = orig;
    }
  });
});
