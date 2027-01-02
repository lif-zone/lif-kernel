// LIF Mail. No boot or DOM dependency for calling the service.
import {lif_url_parse} from '../util.js';
import {lifnet} from './lifnet.js';

const utf8 = new TextEncoder();
const sign_alg = {name: 'ECDSA', hash: 'SHA-256'};
const sign_key = {name: 'ECDSA', namedCurve: 'P-256'};
const session_key = 'lif.mail.login';

export function b64(bytes){
  bytes = new Uint8Array(bytes);
  if (bytes.toBase64)
    return bytes.toBase64();
  let s = '';
  for (let i=0; i<bytes.length; i+=0x6000)
    s += btoa(String.fromCharCode(...bytes.subarray(i, i+0x6000)));
  return s;
}
export function unb64(s){
  if (Uint8Array.fromBase64)
    return Uint8Array.fromBase64(s);
  let raw = atob(s), bytes = new Uint8Array(raw.length);
  for (let i=0; i<bytes.length; i++)
    bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export function mail_address(address){
  if (typeof address!='string' || address.length>254 ||
    !/^[a-z0-9!#$%&'*+\/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+\/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(address))
  {
    throw Error('Invalid email address');
  }
  let [user, domain] = address.split('@');
  if (user.length>64)
    throw Error('Invalid mailbox name');
  return {user, domain: domain.toLowerCase()};
}
export const login_text = domain=>'Read and send mail for *@'+domain+'.';

// The wallet signs the page key once. The key signs each operation.
export async function page_key(){
  let pair = await crypto.subtle.generateKey(sign_key, true, ['sign', 'verify']);
  return {priv: await crypto.subtle.exportKey('jwk', pair.privateKey),
    pub: b64(await crypto.subtle.exportKey('raw', pair.publicKey))};
}
export async function verify_page(pub, body, signature){
  let key = await crypto.subtle.importKey('raw', unb64(pub), sign_key,
    false, ['verify']);
  return crypto.subtle.verify(sign_alg, key, unb64(signature), utf8.encode(body));
}

export function mail_client(session, net=lifnet){
  let {address, name, pub, priv, login} = session;
  let {domain} = mail_address(address);
  async function call(topic, op, args){
    let body = JSON.stringify({topic, op, args, domain,
      time: Date.now(), nonce: crypto.randomUUID()});
    let signing = await crypto.subtle.importKey('jwk', priv, sign_key,
      false, ['sign']);
    let signature = b64(await crypto.subtle.sign(sign_alg, signing,
      utf8.encode(body)));
    let {sock, ret, error} = await net.connect(topic,
      {login, pub, body, signature}, {timeout: 90000, D: 0});
    sock?.close();
    if (error)
      throw Error(error);
    let res = ret.result;
    if (res.error)
      throw Object.assign(Error(res.error), {code: res.code});
    return res.value;
  }
  return {address, name, domain, owner: login.address,
    list: after=>call('mail/in', 'list', {after}),
    async read(id){
      let message = await call('mail/in', 'read', {id});
      message.raw = unb64(message.raw);
      return message;
    },
    delete: id=>call('mail/in', 'delete', {id}),
    send: (raw, to)=>call('mail/out', 'send', {from: address, to, raw})};
}

// An email address must not redirect a login to an arbitrary site.
export function mail_wallet(domain){
  let u = lif_url_parse('https://'+domain);
  if (!u?.is_lif)
    return;
  u.sub = 'wallet';
  return u.origin;
}

export async function mail_login({address, name, wallet_url}){
  let {wallet_request} = await import('lif-wallet/login.js');
  let {domain} = mail_address(address);
  name ||= domain.split('.')[0];
  let pair = await page_key();
  sessionStorage.setItem(session_key, JSON.stringify({address, name, ...pair}));
  wallet_url ||= mail_wallet(domain);
  wallet_request({method: 'login', wallet_url, params: {name, key: pair.pub,
    text: login_text(domain), expires: new Date(Date.now()+86400000).toISOString()}});
}
export function mail_logout(){
  sessionStorage.removeItem(session_key);
}
export async function mail_resume(){
  let session = JSON.parse(sessionStorage.getItem(session_key) || 'null');
  if (!session)
    return;
  let {wallet_response, login_verify} = await import('lif-wallet/login.js');
  let answer = wallet_response();
  if (answer?.error)
    throw Error(answer.error);
  if (answer?.method=='login')
    session.login = answer.result;
  if (!session.login)
    return;
  let login = login_verify(session.login, {origin: location.origin,
    name: session.name, key: session.pub});
  if (login.error || login.text!=login_text(mail_address(session.address).domain))
    throw Error(login.error || 'Wrong mail login');
  sessionStorage.setItem(session_key, JSON.stringify(session));
  return mail_client(session);
}
