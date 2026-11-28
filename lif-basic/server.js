#!/usr/bin/env node
import server from 'lif-kernel/server_lib.js';
server({map: {'/lif-basic': '.'}, root: import.meta.dirname});
/* example of webapps
  'lif-basic': 'git://github.com/lif-zone/lif-basic@main/main.jsx',
  'basic': 'git://github.com/lif-zone/lif-basic@main/main.jsx',
  'basic-npm': 'npm:lif-basic@1.3.0/main.tsx',
  'play': 'git://github.com/lif-zone/lif-kernel@main/lif-basic//play.html',
  'play-npm': 'npm:lif-basic@1.3.0/play.html',
  'play2': 'git://github.com/lif-zone/lif-kernel@main/lif-basic//play2.tsx',
  'play2-npm': 'npm:lif-basic@1.3.0/play2.tsx',
  'play3': 'git://github.com/lif-zone/lif-kernel@main/lif-basic//play3.js',
  'play3-npm': 'npm:lif-basic@1.3.0/play3.js',
  'play4': 'git://github.com/lif-zone/lif-kernel@main/lif-basic//play4.html',
  'play4-npm': 'npm:lif-basic@1.3.0/play4.html',
*/
