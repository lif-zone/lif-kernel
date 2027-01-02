#!/usr/bin/env node
import {Resolver} from 'node:dns/promises';
import {BlockList, isIP} from 'node:net';
import {node_is_main} from '../util/node_util.js';
import {mail_address} from './mail.js';
import {mail_main, mail_listen, mail_db, max_bytes, reject} from './mail_s.js';

// The client supplies the MIME message. Only the server picks the transport.
// Accept the composer's single bare From, with no alternate sender headers.
export function outgoing(domain, {from, to, raw}){
  if (mail_address(from).domain!=domain)
    reject('Sender is outside your domain');
  if (!Array.isArray(to) || !to.length || to.length>50)
    reject('Expected 1 to 50 recipients');
  // Nodemailer reports accepted recipients with a lowercase domain.
  to = to.map(addr=>{
    let {user, domain} = mail_address(addr);
    return user+'@'+domain;
  });
  if (typeof raw!='string' || Buffer.byteLength(raw)>max_bytes ||
    /\0|\r(?!\n)|(?<!\r)\n/.test(raw))
  {
    reject('Invalid message or message too large');
  }
  let end = raw.indexOf('\r\n\r\n');
  if (end<=0 || end>65536)
    reject('Missing or oversized header');
  let found = false;
  for (let line of raw.slice(0, end).replace(/\r\n[ \t]+/g, ' ').split('\r\n')){
    let m = /^([!-9;-~]+):(.*)$/.exec(line);
    if (!m || /^(sender|return-path|resent-.*|bcc)$/i.test(m[1]))
      reject('Invalid header');
    if (m[1].toLowerCase()=='from'){
      if (found || m[2].trim()!==from)
        reject('From must match the authenticated sender');
      found = true;
    }
  }
  if (!found)
    reject('Missing From header');
  return {envelope: {from, to: [...new Set(to)]}, raw: Buffer.from(raw)};
}

export function sender(db, transport, limit=200){
  db.exec(`CREATE TABLE IF NOT EXISTS sent(domain TEXT, ts INTEGER, recipients INTEGER)`);
  let count = db.prepare('SELECT sum(recipients) AS n FROM sent WHERE domain=?');
  let add = db.prepare('INSERT INTO sent VALUES(?,?,?)');
  let prune = db.prepare('DELETE FROM sent WHERE ts<?');
  return async(domain, op, args)=>{
    if (op!='send')
      reject('Unknown mail operation');
    let message = outgoing(domain, args), n = message.envelope.to.length;
    prune.run(Date.now()-3600000);
    if (count.get(domain).n+n>limit)
      reject('Hourly recipient limit reached');
    add.run(domain, Date.now(), n);
    let {accepted, rejected} = await transport.sendMail(message);
    if (!accepted?.length)
      reject('No recipient server accepted the message', 'delivery_failed');
    return {accepted, rejected};
  };
}

// MX records are controlled by the recipient. Connect to the checked IP
// without a second DNS lookup, keeping the MX name for STARTTLS.
const blocked = new BlockList();
for (let cidr of ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8',
  '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24',
  '192.88.99.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24',
  '203.0.113.0/24', '224.0.0.0/3', '2001::/23', '2001:db8::/32',
  '2002::/16', '3fff::/20'])
{
  let [ip, bits] = cidr.split('/');
  blocked.addSubnet(ip, +bits, 'ipv'+isIP(ip));
}

function public_ip(ip){
  let v = isIP(ip);
  return (v==4 || v==6 && /^[23][a-f0-9]{3}:/i.test(ip)) &&
    !blocked.check(ip, 'ipv'+v);
}

async function* targets(dns, domain, signal){
  let mx;
  try { mx = await dns.resolveMx(domain); }
  catch(err){
    if (err.code!='ENODATA')
      throw err;
    mx = [];
  }
  // Only absent MX records imply the domain itself. Null MX refuses mail.
  if (!mx.length)
    mx.push({exchange: domain, priority: 0});
  mx = mx.map(m=>({...m, tie: Math.random()}));
  mx.sort((a, b)=>a.priority-b.priority || a.tie-b.tie);
  for (let {exchange} of mx){
    signal.throwIfAborted();
    let servername = exchange.replace(/\.$/, '');
    if (!servername)
      continue;
    let ips = await Promise.all([dns.resolve4(servername).catch(()=>[]),
      dns.resolve6(servername).catch(()=>[])]);
    for (let host of ips.flat().filter(public_ip))
      yield {host, servername};
  }
}

const smtp_opt = {disableFileAccess: true, disableUrlAccess: true,
  connectionTimeout: 15000, socketTimeout: 45000};

export async function mail_transport(conf, nodemailer,
  dns=new Resolver({timeout: 2500, tries: 2}))
{
  if (conf.relay!==undefined){
    let {host, port=465, user, pass_env='LIF_MAIL_PASSWORD'} = conf.relay||{};
    let pass = process.env[pass_env];
    if (!host || !user || !pass)
      throw Error('Set relay.host, relay.user and '+pass_env);
    let transport = nodemailer.createTransport({...smtp_opt,
      host, port, secure: port==465, requireTLS: true, auth: {user, pass}});
    await transport.verify();
    return transport;
  }
  async function deliver(domain, to, {envelope, raw}, signal){
    for await (let {host, servername} of targets(dns, domain, signal)){
      signal.throwIfAborted();
      let transport = nodemailer.createTransport({...smtp_opt, host, port: 25,
        name: conf.hostname, tls: {servername}, secure: false});
      try {
        let res = await transport.sendMail({envelope: {from: envelope.from, to},
          raw, signal});
        return res.accepted;
      } catch(err){
        // Try another MX only on a definite temporary failure. A disconnect
        // after DATA may mean the message was already accepted.
        let code = err.originalCode||err.code;
        if (err.responseCode>=400 && err.responseCode<500 ||
          ['ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH'].includes(code) ||
          ['CONNECT_TIMEOUT', 'GREETING_TIMEOUT'].includes(err.timeoutType))
        {
          continue;
        }
        throw err;
      }
    }
    return [];
  }
  return {async sendMail(message){
    let {to} = message.envelope, accepted = new Set();
    let groups = Map.groupBy(to, addr=>mail_address(addr).domain);
    // Bound parallel copies of large messages and leave time for the RPC reply.
    let signal = AbortSignal.timeout(75000);
    let jobs = groups.entries();
    async function worker(){
      for (let [domain, group] of jobs){
        if (signal.aborted)
          break;
        try {
          for (let addr of await deliver(domain, group, message, signal))
            accepted.add(addr);
        } catch(err){
          console.warn('SMTP delivery failed', domain, err.responseCode||err.code);
        }
      }
    }
    await Promise.all(Array.from({length: Math.min(4, groups.size)}, worker));
    return {accepted: to.filter(a=>accepted.has(a)),
      rejected: to.filter(a=>!accepted.has(a))};
  }};
}

export async function run(conf){
  let {default: nodemailer} = await import('nodemailer');
  let transport = await mail_transport(conf, nodemailer);
  let db = mail_db(conf.out_db || 'mail-out.sqlite');
  await mail_listen('mail/out', conf, db, sender(db, transport, conf.hourly_limit));
}
if (node_is_main(import.meta.url))
  await mail_main(run);
