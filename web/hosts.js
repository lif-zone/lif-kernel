// LICENSE_CODE ZON JPL JEM GPL

function qw(words){
  if (Array.isArray(words))
    return words;
  return words.split(/\s+/g).filter(w=>w);
}
// The servers are not configured here: the gateway gets its IPs and domains
// from the command line (--ip --domain --conf), see ssl_s.js
export function add_domains_hosts({ip, domains, hosts}){
  let ips = qw(ip);
  domains = qw(domains);
  hosts = qw(hosts);
  for (let ip of ips){
    let _host = host[ip] ||= {domains: {}};
    for (let d of domains){
      let _d = _host.domains[d] = {
        ssl: true,
        soa: {name: d, primary: 'ns1.'+d, admin: 'admin.'+d},
        ip: [ip],
        ns: ['ns1.'+d, 'ns2.'+d],
        hosts: {},
      };
      for (let h of hosts)
        _d.hosts[h] = {ip: [ip]};
    }
  }
}

const host = {
  '1.2.3.4': { // example hosting - 
    domains: {
      'my-domain.com': {
        soa: {name: 'my-domain.com', primary: 'ns1.my-domain.com',
          admin: 'admin.my-domain.com'},
        ssl: true,
        ip: ['1.2.3.4'],
        ns: ['ns1.my-domain.com', 'ns2.my-domain.com'],
        hosts: {ns1: {ip: ['1.2.3.4']}, ns2: {ip: ['1.2.3.4']}},
      },
    },
  },
};
// to purchase: web.city 600$/y, site.space 3.5K, web.center, web.site 1M
//   lif.net 12K, theguide.org 3.5K, lif.io 6.5K, lif.live 300/y lif.be 19$
//   holacoin.com 5K holawallet.com 3.5K net.center 9.5K

export function hosts_get(ip){
  return host[ip];
}
