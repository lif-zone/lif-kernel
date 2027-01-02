#!/usr/bin/env node
import {readFileSync} from 'node:fs';
import {node_is_main} from '../util/node_util.js';
import {mail_address} from './mail.js';
import {mail_transport} from './mail_out_s.js';
import {domain_policy, mail_main, mail_listen, mail_db, max_bytes, reject}
  from './mail_s.js';

// Keep the original bytes until the client confirms local storage by deleting.
export function mailbox(db){
  db.exec(`CREATE TABLE IF NOT EXISTS queue(
    seq INTEGER PRIMARY KEY AUTOINCREMENT, domain TEXT, id TEXT UNIQUE,
    received INTEGER, read INTEGER DEFAULT 0, sender TEXT, recipients TEXT,
    raw BLOB NOT NULL);
    CREATE INDEX IF NOT EXISTS queue_domain ON queue(domain, seq)`);
  let put = db.prepare(`INSERT INTO queue(domain,id,received,sender,recipients,raw)
    VALUES(?,?,?,?,?,?)`);
  let list = db.prepare(`SELECT seq,id,received,read,length(raw) AS size FROM queue
    WHERE domain=? AND seq>? ORDER BY seq LIMIT 100`);
  let read = db.prepare(`UPDATE queue SET read=1 WHERE domain=? AND id=?
    RETURNING sender,recipients,raw`);
  let del = db.prepare('DELETE FROM queue WHERE domain=? AND id=? AND read=1');
  function receive(sender, recipients, raw){
    let time = Date.now(), groups = new Map();
    for (let addr of recipients){
      let {domain} = mail_address(addr);
      if (!groups.has(domain))
        groups.set(domain, []);
      groups.get(domain).push(addr);
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      for (let [domain, to] of groups){
        put.run(domain, crypto.randomUUID(), time, sender, JSON.stringify(to), raw);
      }
      db.exec('COMMIT');
    } catch(err){
      db.exec('ROLLBACK');
      throw err;
    }
  }
  function handle(domain, op, {id, after=0}={}){
    if (op=='list'){
      if (!Number.isSafeInteger(after) || after<0)
        reject('Invalid sequence');
      let items = list.all(domain, after);
      return {items, cursor: items.length==100 ? items.at(-1).seq : null};
    }
    if (typeof id!='string' || id.length!=36)
      reject('Invalid message ID');
    if (op=='read'){
      let row = read.get(domain, id);
      if (row){
        return {sender: row.sender, recipients: JSON.parse(row.recipients),
          raw: Buffer.from(row.raw).toString('base64')};
      }
    } else if (op=='delete'){
      if (del.run(domain, id).changes)
        return true;
    } else
      reject('Invalid mail operation');
    reject('Message not found or not yet read', 'not_found');
  }
  return {receive, handle};
}

export function smtp_options(conf, receive, transport){
  let {accepts, forward} = domain_policy(conf);
  function route(address){
    let {user, domain} = mail_address(address);
    if (!accepts(domain))
      throw Error('Recipient domain not served');
    if (domain.split('.').length!=2)
      return {local: address};
    let target = forward.get(domain) || forward.get('*');
    if (target?.address){
      if (target.address.endsWith('@'+domain))
        throw Error('Forwarding loop');
      return {external: target.address};
    }
    if (target?.name){
      address = user+'@'+target.name+'.'+domain;
      mail_address(address);
    }
    return {local: address};
  }
  let tls = conf.tls && {cert: readFileSync(conf.tls.cert),
    key: readFileSync(conf.tls.key)};
  let error = (responseCode, msg)=>Object.assign(Error(msg), {responseCode});
  return {
    ...tls, name: conf.hostname, size: max_bytes, authOptional: true,
    disabledCommands: tls ? ['AUTH'] : ['AUTH', 'STARTTLS'],
    disableReverseLookup: true, maxClients: 100, maxRecipients: 100,
    onRcptTo(addr, session, done){
      try { route(addr.address); }
      catch(err){ return done(error(550, 'Recipient domain not served')); }
      done(null);
    },
    onData(stream, session, done){
      let chunks = [], size = 0;
      stream.on('data', buf=>{
        size += buf.length;
        if (size<=max_bytes)
          chunks.push(buf);
      });
      stream.once('error', ()=>done(error(451, 'Message stream failed')));
      stream.once('end', async()=>{
        if (size>max_bytes || stream.sizeExceeded)
          return done(error(552, 'Message too large'));
        let {mailFrom, rcptTo} = session.envelope;
        let from = mailFrom?.address||'', raw = Buffer.concat(chunks);
        let local = new Set(), external = new Set();
        try {
          for (let addr of rcptTo){
            let r = route(addr.address);
            if (r.external)
              external.add(r.external);
            else
              local.add(r.local);
          }
          if (external.size){
            let end = raw.indexOf('\r\n\r\n');
            let head = raw.toString('latin1', 0, end<0 ? raw.length : end);
            if (end<0 || (head.match(/^Received:/gim)||[]).length>=100)
              return done(error(554, 'Invalid headers or forwarding loop'));
            let trace = 'Received: by '+(conf.hostname||'localhost')+
              ' with ESMTP; '+new Date().toUTCString().replace('GMT', '+0000')+'\r\n';
            let res = await transport.sendMail({envelope: {from, to: [...external]},
              raw: Buffer.concat([Buffer.from(trace), raw])});
            if (res.accepted?.length!=external.size)
              return done(error(451, 'Could not forward message'));
          }
          if (local.size)
            receive(from, [...local], raw);
        } catch(err){
          console.error('Incoming mail failed', err.code);
          return done(error(451, 'Could not deliver message'));
        }
        done(null, 'Accepted');
      });
    },
  };
}

export async function run(conf){
  let {SMTPServer} = await import('smtp-server');
  let db = mail_db(conf.db || 'mail-in.sqlite');
  let {receive, handle} = mailbox(db);
  let transport;
  let {forward} = domain_policy(conf);
  if ([...forward.values()].some(t=>t.address)){
    let {default: nodemailer} = await import('nodemailer');
    transport = await mail_transport(conf, nodemailer);
  }
  let smtp = new SMTPServer(smtp_options(conf, receive, transport));
  await mail_listen('mail/in', conf, db, handle);
  smtp.on('error', err=>{
    console.error('SMTP server:', err.message);
    if (err.syscall=='listen')
      process.exit(1);
  });
  smtp.listen(conf.port ?? 25, conf.host || '0.0.0.0', ()=>
    console.log('Receiving SMTP on port '+(conf.port ?? 25)));
}
if (node_is_main(import.meta.url))
  await mail_main(run);
