import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

describe('import.meta.glob', ()=>{
  const root = 'http://localhost/.lif/local/apps/src/sheet//';
  const save = new Map();
  let boot, reads, imports, hooks;
  function meta(file){
    let m = {url: root+file+'?mjs'};
    boot.import_meta_init(m);
    return m;
  }
  before(async()=>{
    for (let k of ['location', '$lif', 'importScripts', 'orig_importScripts',
      'XMLHttpRequest'])
    {
      save.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
    }
    globalThis.location = new URL(root);
    ({default: {boot}} = await import('../boot.js'));
    globalThis.XMLHttpRequest = class {
      open(method, url, async){
        assert.equal(async, false);
        this.url = new URL(url, root);
      }
      send(){
        let {pathname, search} = this.url;
        reads.push(pathname+search);
        this.status = 200;
        if (!search){
          this.responseText = 'plain text';
          return;
        }
        assert.equal(search, '?meta');
        let key = pathname.slice('/.lif/'.length);
        if (key.endsWith('/missing.json')){
          this.responseText = JSON.stringify({lfiles: {[key]: {not_exist: true}}});
          return;
        }
        let json = key.endsWith('.json');
        let entry = {meta: {type: json ? 'json' : 'cjs'},
          text: json ? '{"title":"Hello"}' : 'exports.n = 42;'};
        this.responseText = JSON.stringify({lfiles: {[key]: entry}});
      }
    };
    hooks = registerHooks({resolve(spec, context, next){
      if (!spec.startsWith('/.lif/local/apps/'))
        return next(spec, context);
      imports.push(spec);
      return {url: 'data:text/javascript,export default 42', shortCircuit: true};
    }});
  });
  beforeEach(()=>{
    reads = [];
    imports = [];
  });
  after(()=>{
    hooks?.deregister();
    for (let [key, value] of save){
      if (value)
        Object.defineProperty(globalThis, key, value);
      else
        delete globalThis[key];
    }
  });
  it('matches the closest root, replaces lists and keeps relative keys', ()=>{
    boot.filelist_set(root, ['icons/b.svg', 'icons/a.svg', 'icons/sub/c.svg']);
    boot.filelist_set(new URL('../../..', root), ['wrong.svg']);
    let m = meta('ui/view.js');
    let images = m.glob('../icons/*.svg', {eager: true, query: '?url',
      import: 'default'});
    assert.deepEqual(images, {
      '../icons/a.svg': '/.lif/local/apps/src/sheet//icons/a.svg',
      '../icons/b.svg': '/.lif/local/apps/src/sheet//icons/b.svg',
    });
    assert.deepEqual(Object.keys(m.glob(['/icons/**/*.svg', '!/icons/b.svg'])),
      ['/icons/a.svg', '/icons/sub/c.svg']);
    assert.deepEqual(reads, []);
    boot.filelist_set(root, []);
    assert.deepEqual(m.glob('../icons/*.svg'), {});
    assert.throws(()=>boot.filelist_set(root, ['../other.js']), /invalid/);
  });
  it('reports a missing list or missing eager file', ()=>{
    let m = meta('main.js');
    assert.throws(()=>m.glob.call({url: 'http://localhost/unrelated.js'},
      './*.json'), /no file list/);
    boot.filelist_set(root, ['missing.json']);
    assert.throws(()=>m.glob('./*.json', {eager: true}), /missing\.json/);
  });
  it('returns JSON and CommonJS exports synchronously and reuses them', ()=>{
    boot.filelist_set(root, ['messages/en.json', 'count.js']);
    let m = meta('src/lang/index.js');
    let load = ()=>m.glob('../../messages/*.json', {eager: true, import: 'default'});
    assert.deepEqual(load(), {'../../messages/en.json': {title: 'Hello'}});
    assert.deepEqual(load(), load());
    assert.equal(reads.length, 1);
    assert.equal(m.glob('/count.js', {eager: true, import: 'n'})['/count.js'], 42);
  });
  it('reads eager raw files as text', ()=>{
    boot.filelist_set(root, ['views/hello.html']);
    let result = meta('views/ui.js').glob('./*.html', {eager: true, query: '?raw'});
    assert.deepEqual(result, {'./hello.html': {default: 'plain text'}});
    assert.equal(reads.length, 1);
  });
  it('defers imports and preserves the query and selected export', async()=>{
    boot.filelist_set(root, ['samples/one.js', 'rules.js']);
    let m = meta('main.js');
    let samples = m.glob('./samples/*.js', {query: '?raw', import: 'default'});
    let rules = m.glob('./rules.js');
    assert.deepEqual(imports, []);
    assert.equal(await samples['./samples/one.js'](), 42);
    assert.equal((await rules['./rules.js']()).default, 42);
    assert.deepEqual(imports, [
      '/.lif/local/apps/src/sheet//samples/one.js?raw&imp',
      '/.lif/local/apps/src/sheet//rules.js?imp',
    ]);
  });
});
