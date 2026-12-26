/* Короткие программы для отчёта. Входные коэффициенты берём из расчёта
 * текущего варианта, включая ручную настройку. Файлы .m генерирует matlab.js. */
(function (root) {
  'use strict';
  const { m, mvec } = root.LABS || require('./labs');

  // В старых настройках и сохранённых вариантах использовался флажок.
  const mode = v => (v === true || v === 'full') ? 'full' : v === 'short' ? 'short' : 'off';
  const title = {
    lr1: 'Расчёт мощности, передаточного числа и момента двигателя',
    lr2: 'Ошибки и переходная характеристика контура скорости',
    lr3: 'Частотные характеристики разомкнутого контура скорости',
    lr4: 'Цифровой регулятор и частотные характеристики контура',
    lr5: 'Синтез и ЛАЧХ аналоговых регуляторов положения',
    lr6: 'Синтез цифровых регуляторов положения'
  };

  // Запись передаточных функций по образцу на с. 69–70, 87 и 102.
  function block(i, W) {
    return `num${i} = ${mvec(W.num)};
den${i} = ${mvec(W.den)};
sys${i} = tf(num${i}, den${i});`;
  }
  function speed(R) {
    const { Wrc, Wtp, Wdv } = R.lr3;
    return [block(1, Wrc), block(2, Wtp), block(3, Wdv)].join('\n');
  }
  function lr1({ P, lr1: o }) {
    const angle = P.deg57 ? '/57' : '*pi/180';
    return `% Нагрузка и выбранный двигатель ${o.mo.type}
Jn = ${m(P.Jn)}; Mc = ${m(P.Mc)}; eta = ${m(P.eta)};
Wmax = ${m(P.W)}${angle};
Emax = ${m(P.E)}${angle};
Ptr = 2*(Jn*Emax + Mc/eta)*Wmax
Jdv = ${m(o.me.Jd)};
i0 = sqrt((Jn*Emax*eta + Mc)/(Jdv*Emax*eta));${P.roundGear ? '\ni0 = round(i0)' : ''}
Wnom = pi*${m(o.mo.n)}/30;
Mnom = ${m(o.mo.P * 1000)}/Wnom
i = ${m(o.i)};
Mvr = (Jdv + Jn/i^2)*i*Emax + Mc/(i*eta)
Mst = Mc/(i*eta)
ok = Mvr <= 2*Mnom && Mst <= Mnom`;
  }
  function lr2({ P, lr1: o, lr2: b }) {
    return `% Нескорректированный контур скорости
Uz = ${m(P.Uz)}; Mc = ${m(P.Mc)}; eta = ${m(P.eta)};
R = ${m(o.Rr)}; c = ${m(o.c)}; i = ${m(o.i)};
Kdv = ${m(b.Kdv)}; Ktp = ${m(o.Ktp)}; Kos = ${m(o.Kos)};
Te = ${m(o.Te)}; Tm = ${m(o.Tm)};
du_u = Uz/(1 + Ktp*Kos/c)
du_M = R*Kdv*Kos*Mc/(c*i*eta*(1 + Kdv*Ktp*Kos))
du = du_u + du_M
Wtp = tf(Ktp, [${m(o.Ttp)} 1]);
Wdv = tf(1/c, [Te*Tm Tm 1]);
Wos = tf(Kos, [${m(o.Tf)} 1]);
Phi = feedback(Wdv*Wtp, Wos);
G1 = tf(1/R, [Te 1]);
G2 = tf(R/(c*Tm), [1 0]);
Wmc = -feedback(G2, G1*(c + Wtp*Wos))/(i*c*eta);
t = (0:0.0001:2)';
w = step(Uz*Phi, t) + lsim(Wmc, Mc*(t >= 1), t);
plot(t, w); grid on`;
  }
  function lr3(R) {
    return `% Разомкнутый контур скорости
${speed(R)}
${block(4, R.lr3.Wos)}
sys5 = sys1*sys2*sys3*sys4
figure
bode(sys5)
grid on`;
  }
  function lr4(R) {
    return `% Цифровой регулятор скорости
${block(1, R.lr3.Wrc)}
T0 = ${m(R.P.T0)};
fs = 1/T0;
[numd, dend] = bilinear(num1, den1, fs)
[A, B, C, D] = tf2ss(numd, dend)
Wrz = tf(numd, dend, T0);
figure
step(Wrz, 0.05)
grid on
% Разомкнутый контур с экстраполятором нулевого порядка
${block(2, R.lr3.Wtp)}
${block(3, R.lr3.Wdv)}
${block(4, R.lr3.Wos)}
Gs = sys2*sys3*sys4;
Gz = c2d(ss(Gs), T0, 'zoh');
Wz = ss(Wrz)*Gz;
Wv = d2c(Wz, 'tustin');
[Gm, Pm, Wcg, Wcp] = margin(Wv)
Lz = 20*log10(Gm)
figure
margin(Wv)
grid on
figure
nyquist(Wv)
grid on`;
  }
  function lr5(R) {
    const { Wzh2, Wzh1, Kdp, ap2, ap1 } = R.lr5;
    return `% Неизменяемая часть контура положения
${speed(R)}
sys4 = sys1*sys2*sys3;
${block(5, R.lr3.Wos)}
sys6 = feedback(sys4, sys5);
${block(7, { num: [Kdp], den: [R.lr1.i, 0] })}
sys8 = sys6*sys7
% ПИД-регулятор положения, второй порядок астатизма
${block(1, Wzh2)}
Wrp2 = sys1/sys8;
K2 = ${m(ap2.K)};
T = ${mvec([ap2.T1, ap2.T2, ap2.T3])};
n2 = K2*conv([T(1) 1], [T(2) 1]);
Wrp2a = tf(n2, conv([T(1) 0], [T(3) 1]))
figure
bode(Wrp2, Wrp2a)
% ИД-регулятор положения, первый порядок астатизма
${block(1, Wzh1)}
Wrp1 = sys1/sys8;
K1 = ${m(ap1.K)};
T = ${mvec([ap1.T1, ap1.T2, ap1.T3, ap1.T4])};
n1 = K1*conv([T(2) 1], [T(3) 1]);
Wrp1a = tf(n1, conv([T(1) 1], [T(4) 1]))
figure
bode(Wrp1, Wrp1a)`;
  }
  function lr6(R) {
    // Как в примерах 6.1 и 6.2, каждый порядок можно воспроизвести отдельно.
    const digital = nu => `%% Порядок астатизма ${nu}
${block(1, R.lr5['Wzh' + nu])}
Kn = ${m(R.lr6.Kn6)};
Tf = ${m(R.lr1.Tf)};
TS = ${m(R.lr3.TS)};
num2 = Kn*[Tf 1];
den2 = [2*TS^2 2*TS 1 0];
sys2 = tf(num2, den2);
sys3 = sys1/sys2;
Wrp${nu} = minreal(sys3)
[num, den] = tfdata(Wrp${nu}, 'v');
T0 = ${m(R.P.T0)};
fs = 1/T0;
[numd${nu}, dend${nu}] = bilinear(num, den, fs)
Wz${nu} = tf(numd${nu}, dend${nu}, T0)
[A${nu}, B${nu}, C${nu}, D${nu}] = tf2ss(numd${nu}, dend${nu})
Wss${nu} = ss(A${nu}, B${nu}, C${nu}, D${nu}, T0);`;
    return [digital(2), digital(1)].join('\n');
  }
  const generators = { lr1, lr2, lr3, lr4, lr5, lr6 };
  const short = (tab, R) => generators[tab](R);
  function entries(tab, setting, ctx) {
    switch (mode(setting)) {
      case 'short': {
        const code = short(tab, ctx.S.R);
        return [{ title: title[tab], code: ctx.mcode ? ctx.mcode(code, 'matlab') : code }];
      }
      case 'full':
        return ctx.labFiles(tab).filter(f => f.lang === 'matlab')
          .map(f => ({ title: f.path.split('/').pop(), code: f.gen() }));
      default: return [];
    }
  }
  const api = { mode, short, entries };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MATLIST = api;
})(typeof window !== 'undefined' ? window : globalThis);
