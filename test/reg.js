import assert from 'node:assert/strict';
import {esleep} from '../util.js';
import {reg_http_get_multi} from '../reg.js';
/* globals describe, it */

// a fake cdn: starts to answer after start ms, answers res after ms
let cdn = (name, ms, res, start = ms)=>({name, ms, res, start, asked: 0});
async function run(srcs){
  let get = async(src, on_start)=>{
    src.asked++;
    await esleep(src.start);
    on_start();
    await esleep(src.ms-src.start);
    return {...src.res};
  };
  return await reg_http_get_multi({srcs, get, slow_ms: 50});
}

describe('reg_http_get_multi', ()=>{
  it('fast: one cdn is asked', async()=>{
    let a = cdn('a', 5, {v: 'a'}), b = cdn('b', 5, {v: 'b'});
    let ret = await run([a, b]);
    assert.equal(ret.v, 'a');
    assert.equal(ret.src, a);
    assert.equal(b.asked, 0);
  });
  it('slow to start: the next cdn is asked too, and wins', async()=>{
    let a = cdn('a', 400, {v: 'a'}), b = cdn('b', 5, {v: 'b'});
    let ret = await run([a, b]);
    assert.equal(ret.v, 'b');
    assert.equal(a.asked, 1);
    assert.equal(a.cdn_fail, undefined);
  });
  it('slow to start, and still the first to answer: it wins', async()=>{
    let a = cdn('a', 80, {v: 'a'}), b = cdn('b', 400, {v: 'b'});
    let ret = await run([a, b]);
    assert.equal(ret.v, 'a');
    assert.equal(b.asked, 1);
  });
  it('started in time, a slow body: one cdn is asked', async()=>{
    let a = cdn('a', 150, {v: 'a'}, 5), b = cdn('b', 5, {v: 'b'});
    let ret = await run([a, b]);
    assert.equal(ret.v, 'a');
    assert.equal(b.asked, 0);
  });
  it('failed: the next cdn at once, and the cdn is marked', async()=>{
    let a = cdn('a', 5, {fail: 'cdn_fail'}), b = cdn('b', 5, {v: 'b'});
    let t = Date.now();
    let ret = await run([a, b]);
    assert.equal(ret.v, 'b');
    assert.ok(a.cdn_fail);
    assert.ok(Date.now()-t<45);
  });
  it('all failed: the last failure', async()=>{
    let a = cdn('a', 5, {fail: 'cdn_fail', error: 'ea'});
    let b = cdn('b', 5, {fail: 'failed', error: 'eb'});
    let ret = await run([a, b]);
    assert.equal(ret.error, 'eb');
    assert.equal(ret.src, b);
    assert.equal(b.cdn_fail, undefined);
  });
  it('a slow cdn that fails after another won: no other cdn is asked',
    async()=>{
      let a = cdn('a', 120, {fail: 'cdn_fail'}), b = cdn('b', 5, {v: 'b'});
      let c = cdn('c', 5, {v: 'c'});
      let ret = await run([a, b, c]);
      await esleep(150);
      assert.equal(ret.v, 'b');
      assert.equal(c.asked, 0);
      assert.ok(a.cdn_fail);
    });
  it('no cdn', async()=>{
    assert.equal(await run([]), undefined);
  });
});
