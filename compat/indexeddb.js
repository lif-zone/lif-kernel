// LICENSE_CODE JPL compat/indexeddb.js: the indexedDB of a browser, for
// nodejs, over node:sqlite. Set as a global by browser_env.js.
// Not a full indexedDB: only what the kernel uses (lpm_fetch.js, reg.js):
// - indexedDB.open(name, version): upgradeneeded, success, error
// - db.objectStoreNames.contains(), db.createObjectStore(name, {keyPath}),
//   db.deleteObjectStore(), db.close()
// - db.transaction(name).objectStore(name): get(key), put(val),
//   openCursor(IDBKeyRange.lowerBound(key)): the first row only
// A key is an array of strings. A keyPath is an array of field names.
// A db is a file: DIR/NAME.sqlite. A store is a table of it: k, v.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import v8 from 'node:v8';
import {O} from '../util.js';

// a request: its result comes later, by the event success or error
class Request {
  listeners = O();
  addEventListener(type, fn){
    (this.listeners[type] ||= []).push(fn);
  }
  emit(type, event={}){
    event.target = this;
    this['on'+type]?.(event);
    for (let fn of this.listeners[type]||[])
      fn(event);
  }
}
function request(fn){
  let req = new Request();
  setImmediate(async()=>{
    try {
      req.result = await fn(req);
    } catch(err){
      req.error = err;
      return req.emit('error');
    }
    req.emit('success');
  });
  return req;
}

// the order of sqlite of a blob is the order of indexedDB of an array of
// strings: by the first string, then by the next one
function key_enc(key){
  return Buffer.from(key.join('\0'));
}

// a value is kept by v8.serialize(), as the structured clone of indexedDB.
// A Blob that is a field of it: kept as its bytes and its type
const blob_mark = '$idb_blob';
async function val_enc(val){
  val = {...val};
  for (let [k, v] of Object.entries(val)){
    if (v instanceof Blob)
      val[k] = {[blob_mark]: new Uint8Array(await v.arrayBuffer()),
        type: v.type};
  }
  return v8.serialize(val);
}
function val_dec(buf){
  let val = v8.deserialize(buf);
  for (let [k, v] of Object.entries(val)){
    if (v?.[blob_mark])
      val[k] = new Blob([v[blob_mark]], {type: v.type});
  }
  return val;
}

const table = name=>{
  if (!/^\w+$/.test(name))
    throw Error('indexeddb: invalid store name '+name);
  return '"s_'+name+'"';
};

class Store {
  constructor(db, name){
    this.db = db;
    this.name = name;
  }
  row(sql, ...arg){
    let row = this.db.sql.prepare(sql).get(...arg);
    return row && {key: (''+Buffer.from(row.k)).split('\0'),
      value: val_dec(row.v)};
  }
  get(key){
    return request(()=>this.row('select k, v from '+table(this.name)
      +' where k=?', key_enc(key))?.value);
  }
  put(val){
    return request(async()=>{
      let key = this.db.key_path(this.name).map(field=>val[field]);
      this.db.sql.prepare('insert or replace into '+table(this.name)
        +' values(?, ?)').run(key_enc(key), await val_enc(val));
      return key;
    });
  }
  // range: of IDBKeyRange.lowerBound(). The result: the first row of it,
  // with no continue()
  openCursor(range){
    return request(()=>this.row('select k, v from '+table(this.name)
      +' where k>=? order by k limit 1', key_enc(range.lower))||null);
  }
}

class Db {
  constructor(sql){
    this.sql = sql;
    sql.exec('create table if not exists idb_store(name text primary key, '
      +'key_path text)');
    this.objectStoreNames = {contains: name=>!!this.key_path(name)};
  }
  key_path(name){
    let row = this.sql.prepare('select key_path from idb_store where name=?')
      .get(name);
    return row && JSON.parse(row.key_path);
  }
  createObjectStore(name, opt){
    this.sql.exec('create table '+table(name)
      +'(k blob primary key, v blob) without rowid');
    this.sql.prepare('insert into idb_store values(?, ?)')
      .run(name, JSON.stringify(opt.keyPath));
  }
  deleteObjectStore(name){
    this.sql.exec('drop table '+table(name));
    this.sql.prepare('delete from idb_store where name=?').run(name);
  }
  transaction(){
    return {objectStore: name=>new Store(this, name)};
  }
  // versionchange: of another connection, of a browser
  addEventListener(){}
  close(){
    this.sql.close();
  }
}

// dir: where the files of the dbs are
export function indexeddb_open(dir){
  return {open: (name, version=1)=>request(async req=>{
    const {DatabaseSync} = await import('node:sqlite');
    fs.mkdirSync(dir, {recursive: true});
    let db = new Db(new DatabaseSync(path.join(dir, name+'.sqlite')));
    let old = db.sql.prepare('pragma user_version').get().user_version;
    if (old<version){
      req.result = db;
      req.emit('upgradeneeded', {oldVersion: old, newVersion: version});
      db.sql.exec('pragma user_version='+(+version));
    }
    return db;
  })};
}

export const IDBKeyRange = {lowerBound: lower=>({lower})};
export const indexedDB = indexeddb_open(path.join(os.homedir(), '.lif'));
