// LICENSE_CODE JPL browser compat layer for node.js
/*global process*/
let browser_env = process.browser_env ||= {};
import './node_fix.js';
import {EventEmitter} from 'events';
import {indexedDB, IDBKeyRange} from './indexeddb.js';
browser_env.EventEmitter = EventEmitter;
// to be imported before a file that uses them (lpm_fetch.js)
globalThis.indexedDB ||= indexedDB;
globalThis.IDBKeyRange ||= IDBKeyRange;
export default browser_env;
