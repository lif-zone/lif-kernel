#!/usr/bin/env node
import process from 'process';

// lif-kernel serve [options]: serve the project of the current directory
// lif-kernel gateway [options]: the general gateway (any app, by its domain)
// the options are read by web/server_lib.js
let cmd = process.argv[2];
if (cmd=='serve' || cmd=='gateway'){
  process.argv.splice(2, 1); // strip the command, leave the options
  await import(cmd=='serve' ? '../web/serve.js' : '../web/gateway.js');
} else {
  console.error('lif-kernel usage:');
  console.error('  lif-kernel serve [-p PORT]');
  console.error('  lif-kernel gateway [-p PORT] [--domain DOMAIN[,DOMAIN]]');
  console.error('    [--ip IP[,IP]] [--ip-nat] [--mx MX] [--conf PATH]');
  console.error('  --domain: serve these domains: their DNS (port 53), SSL');
  console.error('    certificates, https (443) and http (80)');
  console.error('  --ip: the addresses to serve on. default: all the public');
  console.error('    addresses of this machine');
  console.error('  --ip-nat: the --ip is a public address that a NAT maps');
  console.error('    to this server (EC2, Google Cloud, Azure...)');
  console.error('  --mx: the mail server of the domains. default: no MX');
  console.error('  --conf: a json file: {"ip": [...], "domain": [...],');
  console.error('    "ip_nat": true, "mx": "..."}');
  process.exit(1);
}
