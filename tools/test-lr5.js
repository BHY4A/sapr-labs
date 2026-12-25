'use strict';
// Запуск из корня репозитория: node tools/test-lr5.js
const assert = require('node:assert/strict');
const NC = require('../js/core');
const L = require('../js/labs');
const G = require('../js/matlab');
const D = require('../js/data');
const db = x => 20 * Math.log10(x);
const close = (x, y, msg) => assert.ok(Math.abs(x - y) < 1e-8, msg + ' (' + x + ' вместо ' + y + ')');
const exceed = { pid: 0, id: 0 };

assert.equal(D.variants.length, 222);
for (const { no } of D.variants) {
  const P = L.fromVariant(no), R = L.compute(P);
  const { KW, Ke, Ta, Tb, T1zh1, wM, zone: z, ap1, ap2, Wrp2x, Wrp1x } = R.lr5;
  const msg = 'Вариант ' + no;
  close(z.wk, P.E / P.W, msg);
  close(z.Lk, db(P.W ** 2 * 60 / (P.E * Math.max(P.dAE, P.dAW))), msg);
  close(z.wx, Ke / KW, msg);
  close(z.L1(z.wc1), 0, msg);
  close(z.L2(z.wc2), 0, msg);
  assert.ok(wM * T1zh1 >= 5 && T1zh1 > Ta && Ta > Tb, msg);
  for (const w of NC.logspace(-4, 5, 400).concat([z.wk, z.wx, 1/T1zh1, 1/Ta, 1/Tb])) {
    const bound = db(Math.min(P.W * 60 / (P.dAW * w), P.E * 60 / (P.dAE * w ** 2)));
    close(z.bound(w), bound, msg);
    assert.ok(Math.min(z.L1(w), z.L2(w)) - bound >= 3, msg + ', ω=' + w);
  }
  close(z.gap1, db(Math.SQRT2), msg);
  close(z.gap2, db(Math.SQRT2), msg);
  assert.deepEqual([ap2.wref, ap2.T2, ap2.T3, ap1.T3, ap1.T4], [1, 0.01, 0.001, 0.01, 0.001]);
  assert.ok(ap2.T1 > ap2.T2 && ap1.T1 > ap1.T2 && ap1.T2 > ap1.T3, msg);
  close(ap2.K / ap2.T1, NC.C.abs(NC.freq(Wrp2x, 1)), msg);
  close(db(ap2.K), ap2.Lmin, msg);
  close(db(ap1.K * ap1.T2 / ap1.T1), ap1.Lmin, msg);
  close(db(NC.C.abs(NC.freq(Wrp1x, 1/ap1.T1))), ap1.L0 - 1.5, msg);
  const figs = R.L5.items.filter(it => it.k === 'plot').map(it => it.id);
  assert.deepEqual([figs[0], figs[1], figs[5]], ['lr5_zh', 'lr5_bode_pid', 'lr5_bode_id']);
  const matlab = G.lr5(R);
  assert.match(matlab, /wk = Emax_deg\/Wmax_deg/);
  assert.match(matlab, /wb1 = \[100 1000\]/);
  assert.match(matlab, /wb2 = \[100 1000\]/);
  assert.doesNotMatch(matlab, /undefined|Infinity/);
  for (const kind of ['pid', 'id']) {
    const r = L.simPos(R, kind, false);
    assert.ok(r.stable && Number.isFinite(r.Mfact) && r.Mfact >= 1, msg + ' ' + kind);
    const scale = (P.deg57 ? 57 : 180 / Math.PI) * 60;
    const err = r.errSteady * scale;
    assert.ok(err > 0 && err <= (kind === 'pid' ? P.dAE : P.dAW), msg);
    if (kind === 'id') close(err, P.dAW / Math.SQRT2, msg);
    if (r.Mfact > P.M) exceed[kind]++;
  }
}

const calc = (v, changes) => L.compute(Object.assign(L.fromVariant(v), changes));
const v1 = calc(1, { Nr: 5 }).lr5;
close(v1.wk, 0.6, 'Частота задания');
close(v1.zone.wx, 6/35, 'Излом границы');
assert.equal(v1.ap1.T4, 0.001);
assert.equal(v1.ap2.T3, 0.001);
const flat = calc(1, { T1zh: 0.2 });
assert.equal(flat.lr5.ap1.T1, flat.lr5.ap1.T2);
assert.ok(flat.L5.items.some(x => x.kind === 'warn' && x.t.includes('нет спада')));
const same = calc(1, { dAW: 35 }).lr5.zone;
close(same.wx, same.wk, 'Равные допуски');
const v9 = calc(9, {});
close(v9.lr5.T1zh1, 24/35, 'Подбор времени');
const forced = calc(9, { T1zh: 2 });
assert.ok(forced.lr5.zone.gap1 < -6 && forced.L5.items.some(x => x.kind === 'warn'));
const manual = calc(9, { lr5mode: 'manual', idr: { K: 33, T1: 1, T2: 0.2, T3: 0.01, T4: 0.0001 } });
assert.equal(manual.lr5.ap1.T4, 0.0001);
assert.deepEqual(manual.lr5.ap2, v9.lr5.ap2);
assert.match(G.lr5(manual), /T4i = 0\.0001;/);
assert.match(G.lr6(v9), /T1zh = min\(max\(/);
assert.match(G.lr6(forced), /T1zh = 2;/);
console.log('ЛР5: проверено 222 варианта, 444 устойчивых контура. M выше заданного:', exceed);
