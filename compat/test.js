// tests of the nodejs modules of compat/.
// nodejs: node compat/test.js
// browser: (await import('/.lif.lif-kernel/compat/test.js')).test()
import querystring from './querystring.js';

const enc = s=>'<'+s+'>', dec = s=>s.toUpperCase();
// [function, arguments, the answer of nodejs (v22)]. 'THROWS': it throws
const querystring_tests = [
  ['stringify', [{a: '1', b: '2'}], 'a=1&b=2'],
  ['stringify', [{q: 'a b c'}], 'q=a%20b%20c'],
  ['stringify', [{a: ['1', '2'], b: 'x'}], 'a=1&a=2&b=x'],
  ['stringify', [{a: [], b: '1'}], 'b=1'],
  ['stringify', [{n: 5, f: 1.5, t: true, f2: false}],
    'n=5&f=1.5&t=true&f2=false'],
  ['stringify', [{a: null, b: undefined, c: ''}], 'a=&b=&c='],
  ['stringify', [{a: NaN, b: Infinity, c: 10n}], 'a=&b=&c=10'],
  ['stringify', [{a: {b: 1}, c: 'x'}], 'a=&c=x'],
  ['stringify', [{a: [1, null, 'x', true, {}]}], 'a=1&a=&a=x&a=true&a='],
  ['stringify', [{'ключ': '€ é'}],
    '%D0%BA%D0%BB%D1%8E%D1%87=%E2%82%AC%20%C3%A9'],
  ['stringify', [{'a&b': 'c=d', 'e f': "g!'()*~-_.", h: '/?#[]@$,;:+'}],
    'a%26b=c%3Dd&e%20f=g!\'()*~-_.&h=%2F%3F%23%5B%5D%40%24%2C%3B%3A%2B'],
  ['stringify', [{}], ''],
  ['stringify', [null], ''],
  ['stringify', ['abc'], ''],
  ['stringify', [5], ''],
  ['stringify', [{a: '1', b: ['2', '3']}, ';', ':'], 'a:1;b:2;b:3'],
  ['stringify', [{a: 'x y', b: '2'}, null, null, {encodeURIComponent: enc}],
    '<a>=<x y>&<b>=<2>'],
  ['parse', ['a=1&b=2'], {a: '1', b: '2'}],
  ['parse', ['a=1&a=2&a=3'], {a: ['1', '2', '3']}],
  ['parse', ['a=b%20c&d=e+f'], {a: 'b c', d: 'e f'}],
  ['parse', ['a'], {a: ''}],
  ['parse', ['a='], {a: ''}],
  ['parse', ['=b'], {'': 'b'}],
  ['parse', ['a&b&c'], {a: '', b: '', c: ''}],
  ['parse', ['a=1&&b=2'], {a: '1', b: '2'}],
  ['parse', ['&a=1&'], {a: '1'}],
  ['parse', ['?a=1'], {'?a': '1'}],
  ['parse', ['a=b=c'], {a: 'b=c'}],
  ['parse', ['a%3Db=c%26d'], {'a=b': 'c&d'}],
  ['parse', ['a=%E2%82%AC'], {a: '€'}],
  ['parse', ['a=%zz&b=%'], {a: '%zz', b: '%'}],
  ['parse', ['a=%E2%82'], {a: '\ufffd'}],
  ['parse', ['%=1'], {'%': '1'}],
  ['parse', [''], {}],
  ['parse', ['a[]=1&a[]=2'], {'a[]': ['1', '2']}],
  ['parse', ['x=1&toString=3'], {x: '1', toString: '3'}],
  ['parse', ['a=+&+=b'], {a: ' ', ' ': 'b'}],
  ['parse', ['a=%2B'], {a: '+'}],
  ['parse', ['a:1;b:2', ';', ':'], {a: '1', b: '2'}],
  ['parse', ['a=1;b=2', ';'], {a: '1', b: '2'}],
  ['parse', ['a=1&b=2&c=3', null, null, {maxKeys: 2}], {a: '1', b: '2'}],
  ['parse', ['a=1&b=2&c=3', null, null, {maxKeys: 0}],
    {a: '1', b: '2', c: '3'}],
  ['parse', ['a=b%20c&d=e+f', null, null, {decodeURIComponent: dec}],
    {A: 'B%20C', D: 'E%20F'}],
  ['parse', [undefined], {}],
  ['parse', [null], {}],
  ['parse', [5], {}],
  ['parse', [{}], {}],
  ['escape', ['abc'], 'abc'],
  ['escape', ['a b'], 'a%20b'],
  ['escape', ['€'], '%E2%82%AC'],
  ['escape', ["!'()*~-_."], '!\'()*~-_.'],
  ['escape', ['/?#&=+%'], '%2F%3F%23%26%3D%2B%25'],
  ['escape', [5], '5'],
  ['escape', [true], 'true'],
  ['escape', [null], 'null'],
  ['escape', [undefined], 'undefined'],
  ['escape', [{a: 1}], '%5Bobject%20Object%5D'],
  ['escape', [['a', 'b']], 'a%2Cb'],
  ['escape', ['\ud800'], 'THROWS'],
  ['unescape', ['abc'], 'abc'],
  ['unescape', ['a%20b'], 'a b'],
  ['unescape', ['a+b'], 'a+b'],
  ['unescape', ['%E2%82%AC'], '€'],
  ['unescape', ['%zz'], '%zz'],
  ['unescape', ['%'], '%'],
  ['unescape', ['%E2%82'], '\ufffd'],
  ['unescape', ['%C3x'], '\ufffdx'],
  ['unescape', ['a%2'], 'a%2'],
  ['unescape', ['100%'], '100%'],
  ['unescape', [''], ''],
  ['unescapeBuffer', ['abc'], [97, 98, 99]],
  ['unescapeBuffer', ['a%20b'], [97, 32, 98]],
  ['unescapeBuffer', ['a+b'], [97, 43, 98]],
  ['unescapeBuffer', ['a+b', true], [97, 32, 98]],
  ['unescapeBuffer', ['%E2%82%AC'], [226, 130, 172]],
  ['unescapeBuffer', ['%zz'], [37, 122, 122]],
  ['unescapeBuffer', ['a%2'], [97, 37, 50]],
  ['unescapeBuffer', [''], []],
];

function answer(mod, fn, args){
  try {
    let v = mod[fn](...args);
    return JSON.stringify(v instanceof Uint8Array ? [...v] : v);
  } catch(err){
    return JSON.stringify('THROWS');
  }
}

// node_mod: the module of nodejs itself, to check the table against it
function test_table(name, tests, mod, node_mod){
  let fail = 0;
  for (let [fn, args, exp] of tests){
    let res = answer(mod, fn, args), _exp = JSON.stringify(exp);
    if (res!=_exp){
      fail++;
      console.error(name+'.'+fn+'('+JSON.stringify(args).slice(1, -1)
        +')\n  exp '+_exp+'\n  got '+res);
    }
    if (node_mod && answer(node_mod, fn, args)!=_exp){
      fail++;
      console.error(name+'.'+fn+'('+JSON.stringify(args).slice(1, -1)
        +') the table is not as nodejs: '+answer(node_mod, fn, args));
    }
  }
  return {name, tests: tests.length, fail};
}

function test_querystring(node_mod){
  let ret = test_table('querystring', querystring_tests, querystring,
    node_mod);
  let t = (name, ok)=>{
    ret.tests++;
    if (ok)
      return;
    ret.fail++;
    console.error('querystring: '+name);
  };
  t('encode is stringify', querystring.encode==querystring.stringify);
  t('decode is parse', querystring.decode==querystring.parse);
  t('parse() result has no prototype',
    Object.getPrototypeOf(querystring.parse('a=1'))===null);
  t('parse() of 1200 names: 1000',
    Object.keys(querystring.parse(Array.from({length: 1200},
    (v, i)=>'k'+i+'=1').join('&'))).length==1000);
  return ret;
}

// in nodejs every table is also checked against the module of nodejs
export async function test(){
  let is_node = !!globalThis.process?.versions?.node;
  let node_mod = name=>is_node ? import('node:'+name) : undefined;
  let all = [
    test_querystring((await node_mod('querystring'))?.default),
  ];
  let fail = 0;
  for (let r of all){
    fail += r.fail;
    console.log(r.name+': '+r.tests+' tests, '+r.fail+' failed');
  }
  return {fail, all};
}

if (import.meta.main){
  let {fail} = await test();
  globalThis.process?.exit(fail ? 1 : 0);
}
