#!/usr/bin/env node
// npx lif-serve [options]: the same as: npx lif-kernel serve [options]
// lif-kernel is not a dependency: npx takes the lif-kernel of the project
// (node_modules), or the newest one.
import {spawn} from 'child_process';
import process from 'process';

let child = spawn('npx', ['--yes', 'lif-kernel', 'serve',
  ...process.argv.slice(2)], {stdio: 'inherit',
  shell: process.platform=='win32'});
child.on('exit', code=>process.exit(code??1));
