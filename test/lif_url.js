import assert from 'node:assert/strict';
import {lif_url_parse} from 'lif-kernel/util';

describe('lif_URL', ()=>{
  let saved = new Map();
  beforeEach(()=>{
    for (let k of ['location', '$lif'])
      saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
  });
  afterEach(()=>{
    for (let [k, v] of saved){
      if (v)
        Object.defineProperty(globalThis, k, v);
      else
        delete globalThis[k];
    }
  });
  it('uses lif.net without a page or outside LIF', ()=>{
    delete globalThis.location;
    delete globalThis.$lif;
    let t = s=>assert.equal(''+lif_url_parse(s), 'https://wallet.lif.net/');
    t('wallet');
    t('//wallet.lif');
    globalThis.location = new URL('http://example.com:3000');
    assert.equal(lif_url_parse().is_lif, false);
    t('wallet');
    globalThis.location = new URL('https://pub.site.example.com');
    t('wallet');
  });
  it('defaults to the page and recognizes its private LIF gateway', ()=>{
    globalThis.location = new URL('http://start.example.org:8080/dir');
    globalThis.$lif = {};
    assert.equal(lif_url_parse().href, globalThis.location.href);
    assert.equal(''+lif_url_parse('meet'), 'http://meet.example.org:8080/');
    assert.equal(lif_url_parse('meet').is_lif, true);
    assert.equal(lif_url_parse('https://other.org').is_lif, false);
    assert.equal(''+lif_url_parse('meet', 'https://start.pub.site'),
      'https://meet.pub.site/');
  });
});
