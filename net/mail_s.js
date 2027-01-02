// Shared configuration and authorization of mail/in and mail/out.
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {lifnet} from './lifnet.js';
import {lif_roots} from '../util.js';
import {mail_address, login_text, verify_page} from './mail.js';

export const max_bytes = 25*1024*1024;
const name_re = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const domain_re = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export async function mail_main(run){
  let [option, file, ...rest] = process.argv.slice(2);
  if (!file || rest.length || option!='--conf')
    throw Error('Expected --conf FILE');
  let conf = JSON.parse(readFileSync(file, 'utf8'));
  process.umask(0o077);
  lifnet.set_opt({client_name: 'mail', uplink: conf.uplink});
  await run(conf);
}

// A gateway serves the root and each LIF name directly below it.
export function domain_policy({domains, roots={}, root_forward={}}){
  if (typeof domains=='string')
    domains = [domains];
  if (!Array.isArray(domains) || !domains.length)
    throw Error('Expected a list of supported domains');
  let allowed = new Set(domains.map(s=>s.toLowerCase()));
  let any = allowed.delete('*');
  for (let d of allowed){
    if (!domain_re.test(d))
      throw Error('Invalid mail domain: '+d);
  }
  for (let [domain, name] of Object.entries(roots)){
    if (!domain_re.test(domain) || typeof name!='string' || !name_re.test(name))
      throw Error('Invalid mail owner mapping: '+domain);
  }
  function owner(domain){
    if (typeof domain!='string' || !domain_re.test(domain))
      return;
    let [name, ...rest] = domain.split('.'), root = rest.join('.');
    let listed = allowed.has(domain) || rest.length==2 && allowed.has(root);
    if (!listed && !any)
      return;
    // An arbitrary Internet suffix does not establish LIF ownership.
    if (rest.length>1 && (listed || lif_roots.includes(root)))
      return name_re.test(name) ? name : undefined;
    return roots[domain];
  }
  let accepts = domain=>any || allowed.has(domain) || !!owner(domain);
  let forward = new Map();
  if (typeof root_forward=='string')
    root_forward = {'*': root_forward};
  for (let [root, target] of Object.entries(root_forward)){
    if (root!='*' && (!domain_re.test(root) || root.split('.').length!=2 ||
      !accepts(root)) || typeof target!='string')
    {
      throw Error('Invalid or unserved forwarding root: '+root);
    }
    if (target.includes('@')){
      let {user, domain} = mail_address(target);
      if (root_forward[domain] || root=='*' && allowed.has(domain) &&
        domain.split('.').length==2)
      {
        throw Error('Cannot forward to a forwarding root: '+domain);
      }
      forward.set(root, {address: user+'@'+domain});
    } else {
      if (!name_re.test(target) || target.length>63)
        throw Error('Expected a LIF name for root_forward: '+target);
      forward.set(root, {name: target});
    }
  }
  return {owner, accepts, forward};
}

export function mail_db(path){
  let db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;'+
    'CREATE TABLE IF NOT EXISTS requests(nonce TEXT PRIMARY KEY, ts INTEGER)');
  return db;
}

async function kv_owner(conf, name){
  // Use a trusted synced node. An arbitrary topic publisher cannot vouch
  // for the address that owns a mailbox.
  let url = new URL('/lif_kv', conf.kv_url || 'http://127.0.0.1:8432');
  url.searchParams.set('key', 'dns/'+name);
  let api_key = process.env.LIF_MAIL_KV_API_KEY;
  let headers = api_key ? {Authorization: 'Basic '+
    Buffer.from('lif:'+api_key).toString('base64')} : {};
  let res = await fetch(url, {headers, redirect: 'error', signal: AbortSignal.timeout(8000)});
  if (!res.ok)
    throw Error('KV unavailable');
  let kv = await res.json();
  return !kv.not_found && kv.addr;
}

export async function mail_handler(topic, conf, db, handle){
  let {login_verify, login_parse} = await import('lif-wallet/login.js');
  let {owner} = domain_policy(conf);
  let origins = conf.origins ?? ['https://mail.pub.site'];
  if (!Array.isArray(origins) || !origins.length)
    throw Error('Missing mail client origins');
  let prune = db.prepare('DELETE FROM requests WHERE ts<?');
  let insert = db.prepare('INSERT OR IGNORE INTO requests VALUES(?,?)');
  return async({msg: {params: p}})=>{
    let req;
    try {
      let {login, pub, body, signature} = p;
      if (typeof body!='string' || body.length>max_bytes*2 ||
        typeof pub!='string' || pub.length>100)
      {
        throw Error('Invalid mail request');
      }
      req = JSON.parse(body);
      let name = owner(req.domain);
      let parsed = login_parse(login.message);
      if (!name || !parsed || !origins.includes(parsed.origin) ||
        parsed.text!==login_text(req.domain) || parsed.key!==pub ||
        typeof login.address!='string' || parsed.address!==login.address ||
        req.topic!==topic ||
        !Number.isSafeInteger(req.time) || Math.abs(Date.now()-req.time)>60000 ||
        typeof req.nonce!='string' || req.nonce.length!=36 ||
        login_verify(login, {origin: parsed.origin, name, key: pub}).error ||
        !await verify_page(pub, body, signature) ||
        login.address!==await kv_owner(conf, name))
      {
        throw Error('Denied');
      }
      prune.run(Date.now()-120000);
      if (!insert.run(req.nonce, req.time).changes)
        throw Error('Replay');
    } catch(err){
      return {result: {error: 'Mail access denied. Check the domain, wallet login and KV owner.'}};
    }
    try {
      let value = await handle(req.domain, req.op, req.args||{});
      return {result: {value}};
    } catch(err){
      if (!err.public)
        console.error(topic, err.code || 'operation failed');
      return {result: {error: err.public || 'Mail service failed',
        code: err.public ? err.code : undefined}};
    }
  };
}

export function reject(message, code){
  throw Object.assign(Error(message), {public: message, code});
}

export async function mail_listen(topic, conf, db, handle){
  let listener = lifnet.listen(topic, await mail_handler(topic, conf, db, handle));
  console.log('LIF listening on '+topic);
  return listener;
}
