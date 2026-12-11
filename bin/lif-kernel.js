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
  let {usage} = await import('../web/server_lib.js');
  usage();
  process.exit(1);
}
