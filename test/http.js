import assert from 'node:assert/strict';
import {once} from 'node:events';
import http from 'lif-kernel/http';
import https from 'lif-kernel/https';
import {lifnet} from 'lif-kernel/lifnet';
import {lif_fetch} from 'lif-kernel/tcpip';
import {ewait} from '../util.js';
import {sock_pair} from '../rpc.js';
/* globals describe, it, afterEach */

// An http/out socket in memory. No server or network is needed.
describe('http and https over lifnet', ()=>{
  let connect = lifnet.connect;
  afterEach(()=>lifnet.connect = connect);
  function out(reply){
    let calls = [];
    lifnet.connect = async(topic, params, {sock_init})=>{
      let methods = {}, events = {}, body = [];
      let sock = {
        method: (name, fn)=>methods[name] = fn,
        on: (name, fn)=>events[name] = fn,
        close: ()=>events.close?.(),
        notify(name, msg){
          if (name=='data')
            body.push(Buffer.from(msg.data, 'hex'));
          else if (name=='end'){
            calls.push({topic, ...params, body: Buffer.concat(body)});
            reply(methods, sock);
          }
        },
      };
      sock_init(sock);
      return {sock};
    };
    return calls;
  }
  it('get: response before the last chunk, binary data, no redirect',
    async()=>{
      let done = ewait();
      let calls = out(m=>{
        m.response({status: 302, status_text: 'Found',
          headers: {location: '/other'}});
        m.data({data: '00ff'});
        done.return(m);
      });
      let url = new URL('http://example.org:8080/foo?a=b#part');
      let req = http.get(url);
      let [res] = await once(req, 'response');
      assert.equal(res.statusCode, 302);
      assert.equal(res.statusMessage, 'Found');
      assert.equal(res.headers.location, '/other');
      assert.equal(res.complete, false);
      let m = await done;
      m.data({data: '80'});
      m.close();
      let chunks = [];
      for await (let chunk of res)
        chunks.push(chunk);
      assert.equal(Buffer.concat(chunks).toString('hex'), '00ff80');
      assert.equal(res.complete, true);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, 'http://example.org:8080/foo?a=b');
      assert.equal(calls[0].headers.host, 'example.org:8080');
    });
  it('https: request options, write, end and response callback', async()=>{
    let calls = out(m=>{
      m.response({status: 200, headers: {}});
      m.data({data: '6f6b'});
      m.close();
    });
    let done = ewait();
    let req = https.request({hostname: 'example.org', path: '/git',
      method: 'post'}, res=>{
      res.setEncoding('utf8');
      res.on('data', text=>done.return(text));
    });
    req.setHeader('X-Test', 'test');
    assert.equal(req.getHeader('x-test'), 'test');
    req.write('hi');
    req.end(Uint8Array.of(0, 255));
    assert.equal(await done, 'ok');
    assert.equal(calls[0].topic, 'http/out');
    assert.equal(calls[0].url, 'https://example.org/git');
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[0].headers['x-test'], 'test');
    assert.equal(calls[0].body.toString('hex'), '686900ff');
  });
  it('rejects credentials before connecting', ()=>{
    assert.throws(()=>https.get('https://user:pass@example.org'),
      /credentials/);
    assert.throws(()=>https.request({headers: {Authorization: 'test'}}),
      /credentials/);
  });
  it('never silently downgrades end-to-end TLS', ()=>{
    assert.throws(()=>https.get('https://example.org', {secure: true}),
      /end-to-end TLS/);
  });
  it('a local socket pair closes both ends', ()=>{
    let [a, b] = sock_pair();
    a.close();
    assert.equal(a.state, 'close');
    assert.equal(b.state, 'close');
  });
  it('connect error', async()=>{
    lifnet.connect = async()=>({error: 'offline', code: 'ELIF_OFFLINE'});
    let [err] = await once(http.get('http://example.org'), 'error');
    assert.match(err.message, /offline/);
    assert.equal(err.code, 'ELIF_OFFLINE');
  });
  it('an early close fails a partial response', async()=>{
    let done = ewait();
    out((m, sock)=>{
      m.response({status: 200, headers: {}});
      m.data({data: 'abcd'});
      sock.close();
    });
    let req = https.get('https://example.org', res=>{
      res.on('error', err=>done.return(err));
    });
    req.on('error', ()=>{});
    assert.match((await done).message, /closed early/);
  });
  it('timeout and abort', async()=>{
    out(()=>{});
    let req = http.get('http://example.org');
    req.setTimeout(10, ()=>req.abort());
    await once(req, 'close');
    assert(req.aborted);
  });
  it('lif_fetch still follows redirects and collects the body', async()=>{
    let calls = out(m=>{
      if (calls.length==1)
        m.response({status: 302, headers: {location: '/moved'}});
      else {
        m.response({status: 200, headers: {}});
        m.data({data: '61'});
        m.data({data: '62'});
      }
      m.close();
    });
    let res = await lif_fetch('https://example.org/');
    assert.equal(res.url, 'https://example.org/moved');
    assert.equal(await res.text(), 'ab');
  });
});
