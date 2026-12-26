'use strict';
// node tools/test-listings.js
const assert = require('node:assert/strict');
const L = require('../js/labs');
const G = require('../js/matlab');
const { variants } = require('../js/data');
const { entries, short } = require('../js/listings');

// Сохранённые варианты с флажком продолжают работать. В полные листинги
// не должны повторно попасть программы CoDeSys из основной части отчёта.
const files = [
  { path: 'LR4/lr4_raschet.m', lang: 'matlab', gen: () => 'script' },
  { path: 'LR4/PLC_PRG.st', lang: 'st', gen: () => 'PROGRAM' }
];
for (const key of [true, 'full']) {
  assert.deepEqual(entries('lr4', key, { labFiles: () => files }),
    [{ title: 'lr4_raschet.m', code: 'script' }]);
}
for (const key of [undefined, false, 'off']) assert.deepEqual(entries('lr4', key, {}), []);

// Число командных строк без комментариев. Примеры ЛР3–6 на с. 69–70,
// 81–91, 102–103, 111 и 119–126 практикума.
const sizes = { lr1: 13, lr2: 17, lr3: 16, lr4: 32, lr5: 38, lr6: 36 };
for (const { no } of variants) {
  const R = L.compute(L.fromVariant(no));
  for (const [tab, count] of Object.entries(sizes)) {
    const ctx = { S: { R } };
    const original = entries(tab, 'short', ctx);
    const stripped = entries(tab, 'short', { ...ctx, mcode: G.strip });
    assert.equal(original.length, 1);
    const code = stripped[0].code;
    assert.equal(code, G.strip(original[0].code));
    assert.equal(code.split('\n').length, count, tab + ' № ' + no);
    assert.doesNotMatch(code, /undefined|NaN|\bInf(inity)?\b|ep_\w+\(|add_block\(|save_figs|^%/m);
    if (['lr3', 'lr4', 'lr5'].includes(tab)) {
      assert.ok(code.includes('num1 = ' + L.mvec(R.lr3.Wrc.num)));
    }
    if (tab === 'lr5') {
      assert.ok(code.includes('num7 = [' + L.m(R.lr5.Kdp) + ']'));
      assert.ok(code.includes('den7 = [' + L.m(R.lr1.i) + ' 0]'));
      for (const n of [1, 2]) {
        assert.ok(code.includes('K' + n + ' = ' + L.m(R.lr5['ap' + n].K) + ';'));
        assert.ok(code.includes('bode(Wrp' + n + ', Wrp' + n + 'a)'));
      }
    }
  }
}
const manual = L.compute({ ...L.fromVariant(9), T0: 0.002, lr5mode: 'manual',
  idr: { K: 33, T1: 1, T2: 0.2, T3: 0.01, T4: 0.0001 } });
assert.ok(short('lr5', manual).includes('T = [1 0.2 0.01 0.0001];'));
assert.ok(short('lr6', manual).includes('T0 = 0.002;'));
console.log('Листинги ЛР1–6, вариантов', variants.length);
