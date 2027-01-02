import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';
import etask from '../util/etask.js';
import {server_open, browser_open, fetch_test, browser_test,
} from './test_lib.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 4004;
const url_base = `http://localhost:${port}`;
const cmd = [root+'/web/serve.js', '-p', ''+port, '--no-peer'];

describe('browser', function(){
  let proc, browser;
  before(async function(){
    this.timeout(10000);
    // serves the app of the directory it runs in: basic
    proc = await server_open({cmd, search: 'Serving', cwd: root+'/basic'});
    browser = await browser_open();
  });
  after(()=>{
    browser?.close();
    proc?.kill();
  });
  it('GET /.lif.lif-kernel/hi.js', async()=>{
    await fetch_test({url: url_base+'/.lif.lif-kernel/hi.js',
      search: 'hi world'});
  });
  it('page basic', async function(){
    this.timeout(30000);
    await browser_test({browser, url: url_base+'/', search: 'Hola Life!'});
  });
  it('keeps web_exports separate for two pages on the same origin',
    async function(){
      this.timeout(30000);
      let pages = [];
      try {
        for (let file of ['style.css', 'package.json']){
          let page = await browser.newPage();
          pages.push(page);
          await page.goto(url_base+'/');
          await page.waitForFunction(()=>document.body.innerText.includes('Hola Life!'));
          await page.evaluate(name=>globalThis.$lif.boot.web_exports_set({
            './assets/icon': './'+name,
          }), file);
        }
        let t = async(i, file)=>{
          let url = await pages[i].evaluate(async()=>
            (await fetch('/assets/icon')).url);
          assert.ok(url.endsWith('/'+file), url);
        };
        await t(0, 'style.css');
        await t(1, 'package.json');
      } finally {
        await Promise.all(pages.map(page=>page.close()));
      }
    });
});
