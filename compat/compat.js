// LICENSE_CODE JPL node/browser compatibility
import {O} from '../util.js';

export const xerr = function(){ console.log(...arguments); };
xerr.debug = function(){};
xerr.is = function(){ return false; };
xerr.L = {DEBUG: 0};
xerr.is_typeerror = err=>err instanceof TypeError ||
  err instanceof ReferenceError;
xerr.on_exception = function(err){
  if (xerr.is_typeerror(err)){
    console.error(err);
    debugger; // eslint-disable-line no-debugger
  }
  return err;
};

export const is_node = globalThis.process?.versions?.node!==undefined;

export const node = {};
if (is_node)
  node.assert = (await import('assert')).default;

// Shared by boot.js and modules used without the kernel.
export const process = globalThis.process ||= {env: {}, browser: true};
process.nextTick ||= (fn, ...args)=>queueMicrotask(()=>fn(...args));

class AssertionError extends Error {}
export const assert = function(val, msg){
  if (val)
    return;
  if (assert.debugger_break){
    console.error(msg);
    debugger; // eslint-disable-line no-debugger
  }
  throw new AssertionError('assert '+msg);
};
assert.debugger_break = true;

let nextId = 1;
let callbacks = O();
export const setImmediate = is_node ? globalThis.setImmediate : function(fn, ...args){
  if (typeof fn!='function')
    throw new TypeError('setImmediate argument must be a function');
  var id = nextId++;
  callbacks[id] = true; // mark as active
  setTimeout(function(){
    if (!callbacks[id])
      return;
    delete callbacks[id];
    fn(...args);
  }, 0);
  return id;
};
export const clearImmediate = is_node ? globalThis.clearImmediate : function(id){
  if (id)
    delete callbacks[id];
};

const _exports = {
  setImmediate,
  clearImmediate,
  assert,
  process,
};
export default _exports;
