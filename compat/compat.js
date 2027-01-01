// LICENSE_CODE JPL node/browser compatibility
import {assert as br_assert} from '../util.js';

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

export const assert = is_node ? (await import('assert')).default : br_assert;

// Shared by boot.js and modules used without the kernel.
export const process = globalThis.process ||= {env: {}, browser: true};
process.nextTick ||= (fn, ...args)=>queueMicrotask(()=>fn(...args));

export const setImmediate = is_node ? globalThis.setImmediate : function(fn, ...args){
  return setTimeout(function(){
    fn(...args);
  }, 0);
};
export const clearImmediate = is_node ? globalThis.clearImmediate : function(id){
  clearTimeout(id);
};

const _exports = {
  setImmediate,
  clearImmediate,
  assert,
  process,
};
export default _exports;
