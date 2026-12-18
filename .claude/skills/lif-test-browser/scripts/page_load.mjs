#!/usr/bin/env node
// Loads a page of a LIF app in a new headless Chrome (empty: a first load),
// and reports: the time until it shows, its errors, and by option its
// requests and where the cpu time goes.
// usage: page_load.mjs URL [options]
//   --wait SELECTOR   the page shows when this element exists. default: any
//                     element in <body>
//   --timeout SEC     default 90
//   --pages N         open N pages of the URL, one after the other
//   --reload          load every page again when it shows (a second load)
//   --eval JS         print the value of this expression in every page
//   --sleep SEC       wait before --eval (for pages that talk to each other)
//   --shot FILE       a screenshot of the last page
//   --requests        report the requests, of the page and of the kernel
//   --cpu             report the cpu time of the page and of the kernel
import process from 'process';
import puppeteer from 'puppeteer-core';
import {esleep} from '../../../../util.js';

const chrome = process.env.CHROME||'/usr/bin/google-chrome';
let opt = {wait: 'body *', timeout: 90, pages: 1, sleep: 0};
let url;
let argv = process.argv.slice(2), a;
while ((a = argv.shift())!=undefined){
  if (a=='--wait')
    opt.wait = argv.shift();
  else if (a=='--timeout')
    opt.timeout = +argv.shift();
  else if (a=='--pages')
    opt.pages = +argv.shift();
  else if (a=='--sleep')
    opt.sleep = +argv.shift();
  else if (a=='--eval')
    opt.eval = argv.shift();
  else if (a=='--shot')
    opt.shot = argv.shift();
  else if (a=='--reload')
    opt.reload = true;
  else if (a=='--requests')
    opt.requests = true;
  else if (a=='--cpu')
    opt.cpu = true;
  else if (!url && !a.startsWith('-'))
    url = a;
  else {
    console.error('invalid arg '+a);
    process.exit(2);
  }
}
if (!url){
  console.error('usage: page_load.mjs URL [--wait SELECTOR] [--timeout SEC]'
    +' [--pages N] [--reload] [--eval JS] [--sleep SEC] [--shot FILE]'
    +' [--requests] [--cpu]');
  process.exit(2);
}

let start = Date.now();
let sec = ms=>(ms/1000).toFixed(1)+'s';
let requests = [], profiled = [], pauses = [], failed = false;
// a machine that stops (a VM, a laptop that sleeps) makes a load look slow
let tick = Date.now();
setInterval(()=>{
  let now = Date.now();
  if (now-tick>1000)
    pauses.push({at: tick-start, ms: now-tick});
  tick = now;
}, 100);

// the requests and the cpu profile of a target: a page, the service worker
async function target_watch(target){
  let type = target.type();
  try {
    let session = await target.createCDPSession();
    let by_id = {};
    session.on('Network.requestWillBeSent', e=>{
      let r = by_id[e.requestId] = {type, url: e.request.url,
        start: Date.now()-start};
      requests.push(r);
    });
    session.on('Network.responseReceived', e=>{
      let r = by_id[e.requestId];
      if (r)
        r.status = e.response.status;
    });
    session.on('Network.loadingFinished', e=>{
      let r = by_id[e.requestId];
      if (!r)
        return;
      r.end = Date.now()-start;
      r.size = e.encodedDataLength;
    });
    session.on('Network.loadingFailed', e=>{
      let r = by_id[e.requestId];
      if (!r)
        return;
      r.end = Date.now()-start;
      r.failed = e.errorText;
    });
    if (opt.requests)
      await session.send('Network.enable');
    if (opt.cpu && (type=='page' || type=='service_worker')){
      await session.send('Profiler.enable');
      await session.send('Profiler.start');
      profiled.push({type, session});
    }
  } catch(err){} // a target that is already gone
}

function requests_report(){
  let end = Date.now()-start;
  let ext = requests.filter(r=>r.url.startsWith('http') &&
    new URL(r.url).host!=new URL(url).host);
  let kb = list=>Math.round(list.reduce((n, r)=>n+(r.size||0), 0)/1024);
  console.log('requests: '+requests.length+', to other hosts: '+ext.length+
    ', '+kb(ext)+'KB');
  let hosts = {};
  for (let r of ext)
    (hosts[new URL(r.url).host] ||= []).push(r);
  for (let [host, list] of Object.entries(hosts)){
    let ms = list.map(r=>(r.end??end)-r.start).sort((x, y)=>x-y);
    console.log('  '+host+': '+list.length+' requests, '+kb(list)+
      'KB, median '+ms[ms.length>>1]+'ms, max '+ms[ms.length-1]+'ms');
  }
  // a request that never ends is not slow: a stream, a worker script
  let done = requests.filter(r=>r.end!=undefined);
  let slow = done.sort((x, y)=>(y.end-y.start)-(x.end-x.start)).slice(0, 8);
  console.log('slowest requests:');
  for (let r of slow){
    console.log('  '+(r.end-r.start)+'ms at '+sec(r.start)+' '+r.type+' '+
      (r.status||r.failed)+' '+Math.round((r.size||0)/1024)+'KB '+
      r.url.slice(0, 110));
  }
}

function cpu_report(type, profile){
  let nodes = {}, parent = {}, own = {}, incl = {}, total = 0;
  for (let n of profile.nodes){
    nodes[n.id] = n;
    for (let c of n.children||[])
      parent[c] = n.id;
  }
  let add = (t, k, v)=>t[k] = (t[k]||0)+v;
  profile.samples.forEach((id, i)=>{
    let dt = profile.timeDeltas[i];
    let f = nodes[id].callFrame;
    total += dt;
    add(own, (f.functionName||'(anonymous)')+' '+f.url.split('/').pop(), dt);
    let seen = {};
    for (let k = id; k; k = parent[k]){
      let g = nodes[k].callFrame;
      let file = g.url.split('/').pop();
      // the functions of the kernel and of the app, not of babel
      if (!file || file.startsWith('babel'))
        continue;
      let key = (g.functionName||'(anonymous)')+' '+file+':'+
        (g.lineNumber+1);
      if (seen[key])
        continue;
      seen[key] = true;
      add(incl, key, dt);
    }
  });
  let top = (t, n)=>Object.entries(t).sort((x, y)=>y[1]-x[1]).slice(0, n);
  let idle = own['(idle) ']||0;
  console.log('cpu of '+type+': '+sec(total/1000)+', of it idle '+
    sec(idle/1000));
  console.log('  own time:');
  for (let [k, v] of top(own, 8))
    console.log('    '+sec(v/1000)+' '+k);
  console.log('  with what they call:');
  for (let [k, v] of top(incl, 16))
    console.log('    '+sec(v/1000)+' '+k);
}

async function profile_stop(session){
  try {
    return await session.send('Profiler.stop');
  } catch(err){
    return {err: err.message};
  }
}

let browser = await puppeteer.launch({executablePath: chrome, headless: true,
  args: ['--no-sandbox', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows']});
if (opt.requests || opt.cpu)
  browser.on('targetcreated', target_watch);

async function page_show(page, name, load){
  let t = Date.now();
  try {
    await load();
    await page.waitForSelector(opt.wait, {timeout: opt.timeout*1000});
    console.log(name+': shows after '+sec(Date.now()-t));
  } catch(err){
    failed = true;
    console.log(name+': FAILED after '+sec(Date.now()-t)+': '+err.message);
  }
}

let pages = [];
for (let i = 1; i<=opt.pages; i++){
  let name = 'page '+i;
  let page = await browser.newPage();
  pages.push(page);
  await page.setViewport({width: 1200, height: 700});
  page.on('pageerror', err=>
    console.log(name+' error: '+(''+(err.stack||err)).slice(0, 400)));
  page.on('console', msg=>{
    if (msg.type()=='error')
      console.log(name+' console.error: '+msg.text().slice(0, 300));
  });
  page.on('response', res=>{
    if (res.status()>=400)
      console.log(name+' '+res.status()+' '+res.url().slice(0, 200));
  });
  await page_show(page, name, ()=>page.goto(url));
  if (opt.reload)
    await page_show(page, name+' reload', ()=>page.reload());
}
if (opt.sleep)
  await esleep(opt.sleep*1000);
if (opt.eval){
  for (let [i, page] of pages.entries()){
    try {
      console.log('page '+(i+1)+' eval: '+
        JSON.stringify(await page.evaluate(opt.eval)));
    } catch(err){
      failed = true;
      console.log('page '+(i+1)+' eval FAILED: '+err.message);
    }
  }
}
if (opt.shot)
  await pages[pages.length-1].screenshot({path: opt.shot});
for (let p of pauses){
  console.log('NOTE: this machine stopped for '+sec(p.ms)+' at '+sec(p.at)+
    ': the times include it');
}
if (opt.requests)
  requests_report();
for (let p of profiled){
  let res = await Promise.race([profile_stop(p.session), esleep(8000)]);
  if (res?.profile)
    cpu_report(p.type, res.profile);
  else
    console.log('cpu of '+p.type+': no profile ('+(res?.err||'timeout')+')');
}
browser.process().kill('SIGKILL');
process.exit(failed ? 1 : 0);
