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

// Независимо от отрисовки восстанавливаем уровни по наклонам рисунков 5.2 и 5.9.
// Сверяем с произведением модулей асимптотических множителей регулятора.
const stats = { pid: { error: 0 }, id: { error: 0 } };
function verifyBode(kind, a, sys, msg) {
  const br = L.regBreaks(kind, a);
  const slopes = kind === 'pid' ? [-20, 0, 20, 0] : [0, -20, 0, 20, 0];
  const knots = [br[0] / 10, ...br, br.at(-1) * 10];
  const level = w => L.regAsym(kind, a, w);
  const exact = w => db(NC.C.abs(NC.freq(sys, w)));
  let h = db(a.K) + (kind === 'pid' ? 20 : 0);
  assert.equal(slopes.length, knots.length - 1);
  for (let k = 0; k < slopes.length; k++) {
    const [u, v] = knots.slice(k, k + 2);
    assert.ok(u < v, msg);
    close(level(u), h, msg);
    close(level(Math.sqrt(u*v)), h + slopes[k]*Math.log10(v/u)/2, msg);
    close((level(v) - level(u)) / Math.log10(v/u), slopes[k], msg);
    h += slopes[k]*Math.log10(v/u);
    close(level(v), h, msg);
  }
  assert.ok(br.at(-3) < a.wmin && a.wmin < br.at(-2), msg);
  close(level(a.wmin), exact(a.wmin), msg);
  assert.ok(exact(a.wmin*.999) > a.Lmin && exact(a.wmin*1.001) > a.Lmin, msg);
  const { rise, contact } = L.riseTangent(sys, a);
  assert.ok(a.wmin < rise && rise < contact && contact < br.at(-1), msg);
  close(a.Lmin + db(contact/rise), exact(contact), msg);
  for (const w of NC.logspace(Math.log10(a.wmin), 3, 300)) {
    assert.ok(exact(w) >= a.Lmin + db(w/rise) - 1e-7, msg);
  }
  const sample = NC.logspace(kind === 'pid' ? -1 : -2, 3, 1001).concat(br);
  for (const w of sample) {
    const err = Math.abs(level(w) - exact(w));
    if (err > stats[kind].error) stats[kind] = { error: err, w, msg };
  }
}

// Частоты и ординаты на рис. 5.9 считывались графически.
// По напечатанной на с. 111 ПФ минимум попадает внутрь горизонтали 1.65…100.
const book = NC.tf([5.487e-8,5.279e-5,.01493,1.511,75.74,1961,1.889e4,2.696e4,0],
  [.0003007,.05751,3.758,97.91,843,397.5,0]);
const bookDb = w => db(NC.C.abs(NC.freq(book, w)));
const bookMin = NC.logspace(-2,3,20001).reduce((x,y) => bookDb(x) < bookDb(y) ? x : y);
assert.ok(bookMin > 40.5 && bookMin < 40.7);
assert.ok(Math.abs(bookDb(1.65)-28.7)<0.1 && Math.abs(bookDb(bookMin)-23.47)<0.01);
assert.ok(Math.abs(db(67.608*.344/1.65)-bookDb(bookMin)) < 0.6);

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
  verifyBode('pid', ap2, Wrp2x, msg);
  verifyBode('id', ap1, Wrp1x, msg);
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
// Вариант 44 без округления i. Отдельно проверяем предложенное ω₂ = ωmin.
const base44 = calc(44, { roundGear: false });
const reg = base44.lr5.ap1;
close(1/reg.T1, 0.325145485, 'ω₁');
close(1/reg.T2, 4.375087209, 'ω₂');
close(reg.L0, 38.52836943, 'L₀');
close(reg.Lmin, 15.95018970, 'Lmin');
assert.ok(Math.abs(reg.wmin - 45.61065) < 0.0001);
const suggested = calc(44, { roundGear: false, lr5mode: 'manual', idr: {
  K: reg.K, T1: 10**((reg.L0 - reg.Lmin)/20)/reg.wmin, T2: 1/reg.wmin, T3: .01, T4: .001
} });
const standard = L.simPos(base44, 'id', false), shifted = L.simPos(suggested, 'id', false);
assert.ok(Math.abs(standard.Mfact - 1.16626) < 0.0001 && standard.Mfact < base44.P.M);
assert.ok(Math.abs(shifted.Mfact - 22.2671) < 0.001 && shifted.Mfact > base44.P.M);
assert.ok(standard.info.sigma < 19 && shifted.info.sigma > 96);
assert.match(G.lr5(suggested), /Lmin1, wm1/);
console.log('Максимальные модули расхождений на сетке до 1000 с⁻¹, дБ', stats);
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
