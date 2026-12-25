import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {indexeddb_open, IDBKeyRange} from '../compat/indexeddb.js';
import {ewait} from '../util.js';

function wrap(req){
  let wait = ewait();
  req.onsuccess = ()=>wait.return(req.result);
  req.onerror = ()=>wait.throw(req.error);
  return wait;
}

describe('compat/indexeddb', function(){
  let dir, idb, upgrades = [];
  let open = ver=>{
    let req = idb.open('test', ver);
    req.addEventListener('upgradeneeded', event=>{
      upgrades.push([event.oldVersion, event.newVersion]);
      let db = req.result;
      if (db.objectStoreNames.contains('file'))
        db.deleteObjectStore('file');
      db.createObjectStore('file', {keyPath: ['lfile']});
      if (!db.objectStoreNames.contains('commit'))
        db.createObjectStore('commit', {keyPath: ['lmod', 'sha']});
    });
    return wrap(req);
  };
  let store = (db, name)=>db.transaction(name, 'readwrite').objectStore(name);
  before(()=>{
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lif-idb-test-'));
    idb = indexeddb_open(dir);
  });
  after(()=>fs.rmSync(dir, {recursive: true, force: true}));
  it('open: upgrade once, the rows are kept', async()=>{
    let db = await open(1);
    assert.deepEqual(upgrades, [[0, 1]]);
    assert.equal(await wrap(store(db, 'file').get(['a'])), undefined);
    await wrap(store(db, 'file').put({lfile: 'a', n: 1, list: [1, {x: 2}]}));
    await wrap(store(db, 'file').put({lfile: 'a', n: 2, list: [1, {x: 2}]}));
    db.close();
    db = await open(1);
    assert.deepEqual(upgrades, [[0, 1]]);
    assert.deepEqual(await wrap(store(db, 'file').get(['a'])),
      {lfile: 'a', n: 2, list: [1, {x: 2}]});
    db.close();
  });
  it('a Blob in a row', async()=>{
    let db = await open(1);
    let blob = new Blob([new Uint8Array([0, 1, 255]), 'text'],
      {type: 'text/css'});
    await wrap(store(db, 'file').put({lfile: 'b', blob, h: 'x'}));
    let v = await wrap(store(db, 'file').get(['b']));
    assert.ok(v.blob instanceof Blob);
    assert.equal(v.blob.type, 'text/css');
    assert.deepEqual(new Uint8Array(await v.blob.arrayBuffer()),
      new Uint8Array(await blob.arrayBuffer()));
    assert.equal(v.h, 'x');
    db.close();
  });
  it('openCursor(lowerBound): the first row from a key', async()=>{
    let db = await open(1);
    let first = async key=>(await wrap(store(db, 'commit').openCursor(
      IDBKeyRange.lowerBound(key))))?.value;
    for (let [lmod, sha] of [['m', 'abc9'], ['m', 'abd0'], ['ma', 'a'],
      ['l', 'zz']])
    {
      await wrap(store(db, 'commit').put({lmod, sha}));
    }
    assert.deepEqual(await first(['m', 'ab']), {lmod: 'm', sha: 'abc9'});
    assert.deepEqual(await first(['m', 'abd']), {lmod: 'm', sha: 'abd0'});
    assert.deepEqual(await first(['m', 'b']), {lmod: 'ma', sha: 'a'});
    assert.deepEqual(await first(['a']), {lmod: 'l', sha: 'zz'});
    assert.equal(await first(['z']), undefined);
    db.close();
  });
  it('a new version: upgrade again', async()=>{
    let db = await open(2);
    assert.deepEqual(upgrades, [[0, 1], [1, 2]]);
    assert.equal(await wrap(store(db, 'file').get(['a'])), undefined);
    assert.deepEqual(await wrap(store(db, 'commit').get(['l', 'zz'])),
      {lmod: 'l', sha: 'zz'});
    db.close();
  });
  it('an error: a store that does not exist', async()=>{
    let db = await open(2);
    await assert.rejects(async()=>await wrap(store(db, 'none').get(['a'])));
    db.close();
  });
});
