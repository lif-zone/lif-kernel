// the dns module of nodejs, for the browser: DNS lookups over lif-net, on
// net/tcpip.js.
import {lif_dns_lookup} from '../net/tcpip.js';

// dns.lookup(host, cb), dns.lookup(host, {family, all}, cb)
// cb(err, address, family), and with opt.all: cb(err, [{address, family}])
export function lookup(host, opt, cb){
  if (typeof opt=='function')
    [opt, cb] = [{}, opt];
  if (typeof opt=='number')
    opt = {family: opt};
  opt ||= {};
  (async()=>{
    let res;
    try {
      res = await lif_dns_lookup(host, opt);
    } catch(e){
      return cb(e);
    }
    if (opt.all)
      return cb(null, res);
    cb(null, res.address, res.family);
  })();
}

// dns.promises.lookup(host, {family, all}): {address, family}, and with
// opt.all an array of them
export const promises = {lookup: lif_dns_lookup};

export default {lookup, promises};
