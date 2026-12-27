import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const src = readFileSync(new URL('../kernel_init.js', import.meta.url), 'utf8');
// Run the page module in a fresh context for each simulated page.
const boot_src = readFileSync(new URL('../boot_init.js', import.meta.url),
  'utf8').replace(/^export /m, '');
const base = 'http://localhost:3000/.lif.lif-kernel';
const files = {
  'kernel.js': `await import('./reg.js');
await import('./lpm_fetch.js');
export function boot(){}`,
  'reg.js': `await import('./sha256.js');
await import('./sha1.js');`,
};

function worker(fail, {state, claim=async()=>{}, matchAll=async()=>[]}={}){
  let events = {}, calls = {};
  runInNewContext(src, {
    location: new URL(base+'/sw.js?lif_kernel_base='+base),
    URL, URLSearchParams, TextDecoder, Response,
    addEventListener(type, cb){ events[type] = cb; },
    registration: {addEventListener(){}},
    serviceWorker: {state},
    clients: {matchAll, claim},
    async fetch(url){
      let file = url.slice(base.length+1);
      calls[file] = (calls[file]||0)+1;
      return fail(file, calls[file]) ?? new Response(files[file]||'');
    },
  });
  function ping(){
    let status;
    events.message({data: {type: 'sw_boot_status'}, waitUntil(){},
      ports: [{postMessage(st){ status = st; }}]});
    return status;
  }
  return {calls, ping, events};
}

// All fetches and body reads in the worker settle in microtasks.
const settle = ()=>new Promise(resolve=>setImmediate(resolve));

describe('kernel_init', ()=>{
  it('retries failed prefetches on demand in the same boot', async()=>{
    let {calls, ping} = worker((file, n)=>{
      if (n!=1)
        return;
      if (file=='sha256.js')
        throw TypeError('Failed to fetch');
      if (file=='sha1.js')
        return new Response('', {status: 503});
      if (file=='lpm_fetch.js')
        return new Response(new ReadableStream({
          start(c){ c.error(TypeError('connection lost')); },
        }));
    });
    await settle();
    assert.equal(ping().status, 'running');
    assert.equal(calls['sha256.js'], 2);
    assert.equal(calls['sha1.js'], 2);
    assert.equal(calls['lpm_fetch.js'], 2);
    assert.equal(calls['kernel.js'], 1);
  });
  it('retries a failed boot on a status request in the same worker',
    async()=>{
      let offline = true;
      let {calls, ping} = worker(()=>{
        if (offline)
          throw TypeError('Failed to fetch');
      });
      await settle();
      assert.equal(calls['util.js'], 2);
      offline = false;
      let st = ping();
      assert.match(st.error, /Failed to fetch/);
      assert.equal(st.load_failed, true);
      await settle();
      let running = ping();
      assert.equal(running.status, 'running');
      assert.equal(running.instance, st.instance);
      assert.equal(running.error, undefined);
      assert.equal(running.load_failed, false);
      assert.equal(calls['util.js'], 3);
    });
});

describe('service worker control', ()=>{
  it('finishes the status event while the claim is pending', async()=>{
    let claims = 0, done = false, status;
    let claim = Promise.withResolvers();
    let {events} = worker(()=>{}, {
      state: 'activated',
      claim(){
        if (++claims>1)
          return claim.promise;
      },
    });
    await settle();
    events.message({
      data: {type: 'sw_boot_status'}, source: {type: 'window', id: 'new-page'},
      ports: [{postMessage(st){ status = st; }}],
      async waitUntil(p){ await p; done = true; },
    });
    assert.equal(status.status, 'running');
    await settle();
    assert.equal(claims, 2);
    assert.equal(done, true);
    claim.resolve();
  });
  async function wait(state, can_claim, controlled=false){
    let sw = {}, claims = 0, now = 0;
    let source = {type: 'window', id: 'new-page'};
    let {events} = worker(()=>{}, {
      state,
      matchAll: async()=>sw.controller ? [source] : [],
      async claim(){
        claims++;
        if (can_claim && sw.page)
          sw.controller = sw.page;
      },
    });
    await settle();
    assert.equal(claims, 1); // initial claim, before this page opened
    sw.page = {state, scriptURL: base+'/sw.js', postMessage(data, ports){
      assert.equal(data.type, 'sw_boot_status');
      events.message({data, ports, source, waitUntil(){}});
    }};
    if (controlled)
      sw.controller = sw.page;
    sw.getRegistration = ()=>state=='activated' ? {active: sw.page} :
      {waiting: sw.page};
    let result = await runInNewContext(boot_src+'\nsw_url = url; kernel_wait()', {
      navigator: {serviceWorker: sw}, url: sw.page.scriptURL,
      localStorage: {getItem(){}}, Date: {now: ()=>now},
      setTimeout(cb, ms){ if (ms==200){ now += 10000; cb(); } },
      MessageChannel: class {
        port1 = {};
        port2 = {postMessage: data=>this.port1.onmessage({data})};
      },
    });
    return {result, claims};
  }
  it('claims an uncontrolled page on its status request', async()=>{
    assert.deepEqual(await wait('activated', true), {result: 'ok', claims: 2});
  });
  it('leaves a controlled page alone', async()=>{
    assert.deepEqual(await wait('activated', true, true), {result: 'ok', claims: 1});
  });
  it('tries once per page and skips a waiting worker', async()=>{
    for (let state of ['activated', 'installed']){
      let {result, claims} = await wait(state, false);
      assert.equal(claims, state=='activated' ? 2 : 1);
      assert.match(result, /no controller/);
      assert.ok(result.includes(state));
    }
  });
});

describe('service worker reset', ()=>{
  it('keeps a hard reset until any part of the base URL changes',
    async()=>{
      let store = new Map(), registrations = [], deleted = [], reloads = 0;
      let localStorage = {getItem: k=>store.get(k)??null,
        setItem: (k, v)=>store.set(k, ''+v), removeItem: k=>store.delete(k)};
      let sw = {
        addEventListener(){},
        register(scriptURL){
          registrations.push(scriptURL);
          this.controller = {scriptURL, postMessage(msg, [port]){
            port.onmessage({data: {error: 'failed loading the kernel'}});
          }};
        },
        getRegistration: ()=>({update(){}, addEventListener(){}}),
      };
      let now = 1798399959424;
      async function page(kernel_etag='one'){
        let buttons = [];
        let reset_url = await runInNewContext(
          boot_src+'\n(async()=>{await boot_init(conf); return sw_reset_url;})()', {
          conf: {lif_kernel_base: base, kernel_etag},
          Date: {now: ()=>now},
          localStorage, URL, URLSearchParams, setTimeout, clearTimeout,
          location: {href: base+'/', reload(){ reloads++; }},
          navigator: {serviceWorker: sw, storageBuckets: {
            keys: ()=>['lif-bucket-v1', 'app'], delete: k=>deleted.push(k)}},
          MessageChannel: class { constructor(){ this.port1 = this.port2 = {}; } },
          screen: {}, document: {getElementById(){}, body: {appendChild(){}},
            createElement(tag){
              let el = {style: {}, append(){}, appendChild(){}};
              if (tag=='button')
                buttons.push(el);
              return el;
            }},
        });
        assert.equal(reset_url('/sw.js', now), '/sw.js?ts='+now);
        return text=>buttons.find(b=>b.textContent==text).onclick();
      }
      let click = await page();
      await click('🔄 Reload');
      click = await page();
      assert.equal(registrations.length, 1);
      assert.equal(store.has('lif.boot.sw_reset'), false);
      await click('Clear cache and reload');
      assert.equal(reloads, 2);
      assert.deepEqual(deleted, ['lif-bucket-v1']);
      await page();
      assert.equal(registrations.length, 2, 'hard reset registers a new URL');
      let [original, reset] = registrations;
      assert.equal(reset, original+'&ts='+now);
      click = await page(); // F5
      await click('🔄 Reload');
      click = await page();
      assert.equal(registrations.length, 2);
      now++;
      await click('Clear cache and reload');
      await page();
      assert.equal(registrations.length, 3);
      assert.equal(registrations[2], original+'&ts='+now);
      click = await page('two');
      assert.equal(registrations[3], original.replace('etag=one', 'etag=two'));
      assert.equal(store.has('lif.boot.sw_reset'), false);
      await click('Clear cache and reload');
      store.set('local_dev_enable', '1');
      await page('two');
      assert.equal(registrations[4], original.replace('etag=one',
        'local_dev_enable=1&etag=two'));
      assert.equal(store.has('lif.boot.sw_reset'), false);
    });
});
