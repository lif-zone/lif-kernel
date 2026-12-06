#!/usr/bin/env node
if (process.argv.includes('--help')){
  console.error('lif-serve usage: lif-serve [-p PORT]');
  console.error('serve lif project in current directory to localhost:1842');
  console.error('and xxx.localhost:1842');
  process.exit(1);
}
import '../web/serve.js';
