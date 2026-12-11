// LICENSE_CODE ZON JPL JEM GPL

// The domains table of the DNS server: every domain is served on all the
// ips, with ns1 and ns2 as its name servers.
// mx: the mail servers of the domains themselves (not of their sub-domains,
// see dns_s.js res_type_mx()). none: the domains have no MX.
// The ips, domains and mx come from the command line, see ssl_s.js
export function hosts_domains({ips, domains, mx}){
  let ret = {};
  for (let d of domains){
    ret[d] = {
      ssl: true,
      soa: {name: d, primary: 'ns1.'+d, admin: 'admin.'+d},
      ip: ips,
      ns: ['ns1.'+d, 'ns2.'+d],
      hosts: {ns1: {ip: ips}, ns2: {ip: ips}},
      mx: mx||[],
    };
  }
  return ret;
}
