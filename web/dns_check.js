// LICENSE_CODE ZON JPL JEM GPL
// Checks that a domain is set up in DNS to be served by this server, and
// tells what to set up when it is not.
import dns from 'dns';
import crypto from 'crypto';
import {set_txt, rm_txt} from './dns_s.js';

async function resolve(resolver, method, name){
  try { return await resolver[method](name); }
  catch(err){ return {error: err.code||''+err}; }
}

const found_str = v=>v.error ? 'not found ('+v.error+')' :
  v.join(', ')||'none';

// what the developer has to set up, for the domain and its ips
export function dns_setup_help(domain, ips){
  let ip1 = ips[0], ip2 = ips[1]||ips[0];
  let pad = s=>s.padEnd(domain.length+6);
  return [
    'The domain must be delegated to this server: this server is then the',
    'DNS of the domain. The domain is used entirely by lif-kernel: do not',
    'use a domain that has a website or mail on it.',
    '',
    'The records that are needed, in zone file form. They belong to the',
    'registry of the domain, and are set at the registrar of the domain',
    '(not in a DNS server of your own):',
    '  '+pad(domain+'.')+'IN NS ns1.'+domain+'.',
    '  '+pad(domain+'.')+'IN NS ns2.'+domain+'.',
    '  '+pad('ns1.'+domain+'.')+'IN A  '+ip1,
    '  '+pad('ns2.'+domain+'.')+'IN A  '+ip2,
    '',
    'At GoDaddy (the menu names may differ a little):',
    '  1. Open the domain: Domain Settings -> DNS -> Hostnames.',
    '  2. Add Hostname: host ns1 (without the domain), ip '+ip1+'. Save.',
    '  3. Add Hostname: host ns2, ip '+ip2+'. Save.',
    '     GoDaddy may take up to 90 minutes to make them ready.',
    '  4. DNS -> Nameservers -> Change Nameservers ->',
    '     "I\'ll use my own nameservers": ns1.'+domain+' and',
    '     ns2.'+domain+'. Save.',
    '',
    'Also: udp and tcp port 53 must be open to this server (firewall,',
    'security group). A DNS change may take a few hours to be seen.',
  ].join('\n');
}

// Returns undefined when the domain is served by this server, and the
// text of what was found and what to set up when it is not.
// The test: a TXT record with a random value is set in the DNS server of
// this process, and is asked for through the resolver of the system: it
// is found only when the DNS of the world leads to this server.
// ips: the public ips of this server. opt.resolver: for tests
export async function dns_setup_check(domain, ips, opt){
  let resolver = opt?.resolver||
    new dns.promises.Resolver({timeout: 3000, tries: 2});
  let name = '_lif-check-'+crypto.randomBytes(6).toString('hex')+'.'+domain;
  let val = crypto.randomBytes(12).toString('hex');
  let txt;
  set_txt(name, val);
  try { txt = await resolve(resolver, 'resolveTxt', name); }
  finally { rm_txt(name, val); }
  if (!txt.error && txt.some(t=>t.join('')==val))
    return;
  let ns = await resolve(resolver, 'resolveNs', domain);
  let ns1 = await resolve(resolver, 'resolve4', 'ns1.'+domain);
  let ns2 = await resolve(resolver, 'resolve4', 'ns2.'+domain);
  let ns_ok = !ns.error && ['ns1.'+domain, 'ns2.'+domain].every(
    n=>ns.some(v=>v.toLowerCase()==n));
  let a_ok = [ns1, ns2].every(a=>!a.error && a.length &&
    a.every(ip=>ips.includes(ip)));
  let ret = ['domain '+domain+' is not set up in DNS to be served by this'+
    ' server ('+ips.join(', ')+')',
    'Found:',
    '  name servers of '+domain+': '+found_str(ns),
    '  ns1.'+domain+': '+found_str(ns1),
    '  ns2.'+domain+': '+found_str(ns2)];
  if (ns_ok && a_ok){
    ret.push('The name servers are set, but a DNS query for the domain did'+
      ' not reach', 'this server: check that udp and tcp port 53 are open'+
      ' to this server', '(firewall, security group).');
  }
  ret.push('', dns_setup_help(domain, ips));
  return ret.join('\n');
}
