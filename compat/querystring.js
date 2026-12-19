// nodejs querystring for the browser: the API of require('querystring'),
// on top of encodeURIComponent() and decodeURIComponent().
// https://nodejs.org/api/querystring.html

// a value of stringify(): only these types are written, the rest is ''
function prim_str(v){
  if (typeof v=='string')
    return v;
  if (typeof v=='number')
    return isFinite(v) ? ''+v : '';
  if (typeof v=='bigint' || typeof v=='boolean')
    return ''+v;
  return '';
}

export function escape(str){
  return encodeURIComponent(typeof str=='string' ? str : String(str));
}

// the bytes of a string with %XX: a %XX that is not valid is kept as is
export function unescapeBuffer(str, decode_spaces){
  let bytes = [], enc = new TextEncoder();
  str = String(str);
  for (let i=0; i<str.length; i++){
    let c = str[i], hex = str.slice(i+1, i+3);
    if (c=='%' && /^[0-9a-fA-F]{2}$/.test(hex)){
      bytes.push(parseInt(hex, 16));
      i += 2;
    } else if (c=='+' && decode_spaces)
      bytes.push(0x20);
    else
      bytes.push(...enc.encode(c));
  }
  let buf = new Uint8Array(bytes);
  return globalThis.Buffer ? globalThis.Buffer.from(buf) : buf;
}

// never throws: a string that decodeURIComponent() refuses is decoded
// byte by byte
export function unescape(str, decode_spaces){
  try {
    return decodeURIComponent(str);
  } catch(err){
    return new TextDecoder().decode(unescapeBuffer(str, decode_spaces));
  }
}

export function stringify(obj, sep, eq, opt){
  sep ||= '&';
  eq ||= '=';
  let enc = opt?.encodeURIComponent||escape;
  if (!obj || typeof obj!='object')
    return '';
  let out = [];
  for (let k of Object.keys(obj)){
    let v = obj[k], ks = enc(prim_str(k))+eq;
    if (Array.isArray(v))
      v.forEach(e=>out.push(ks+enc(prim_str(e))));
    else
      out.push(ks+enc(prim_str(v)));
  }
  return out.join(sep);
}

// the result has no prototype, as in nodejs. a name given several times: an
// array of its values
export function parse(str, sep, eq, opt){
  sep ||= '&';
  eq ||= '=';
  let obj = Object.create(null);
  if (typeof str!='string' || !str)
    return obj;
  let max_keys = typeof opt?.maxKeys=='number' ? opt.maxKeys : 1000;
  let dec = opt?.decodeURIComponent||unescape;
  let decode = s=>{
    s = s.replaceAll('+', '%20');
    try {
      return dec(s);
    } catch(err){
      return unescape(s, true);
    }
  };
  let pairs = str.split(sep);
  if (max_keys>0)
    pairs = pairs.slice(0, max_keys);
  for (let pair of pairs){
    if (!pair)
      continue;
    let i = pair.indexOf(eq);
    let k = decode(i<0 ? pair : pair.slice(0, i));
    let v = decode(i<0 ? '' : pair.slice(i+eq.length));
    if (!(k in obj))
      obj[k] = v;
    else if (Array.isArray(obj[k]))
      obj[k].push(v);
    else
      obj[k] = [obj[k], v];
  }
  return obj;
}

export const encode = stringify;
export const decode = parse;

export default {escape, unescape, unescapeBuffer, stringify, parse, encode,
  decode};
