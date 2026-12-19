// nodejs assert/strict: assert in strict mode (equal is strictEqual,
// deepEqual is deepStrictEqual)
import assert from 'assert';
const strict = assert.strict;
export default strict;
export const {fail, AssertionError, ok, equal, notEqual, deepEqual,
  notDeepEqual, deepStrictEqual, notDeepStrictEqual, strictEqual,
  notStrictEqual, throws, rejects, doesNotThrow, doesNotReject, ifError,
  match, doesNotMatch} = strict;
