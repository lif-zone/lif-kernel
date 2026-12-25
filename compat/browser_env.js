// LICENSE_CODE JPL browser compat layer for node.js
/*global process*/
let browser_env = process.browser_env ||= {};
import {EventEmitter} from 'events';
import {indexedDB, IDBKeyRange} from './indexeddb.js';
browser_env.EventEmitter = EventEmitter;
// to be imported before a file that uses them (lpm_fetch.js)
globalThis.indexedDB ||= indexedDB;
globalThis.IDBKeyRange ||= IDBKeyRange;
// of a browser, and not of nodejs 22
Uint8Array.prototype.toHex ||= function(){
  return Buffer.from(this.buffer, this.byteOffset, this.byteLength)
    .toString('hex');
};
Uint8Array.fromHex ||= hex=>new Uint8Array(Buffer.from(hex, 'hex'));
export default browser_env;
