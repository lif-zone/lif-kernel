#!/usr/bin/env node
import server, {gateway} from './server_lib.js';
let peers = [
  'https://lifnet.net/.lif.net',
  'https://zon.life/.lif.net',
  'https://fartyfart.com/.lif.net',
];
server({...gateway, peers, is_gateway: true});
