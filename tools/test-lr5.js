'use strict';
// Запуск из корня репозитория: node tools/test-lr5.js
const assert = require('node:assert/strict');
const NC = require('../js/core');
const L = require('../js/labs');
const G = require('../js/matlab');
const D = require('../js/data');
const db = x => 20 * Math.log10(x);
const close = (x, y, msg) => assert.ok(Math.abs(x - y) < 1e-8, msg + ' (' + x + ' вместо ' + y + ')');
const headroom = { pid: Infinity, id: Infinity, pid6: Infinity, id6: Infinity };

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
  // Минимум задаёт исходную оценку. После подбора по M он может
  // не лежать на средней горизонтали окончательного регулятора.
  close(a.Lmin, exact(a.wmin), msg);
  assert.ok(a.b0 < a.wmin && a.wmin < 100, msg);
  assert.ok(br.at(-3) < a.wmin && a.wmin < br.at(-2), msg);
  if (!a.adjusted) {
    close(level(a.wmin), exact(a.wmin), msg);
    close(br.at(-2), 100, msg);
  }
  close(level(br.at(-3)), a.Lmin + db(a.b0 / br.at(-3)), msg);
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
  const expected = R.lr1.Tm >= 4 * R.lr1.Te ? ['lr1', 'lr2', 'lr3', 'lr5', 'lr6'] : ['lr1', 'lr2', 'lr4', 'lr6'];
  assert.deepEqual(R.labsCase, expected, msg);
  assert.deepEqual(R.labs, expected, msg);
  const files = G.readme(R);
  assert.ok(files.includes('ЛАБОРАТОРНЫЕ РАБОТЫ ' + expected.map(id => id.slice(2)).join(', ') + '.'), msg);
  assert.deepEqual([...new Set(Array.from(files.matchAll(/^  (LR\d)\//gm), m => m[1].toLowerCase()))], expected, msg);
  for (const file of ['lr6_raschet.m', 'lr6_model_pid.m', 'lr6_model_id.m', 'Otchet_LR6_var' + no + '.docx']) {
    assert.ok(files.includes('LR6/' + file), msg);
  }
  if (!expected.includes('lr4')) {
    const speed = list => list.items.find(it => it.k === 'tex' && it.t.startsWith('W_{рс}(z)='));
    assert.ok(speed(R.L6), msg);
    assert.equal(speed(R.L6).t, speed(R.L4).t, msg);
  }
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
  close(1 / T1zh1, z.wx, msg);
  assert.ok(R.lr3.Trc3 > 0 && R.lr3.Trc3 <= R.lr3.Trc2 / P.Nr, msg);
  close(R.lr3.Trc3, R.lr3.Trc2/(P.Nr * R.lr3.trcFactor), msg);
  assert.deepEqual([ap2.wref, ap2.T3, ap1.T4], [1, 0.001, 0.001]);
  assert.ok(ap1.feasible && ap2.feasible && !ap1.manual && !ap2.manual, msg);
  assert.ok(ap2.T1 > ap2.T2 && ap1.T1 > ap1.T2 && ap1.T2 > ap1.T3, msg);
  close(ap2.K / ap2.T1, NC.C.abs(NC.freq(Wrp2x, 1)), msg);
  close(db(ap2.KI/ap2.b0), ap2.Lmin, msg);
  close(db(ap1.K/(ap1.T1*ap1.b0)), ap1.Lmin, msg);
  close(ap1.K, KW * R.lr1.i * R.lr1.Kos / R.lr5.Kdp, msg);
  close(db(NC.C.abs(NC.freq(Wrp1x, 1/ap1.T1))), ap1.L0 - 1.5, msg);
  verifyBode('pid', ap2, Wrp2x, msg);
  verifyBode('id', ap1, Wrp1x, msg);
  const figs = R.L5.items.filter(it => it.k === 'plot').map(it => it.id);
  assert.deepEqual([figs[0], figs[1], figs[5]], ['lr5_zh', 'lr5_bode_pid', 'lr5_bode_id']);
  const matlab = G.lr5(R);
  assert.match(matlab, /wk = Emax_deg\/Wmax_deg/);
  assert.match(matlab, /T4i = 1\/1000;/);
  assert.match(matlab, /T3 = 1\/1000;/);
  assert.match(matlab, /ep_tune\(sys8, KI, 0, b02, Mk\)/);
  assert.match(matlab, /ep_tune\(sys8, Krp1, w1i, b01, Mk\)/);
  assert.match(matlab, /function \[b, r\] = ep_tune/);
  // tfdata может дополнить числитель нулями слева. Если polyder их
  // отбрасывает, A'B и AB' получаются разной длины.
  const tune = G.strip(matlab).split('function [b, r] = ep_tune')[1].split('function a = ep_abs2')[0];
  assert.ok(tune.includes("N = N(:).'; D = D(:).';"), msg);
  assert.ok(tune.includes('p = conv(xA,B) - conv(A,xB);') && tune.includes('x = roots(p(1:end-1));'), msg);
  assert.doesNotMatch(tune, /conv\(polyder\(/);
  assert.match(matlab, /T1zh = KW\/Ke;/);
  assert.ok(G.lr3(R).includes(`trcFactor = ${R.lr3.trcFactor};`), msg);
  assert.match(G.lr3(R), /Trc3 = Trc2\/\(N\*trcFactor\);/);
  assert.doesNotMatch(matlab, /undefined|Infinity/);
  const file6 = G.lr6(R);
  assert.match(file6, /Mfact2 = ep_digital_M\(/);
  assert.match(file6, /Mfact1 = ep_digital_M\(/);
  assert.match(file6, /function Mfact = ep_digital_M/);
  assert.doesNotMatch(file6, /undefined|Infinity/);
  assert.equal(P.T0, 0.001);
  assert.equal(P.M, D.variants[no-1].M);
  assert.ok(D.caps.some(v => v*1e-6 === R.lr1.Cf), msg);
  // Независимая сверка с откликом дискретных матриц в плоскости z.
  const path = NC.series(R.lr3.Wtp, R.lr3.Wdv, NC.tf([R.lr5.Kdp], [R.lr1.i, 0]));
  const pos = NC.c2dzoh(NC.tf2ss(path.num, path.den), P.T0);
  for (const kind of ['pid', 'id']) {
    const digital = kind === 'pid' ? R.lr6.q62 : R.lr6.q61;
    assert.ok(digital.stable && digital.Mfact >= 1 && digital.Mfact <= P.M, msg + ' ЛР6 ' + kind);
    headroom[kind + '6'] = Math.min(headroom[kind + '6'], P.M - digital.Mfact);
    const ss = kind === 'pid' ? R.lr6.ss62 : R.lr6.ss61;
    const { add, div, mul, abs } = NC.C;
    for (const w of NC.logspace(0, 4, 60)) {
      const z = div([1,w*P.T0/2], [1,-w*P.T0/2]);
      const speed = NC.ssEval(R.lr4.ss4,z);
      const drive = div(mul(speed, NC.ssEval(pos,z)), add([1,0],mul(speed, NC.ssEval(R.lr4.Gd,z))));
      const loop = mul(drive, NC.ssEval(ss,z));
      const mag = abs(div(loop,add([1,0],loop)));
      assert.ok(Math.abs(mag - abs(NC.freq(digital.closed,w))) < 1e-6 && mag <= digital.Mfact + 1e-6, msg);
    }
    const r = L.simPos(R, kind, false);
    assert.ok(r.stable && Number.isFinite(r.Mfact) && r.Mfact >= 1, msg + ' ' + kind);
    const scale = (P.deg57 ? 57 : 180 / Math.PI) * 60;
    const err = r.errSteady * scale;
    assert.ok(err > 0 && err <= (kind === 'pid' ? P.dAE : P.dAW), msg);
    if (kind === 'id') close(err, P.dAW / Math.SQRT2, msg);
    close(r.s2.t.at(-1), 4, msg);
    assert.ok(Math.abs(r.errEnd) * scale <= (kind === 'pid' ? P.dAE : P.dAW), msg);
    assert.ok(r.Mfact <= P.M, `${msg} ${kind} M=${r.Mfact} > ${P.M}`);
    headroom[kind] = Math.min(headroom[kind], P.M - r.Mfact);
    const a = kind === 'pid' ? ap2 : ap1;
    close(r.Mfact, a.adjusted ? a.fittedM : a.initialM, msg);
    // Восстанавливаем W по отдельным звеньям. Проверяем, что ни одна
    // частота на независимой сетке не даёт максимум выше найденного.
    for (const w of NC.logspace(-4, 6, 4097)) {
      const t = T => [1, w*T];
      const den = kind === 'pid' ? NC.C.mul([0,w*a.T1],t(a.T3)) : NC.C.mul(t(a.T1),t(a.T4));
      const num = NC.C.mul(t(kind === 'pid' ? a.T1 : a.T3),t(a.T2));
      const reg = NC.C.mul([a.K,0], NC.C.div(num,den));
      const [x,y] = NC.C.mul(reg, NC.freq(R.lr5.Wn5,w));
      const mag = Math.hypot(x,y) / Math.hypot(1+x,y);
      assert.ok(mag <= r.Mfact + 1e-8, msg);
    }
  }
}

const calc = (v, changes) => L.compute(Object.assign(L.fromVariant(v), changes));
// Не скрываем превышения M при ручном выборе параметров.
const base = calc(1, {}), reg = base.lr5.ap1;
const shifted = calc(1, { lr5mode: 'manual', idr: {
  K: reg.K, T1: 10**((reg.L0 - reg.Lmin)/20)/reg.wmin, T2: 1/reg.wmin, T3: .01, T4: .001
} });
const manualSim = L.simPos(shifted, 'id', false);
assert.ok(!manualSim.stable || manualSim.Mfact > shifted.P.M);
assert.match(G.lr5(shifted), /Lmin1, wm1/);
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
for (const no of [1, 26]) {
  const all = calc(no, { allLabs: true });
  assert.deepEqual(all.labsCase, calc(no, {}).labs);
  assert.deepEqual(all.labs, ['lr1', 'lr2', 'lr3', 'lr4', 'lr5', 'lr6']);
}
close(v9.lr5.T1zh1, 24/35, 'Подбор времени');
const forced = calc(9, { T1zh: 2 });
assert.ok(forced.lr5.zone.gap1 < -6 && forced.L5.items.some(x => x.kind === 'warn'));
const manual = calc(9, { lr5mode: 'manual', idr: { K: 33, T1: 1, T2: 0.2, T3: 0.01, T4: 0.0001 } });
assert.equal(manual.lr5.ap1.T4, 0.0001);
assert.deepEqual(manual.lr5.ap2, v9.lr5.ap2);
assert.match(G.lr5(manual), /T4i = 0\.0001;/);
assert.doesNotMatch(G.lr5(manual), /ep_tune\(sys8, Krp1/);
assert.match(G.lr6(v9), /T1zh = KW\/Ke;/);
assert.match(G.lr6(forced), /T1zh = 2;/);
console.log('ЛР5 и ЛР6: проверено 222 варианта, 888 устойчивых контуров. Минимальный запас по M', headroom);
