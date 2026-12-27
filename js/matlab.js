/* =====================================================================
 * matlab.js — генерация файлов для MATLAB R2022 (скрипты расчёта на
 * Control System Toolbox и скрипты построения моделей Simulink),
 * а также программ CoDeSys (.st).
 * ===================================================================== */
(function (root) {
  'use strict';
  const LABS = root.LABS || (typeof require !== 'undefined' ? require('./labs.js') : null);
  const m = LABS.m;
  // Для цифровых регуляторов сохраняем исходные double. Округление матрицы
  // A сдвигает полюс интегратора от z = 1 и меняет установившуюся ошибку.
  const mvec = v => '[' + v.join(' ') + ']';
  const mmat = a => '[' + a.map(v => v.join(' ')).join('; ') + ']';

  function header(title, R, noFigs) {
    return `%% ${title}
% Вариант ${R.P.variant}. Файл сформирован веб-утилитой «Электропривод: ЛР 1–6».
% Методика: Погодицкий О.В. и др. «Расчёт и моделирование электроприводов
% с регуляторами различной конфигурации», КГЭУ, 2014.
% Требуется MATLAB R2022 (Control System Toolbox; для bilinear/tf2ss —
% Signal Processing Toolbox, при его отсутствии используются встроенные замены).
clear; clc; close all;
${noFigs ? '' : 'save_figs = true;   % true — сохранять рисунки в PNG (папка figures рядом со скриптом)\n'}`;
  }
  /* сохранение всех окон Figure в PNG: имя файла — <скрипт>_Ris_<этап>_<номер>, как рисунки на сайте */
  const savePng = `
%% Сохранение рисунков в PNG (папка figures)
if save_figs
    d = fileparts(mfilename('fullpath'));   % папка этого скрипта
    if isempty(d), d = pwd; end             % запуск через Run Section
    figdir = fullfile(d, 'figures');
    if ~isfolder(figdir), mkdir(figdir); end
    fl = findobj(0, 'Type', 'figure'); [~, ix] = sort([fl.Number]); fl = fl(ix);
    scr = mfilename; if isempty(scr), scr = 'lr'; end
    for k = 1:numel(fl)
        tk = regexp(get(fl(k), 'Name'), 'Рис\\. (\\d+)\\.(\\d+)', 'tokens', 'once');
        if isempty(tk), nm = sprintf('%s_fig%d', scr, k); else, nm = sprintf('%s_Ris_%s_%s', scr, tk{1}, tk{2}); end
        f = fullfile(figdir, [nm '.png']);
        drawnow;
        try
            exportgraphics(fl(k), f, 'Resolution', 200);   % R2020a и новее
        catch
            set(fl(k), 'PaperPositionMode', 'auto'); print(fl(k), f, '-dpng', '-r200');
        end
        fprintf('Рисунок сохранён: %s\\n', f);
    end
end
`;
  // общий блок параметров (одинаковый во всех скриптах — каждый файл самодостаточен)
  function params(R) {
    const P = R.P, o = R.lr1, l2 = R.lr2, l3 = R.lr3;
    return `
%% Исходные данные (табл. П.8, вариант ${P.variant})
Jn   = ${m(P.Jn)};      % момент инерции нагрузки, кг*м^2
Mc0  = ${m(P.Mc)};      % момент сопротивления нагрузки, Н*м
Wmax_deg = ${m(P.W)};   % макс. угловая скорость нагрузки, град/с
Emax_deg = ${m(P.E)};   % макс. угловое ускорение нагрузки, град/с^2
Mk   = ${m(P.M)};       % показатель колебательности M
eta  = ${m(P.eta)};     % КПД редуктора
dAW  = ${m(P.dAW)};     % ошибка по скорости, угл. мин
dAE  = ${m(P.dAE)};     % ошибка по ускорению, угл. мин
Wmax = Wmax_deg${P.deg57 ? '/57' : '*pi/180'}; % рад/с
Emax = Emax_deg${P.deg57 ? '/57' : '*pi/180'}; % рад/с^2

%% Параметры элементов (ЛР №1)
% Двигатель ${o.mo.type}: ${o.mo.P} кВт, ${o.mo.U} В, ${o.mo.n} об/мин
Unom = ${m(o.mo.U)};  nnom = ${m(o.mo.n)};
R    = ${m(o.Rr)};    % Rя + Rд.п., Ом
c    = ${m(o.c)};     % коэффициент противо-ЭДС, В*с/рад
Kdv  = ${m(l2.Kdv)};  % 1/c
Tm   = ${m(o.Tm)};    % электромеханическая постоянная, с
Te   = ${m(o.Te)};    % электромагнитная постоянная, с
i    = ${m(o.i)};     % передаточное число редуктора
Ktp  = ${m(o.Ktp)};   % коэффициент передачи ТП
Ttp  = ${m(o.Ttp)};   % постоянная времени ТП, с
Kos  = ${m(o.Kos)};   % коэффициент обратной связи по скорости, В*с/рад
Tf   = ${m(o.Tf)};    % постоянная времени фильтра ТГ, с
Kdp  = ${m(o.Kvt)};   % коэффициент передачи ВТ (датчика положения), В/рад
Uz   = ${m(P.Uz)};    % задающее напряжение контура скорости, В
`;
  }
  function regParams(R, withValues = true) {
    const l3 = R.lr3, o = R.lr1;
    const mr = l3.keepPrecision ? String : m;
    let s = withValues ? `
%% Регулятор скорости (ЛР №3, настройка на оптимум по модулю)
${l3.keepPrecision ? '% Сохранена полная точность параметров регулятора скорости для проверки M в ЛР5 и ЛР6.\n' : ''}Trc1 = ${mr(l3.Trc1)}; Trc2 = ${mr(l3.Trc2)}; Trc3 = ${mr(l3.Trc3)};
TS   = ${mr(l3.TS)};   % суммарная малая постоянная времени КС, с
Krc  = ${mr(l3.Krc)};
` : '';
    if (o.caseA) s += `num_rc = [Krc*Trc1*Trc2 (Trc1+Trc2)*Krc Krc];
den_rc = [Trc1*Trc3 Trc1 0];
`;
    else s += `K2 = 2*Ktp*Kdv*Kos*TS;           % Tм < 4Tэ: Tрс1 = Tм, Tрс2 = Tэ
num_rc = [Tm*Te Tm 1];
den_rc = [K2*Trc3 K2 0];
`;
    s += `KMc  = ${m(l3.kMc)};  % R/(i*c^2*eta) — канал момента сопротивления
`;
    return s;
  }
  const fallbacks = `
%% ---- вспомогательные функции (замены bilinear/tf2ss при отсутствии Signal Processing Toolbox)
function [nz, dz] = bilin(n, d, fs)
    if exist('bilinear', 'file')
        [nz, dz] = bilinear(n, d, fs);
    else
        [nz, dz] = tfdata(c2d(tf(n, d), 1/fs, 'tustin'), 'v');
        nz = nz/dz(1); dz = dz/dz(1);
    end
end
function [A, B, C, D] = tf2ss_mat(n, d)
    if exist('tf2ss', 'file')
        [A, B, C, D] = tf2ss(n, d);
    else
        n = n/d(1); d = d/d(1); k = numel(d)-1;
        n = [zeros(1, k+1-numel(n)) n];
        A = [-d(2:end); eye(k-1, k)]; B = [1; zeros(k-1, 1)];
        C = n(2:end) - n(1)*d(2:end); D = n(1);
    end
end
`;
  const plotStyle = `set(groot, 'defaultAxesXGrid', 'on', 'defaultAxesYGrid', 'on', 'defaultLineLineWidth', 1.2);
`;

  /* ---------- разметка графиков: локальные функции MATLAB, дописываются в конец скрипта ---------- */
  const PLOT_HELPERS = {
    ep_digital_M: String.raw`
function Mfact = ep_digital_M(Gv, Gp, Wrc, Wrp, T0)
% Проверяем устойчивость в пространстве состояний. Общий полином по z
% плохо обусловлен вблизи z = 1, поэтому частотные отклики считаем по звеньям.
Phi = feedback(Gp*feedback(Wrc,Gv)*Wrp, 1);
if ~isstable(Phi)
    warning('Цифровой контур положения неустойчив'); Mfact = NaN; return;
end
resp = @(H,w) reshape(freqresp(H,w),1,[]);
plant = @(gp,gv,rc) gp.*rc./(1+gv.*rc);
Wn = @(w) plant(resp(Gp,w),resp(Gv,w),resp(Wrc,w));
loop = @(w) Wn(w).*resp(Wrp,w);
closed = @(L) abs(L./(1+L));
mag = @(w) closed(loop(w));
% От нуля до частоты Найквиста. Из-за интегратора положения |Ф(1)| = 1.
% Добавляем частоты полюсов и уточняем локальные максимумы между узлами.
wp = abs(angle(pole(Phi)))/T0;
w = unique([logspace(-6,log10(pi/T0),1600) wp(wp>0).']);
a = mag(w); Mfact = max([1 a]);
for j = 2:numel(w)-1
    if a(j) >= a(j-1) && a(j) > a(j+1) && a(j) >= Mfact - 1e-4
        [~, neg] = fminbnd(@(v) -mag(v), w(j-1), w(j+1), optimset('TolX',1e-9));
        Mfact = max(Mfact,-neg);
    end
end
end
`,
    ep_quality: String.raw`
function [Mfact, errSteady] = ep_quality(Phi, L, nu, q)
% Максимум |Ф(jω)|/|Ф(0)| и установившаяся ошибка (теорема о конечном значении).
if ~isstable(Phi)
    warning('Замкнутый контур неустойчив'); Mfact = NaN; errSteady = NaN; return;
end
[num, den] = tfdata(Phi, 'v');
s = 1j*logspace(-3,5,4000);
% Уточняем пик между узлами частотной сетки, в том числе при узком резонансе.
[pk, j] = max(abs(polyval(num,s)./polyval(den,s)));
lo = abs(s(max(1,j-1))); hi = abs(s(min(numel(s),j+1)));
[~, neg] = fminbnd(@(w) -abs(polyval(num,1j*w)/polyval(den,1j*w)), lo, hi, optimset('TolX',1e-10));
Mfact = max([1 pk/abs(num(end)/den(end)) -neg/abs(num(end)/den(end))]);
[N, D] = tfdata(L, 'v');
errSteady = q*D(end-nu)/(N(end)+D(end));
end
`,
    ep_floor: String.raw`
function [Lmin, wm] = ep_floor(db, wa, wb)
% Исходный уровень средней горизонтали. Уточняем минимум между узлами.
w = logspace(log10(wa), log10(wb), 1200);
[~, k] = min(db(w));
lo = max(wa, w(k)/1.02); hi = min(wb, w(k)*1.02);
[x, Lmin] = fminbnd(@(x) db(exp(x)), log(lo), log(hi), optimset('TolX', 1e-10));
wm = exp(x);
end
`,
    ep_tune: String.raw`
function [b, r] = ep_tune(Wn, gain, w1, b0, target)
% Подбираем начало средней горизонтали b и начало подъёма r.
% Для ПИД w1 = 0, gain = Kрп/T1. Для ИД сохраняем w1 и gain = Kрп.
% Сначала проверяем исходную пару, затем ближайшие к ней по логарифмам частот.
limit = target - min(0.001, (target-1)*0.02);
[u,v] = ndgrid(-48:36, -48:36);
gridUV = sortrows([u(:).^2 + v(:).^2, u(:), v(:)], [1 2 3]);
bs = b0 * 2 .^ (gridUV(:,2)/12); rs = 100 * 2 .^ (gridUV(:,3)/12);
ok = gridUV(:,1) == 0 | (bs > w1 & rs > 1.1*bs & rs < 1000);
bs = bs(ok); rs = rs(ok);
[N,D] = tfdata(Wn, 'v');
N = N(:).'; D = D(:).';
if w1 == 0, pole1 = [1 0]; else, pole1 = [1/w1 1]; end
N = gain*N; D = conv(D, conv(pole1, [0.001 1]));
% Общая часть разомкнутого контура. Два нуля зависят от b и r.
s = 1j*logspace(-3,5,241);
G = polyval(N,s)./polyval(D,s);
for first = 1:128:numel(bs)
    idx = first:min(first+127,numel(bs));
    % Отбрасываем пары, нарушающие ограничение уже на частотной сетке.
    L = G.*(1+s./bs(idx)).*(1+s./rs(idx));
    keep = all(abs(L) <= limit*abs(1+L), 2);
    for k = reshape(idx(keep),1,[])
        num = conv(N,conv([1/bs(k) 1],[1/rs(k) 1]));
        den = D; den(end-numel(num)+1:end) = den(end-numel(num)+1:end) + num;
        if any(real(roots(den)) >= 0), continue; end
        % Находим все экстремумы |Ф(jw)|^2 = A(x)/B(x) при x = w^2.
        % Включаем w = 0. Так учитываются и узкие пики между узлами.
        A = ep_abs2(num); B = ep_abs2(den);
        % x*A' и x*B' сохраняют все позиции, включая ведущие нули.
        % Длины свёрток равны. Общий множитель x убираем перед roots.
        xA = A.*(numel(A)-1:-1:0); xB = B.*(numel(B)-1:-1:0);
        p = conv(xA,B) - conv(A,xB);
        x = roots(p(1:end-1));
        x = real(x(real(x)>0 & abs(imag(x)) < 1e-7*max(1,abs(real(x)))));
        z = 1j*sqrt([0; x(:)]);
        peak = max(abs(polyval(num,z)./polyval(den,z)))/abs(num(end)/den(end));
        if peak <= limit
            b = bs(k); r = rs(k);
            return
        end
    end
end
b = b0; r = 100;
warning('Пары частот с требуемым запасом по M не найдено. Оставлена исходная аппроксимация.');
end

function a = ep_abs2(p)
% Коэффициенты |p(jw)|^2 в порядке убывания степеней w^2.
q = p.*(1j.^(numel(p)-1:-1:0));
a = real(conv(q,conj(q))); a = a(1:2:end);
end
`,
    ep_asym: String.raw`
function ep_asym(Wx, K, T, nu, wref, wm)
% Изломы задают асимптоты. Квадраты отмечают отсчёты на точной ЛАЧХ.
wb = 1./T; wp = [wref wb(1:end-1)];
if nu == 2
    wlo = min([0.1 0.8*wref wb(1)/2]);
    nm = {'\omega', '\omega_1', '\omega_2'};
    ha = {'left', 'right', 'right'};  va = {'bottom', 'top', 'bottom'};
else
    wlo = min([0.008 0.8*wref wb(1)/2]);
    nm = {'\omega', '\omega_1', '\omega_2', '\omega_3'};
    ha = {'left', 'right', 'left', 'right'};  va = {'bottom', 'top', 'bottom', 'bottom'};
end
whi = max([2*wref 1.35*wb(end) 1.1*wm]);
w = unique([logspace(log10(wlo), log10(whi), 700) wb wp wm]);
db = @(v) reshape(20*log10(abs(squeeze(freqresp(Wx, v)))), 1, []);
mx = @(x) max(1, x);
if nu == 2
    A = @(v) 20*log10(K*mx(v*T(1)).*mx(v*T(2))./(v*T(1).*mx(v*T(3))));
else
    A = @(v) 20*log10(K*mx(v*T(2)).*mx(v*T(3))./(mx(v*T(1)).*mx(v*T(4))));
end
L = db(w); knots = [wlo wb whi]; La = A(knots);
hExact = semilogx(w, L, 'b', 'LineWidth', 1.3); hold on; grid on;
hAsym = semilogx(knots, La, 'k', 'LineWidth', 1);
yhi = max([L La db(wref)+7])+3; floorL = min([L La]);
ylo = floorL - max(10, 0.21*(yhi-floorL));
xlim([wlo whi]); ylim([ylo yhi]);
fprintf('      ω, с^-1   L точн., дБ   L асимпт., дБ\n');
for v = wb
    fprintf('%13.6g %12.6g %14.6g\n', v, db(v), A(v));
end
fprintf('Минимум кривой: ω = %.6g, L = %.6g дБ, ломаная = %.6g дБ\n', wm, db(wm), A(wm));
if nu == 1 && wb(2) > wb(1)
    fprintf('На спаде: %.6g - 20 lg(%.6g / %.6g) = %.6g дБ\n', ...
        A(wb(1)), wb(2), wb(1), A(wb(1))-20*log10(wb(2)/wb(1)));
end
if all(abs(log(wp/wm)) > 1e-4) && wb(1) ~= wb(2)
    % После уточнения по M ломаная может оказаться ниже минимума кривой.
    ym = floorL - 0.045*(yhi-ylo);
    semilogx([wm wm], [db(wm) ym], 'k-', 'LineWidth', 0.6);
    text(wm, ym, sprintf('\\omega_{min} = %.4g с^{-1}\nL = %.2f дБ', wm, db(wm)), ...
        'HorizontalAlignment','center','VerticalAlignment','top','FontSize',9, ...
        'BackgroundColor',[1 1 1],'EdgeColor',[0.7 0.7 0.7]);
end
for k = 1:numel(wp)
    if nu == 1 && wb(1) == wb(2) && (k == 2 || k == 3), continue; end
    Lp = db(wp(k));
    if k > 1
        semilogx([wp(k) wp(k)], [Lp A(wp(k))], 'k:', 'LineWidth', 0.8);
    end
    semilogx(wp(k), Lp, 'ks', 'MarkerFaceColor', 'k', 'MarkerSize', 5);
    dy = 2; if strcmp(va{k}, 'top'), dy = -2; end
    dx = 1.15; if nu == 2 && k == 2, dx = 2.3; end
    if nu == 2 && k == 3
        % При близких сопряжениях оставляем подпись над обеими линиями.
        left = wp(k)/3.5;
        dy = 2 + max([Lp db(left) A(left) A(wp(k))]) - Lp;
    end
    if nu == 1 && k == 4
        ha{k} = 'center'; dx = 1;
        dy = max(8, db(wp(3))-Lp+9);
    end
    if strcmp(ha{k}, 'right'), dx = 1/dx; end
    text(wp(k)*dx, Lp + dy, sprintf('%s = %.4g с^{-1}\nL = %.2f дБ', nm{k}, wp(k), Lp), ...
        'HorizontalAlignment', ha{k}, 'VerticalAlignment', va{k}, 'FontSize', 9, ...
        'BackgroundColor', [1 1 0.93], 'EdgeColor', [0.7 0.7 0.7]);
end
xlabel('\omega, с^{-1}'); ylabel('L(\omega), дБ');
legend([hExact hAsym], 'точная W_{рп}', 'асимптоты', 'Location', 'northoutside', 'Orientation', 'horizontal');
hold off;
end
`,
    ep_step: String.raw`
function ep_step(t, y, yu)
% установившееся значение, зона 5 %, перерегулирование, время регулирования
t = t(:); y = y(:); hold on;
yline(yu, '-');  yline(1.05*yu, '--');  yline(0.95*yu, '--');
[ym, km] = max(y);
if ym > yu
    plot(t(km), ym, 'ko', 'MarkerFaceColor', 'k');
    text(t(km), ym, sprintf('  \\sigma = %.1f %%', (ym - yu)/yu*100), 'VerticalAlignment', 'bottom');
end
k = find(abs(y - yu) > 0.05*abs(yu), 1, 'last');
if ~isempty(k) && k < numel(t)
    xline(t(k), ':');
    text(t(k), 0.5*yu, sprintf('  t_p = %.3g с', t(k)));
end
ylim([min(0, min(y)) 1.15*max(ym, 1.05*yu)]); hold off;
end
`,
    ep_dist: String.raw`
function ep_dist(t, y)
% наибольший провал и время восстановления (до 5 % от провала)
t = t(:); y = y(:); hold on;
[~, km] = max(abs(y));
plot(t(km), y(km), 'ko', 'MarkerFaceColor', 'k');
text(t(km), y(km), sprintf('  \\Delta_{max} = %.3g при t = %.3g с', y(km), t(km)));
k = find(abs(y) > 0.05*abs(y(km)), 1, 'last');
if ~isempty(k) && k < numel(t)
    xline(t(k), ':');
    text(t(k), 0.5*y(km), sprintf('  t_в = %.3g с', t(k)));
end
hold off;
end
`,
    ep_end: String.raw`
function ep_end(t, e, lim)
% значение в конце интервала и (если задана) допустимая ошибка, рад
t = t(:); e = e(:); hold on;
plot(t(end), e(end), 'ko', 'MarkerFaceColor', 'k');
text(t(end), e(end), sprintf('%.3g рад  ', e(end)), 'HorizontalAlignment', 'right', 'VerticalAlignment', 'bottom');
if nargin > 2
    yline(lim, 'r--', sprintf('допуск %.3g рад', lim));
    ylim([min(0, min(e)) 1.2*max(lim, max(e))]);
end
hold off;
end
`,
    ep_load: String.raw`
function ep_load(t, y, t1)
% значения до наброса момента и в конце
t = t(:); y = y(:); hold on;
k = find(t < t1, 1, 'last');
xline(t1, ':', 'наброс M_c');
plot(t([k end]), y([k end]), 'ko', 'MarkerFaceColor', 'k');
text(t(k), y(k), sprintf('%.4g  ', y(k)), 'HorizontalAlignment', 'right', 'VerticalAlignment', 'bottom');
text(t(end), y(end), sprintf('%.4g  ', y(end)), 'HorizontalAlignment', 'right', 'VerticalAlignment', 'bottom');
hold off;
end
`,
    ep_nyq: String.raw`
function ep_nyq(sys)
% АФЧХ с единичной окружностью, точкой (-1; j0) и точками запасов
[~, ~, wpi, wc] = margin(sys);
w = logspace(0, 5, 3000);
H = squeeze(freqresp(sys, w));
a = linspace(0, 2*pi, 200);
h1 = plot(real(H), imag(H), 'LineWidth', 1.5); hold on; grid on;
h2 = plot(cos(a), sin(a), 'k:');
h3 = plot(-1, 0, 'r+', 'MarkerSize', 10, 'LineWidth', 1.5);
for wk = [wc wpi]
    if isfinite(wk)
        z = squeeze(freqresp(sys, wk));
        plot(real(z), imag(z), 'ko', 'MarkerFaceColor', 'k');
        text(real(z), imag(z), sprintf('  \\omega = %.4g', wk));
    end
end
axis([-1.6 0.6 -5 1.5]); xlabel('Re W'); ylabel('Im W');
legend([h1 h2 h3], 'W(j\omega), \omega > 0', '|W| = 1', '(-1; j0)', 'Location', 'southeast'); hold off;
end
`
  };
  function withHelpers(code) {
    return code + Object.keys(PLOT_HELPERS).filter(k => code.includes(k + '(')).map(k => PLOT_HELPERS[k]).join('');
  }

  /* ---------------- ЛР1 ---------------- */
  function lr1(R) {
    const P = R.P, o = R.lr1;
    const rp = expr => P.roundManual ? 'ep_round(' + expr + ')' : expr;
    return header('ЛР №1. Выбор и расчёт элементов электропривода', R, true) + `
Jn = ${m(P.Jn)}; Mc0 = ${m(P.Mc)}; eta = ${m(P.eta)};
Wmax = ${m(P.W)}${P.deg57 ? '/57' : '*pi/180'};  Emax = ${m(P.E)}${P.deg57 ? '/57' : '*pi/180'};

%% 1. Требуемая мощность
Ptr = 2*(Jn*Emax + Mc0/eta)*Wmax;            % Вт
fprintf('Ptr = %.4g Вт\\n', Ptr);

%% 2. Выбранный двигатель (табл. П.1): ${o.mo.type}
Pnom = ${m(o.mo.P * 1000)}; Unom = ${m(o.mo.U)}; nnom = ${m(o.mo.n)}; etan = ${m(o.mo.eta / 100)};
Ra = ${m(o.mo.Ra)}; Rdp = ${m(o.mo.Rdp)}; La = ${m(o.mo.La / 1000)}; Jdv = ${m(o.mo.J * 1e-4)};

%% 3. Оптимальное передаточное число редуктора
i0 = sqrt((Jn*Emax*eta + Mc0)/(Jdv*Emax*eta));
fprintf('i0 = %.4g\\n', i0);
%% 4. Номинальный момент
Wnom = pi*nnom/30;  Mnom = Pnom/Wnom;
fprintf('Wnom = %.4g рад/с, Mnom = %.4g Н*м\\n', Wnom, Mnom);
%% 5. Проверка по скорости
i = ${m(o.i)};   % принятое передаточное число${o.me.speedOk ? ' (i = i0)' : ' (i1 = Wnom/Wmax — требование по скорости при i0 не выполняется)'}
fprintf('i0*Wmax = %.4g рад/с, Wnom = %.4g рад/с\\n', ${P.roundGear ? 'round(i0)' : 'i0'}*Wmax, Wnom);
%% 6–7. Требуемый момент и проверки
Mvr = (Jdv + Jn/i^2)*i*Emax + Mc0/(i*eta);
fprintf('Mvr = %.4g Н*м, Mvr/Mnom = %.3g (<=2), Mc0/(i*eta) = %.4g Н*м (<= Mnom)\\n', Mvr, Mvr/Mnom, Mc0/(i*eta));
%% 8–11. Ток, противо-ЭДС, постоянные времени
Inom = Pnom/(Unom*etan);  R = Ra + Rdp;
c  = ${rp('(Unom - Inom*R)/Wnom')};
Tm = ${rp('(Jdv + Jn/i^2)*R/c^2')};
fprintf('Inom = %.4g А, R = %.4g Ом, c = %.4g В*с/рад, Tm = %.4g с\\n', Inom, R, c, Tm);

%% Тиристорный преобразователь
f = ${m(P.f)}; m = ${m(P.mph)}; p = ${m(P.p)}; gam = ${m(P.gamma)}*pi/180; k = 1;
U2l = sqrt(3)*Unom;  Idgr = ${m(P.kId)}*Inom;
Ld1 = 1/(2*pi*f)*(0.126*U2l/Idgr*sin(gam) - 2*${m(P.xa)});
Udnm = Unom*2*cos(gam)/(k^2*p^2-1)*sqrt(1 + k^2*p^2*tan(gam)^2);
Ld2 = 100*Udnm/(sqrt(2)*k*p*2*pi*f*${m(P.p1)}*Inom);
fprintf('Ld1 = %.4g Гн, Ld2 = %.4g Гн, Lя = %.4g Гн\\n', Ld1, Ld2, La);
Lch = ${m(o.Lch)};   % индуктивность выбранного дросселя${o.choke ? ' (' + o.choke.name + (o.nCh > 1 ? ' x' + o.nCh : '') + ')' : ' (не требуется)'}
Te = ${rp('(La + Lch)/R')};
fprintf('Te = %.4g с;  Tm >= 4Te ? %d\\n', Te, Tm >= 4*Te);
Imax = ${m(P.KI)}*${m(P.Kv)}*Inom;
fprintf('Imax = %.4g А -> тиристор ${o.thy.name} (%g А, %g В)\\n', Imax, ${o.thy.I}, ${o.thy.U});
tau = ${rp('1/(2*pi*f)')};  Tt = ${rp('1/(2*pi*f*m)')};  Ttp = ${rp('tau + Tt')};  Ktp = Unom/${m(P.dUw)};
fprintf('tau = %.4g с, Tt = %.4g с, Ttp = %.4g с, Ktp = %.4g\\n', tau, Tt, Ttp, Ktp);
Wtp = tf(Ktp, [Ttp 1])

%% Тахогенератор ${o.tg.name}
Cu = ${m(o.tg.Cu)}*1e-3*60/(2*pi);  Wtg = pi*${m(o.tg.n)}/30;  Km = Wtg/Wnom;
Kos_calc = ${m(P.Uos)}/Wnom;  Kos = ${m(o.Kos)};   % принятое значение
Kd = Kos/(Cu*Km);
Rd1 = ${m(P.Rd1)};  Rd2 = Kd*Rd1/(1-Kd);
fprintf('Cu = %.4g В*с/рад, Km = %.4g, Kos = %.4g, Kd = %.4g, Rd2 = %.4g Ом\\n', Cu, Km, Kos, Kd, Rd2);
${Number.isFinite(o.Rd2n) && Number.isFinite(o.Cf) ? `Rd2n = ${m(o.Rd2n)};   % табл. П.5
Cf0 = ${m(o.Cf0 ?? o.Cf)};   % номинал по предварительной постоянной времени
Cf = ${m(o.Cf)};   % принятый номинал по табл. П.6
if Cf ~= Cf0
    fprintf('Для выполнения требования по M в ЛР5 и ЛР6 номинал изменён с %.5g до %.5g мкФ\\n', 1e6*Cf0, 1e6*Cf);
end
Tf_calc = Rd1*Rd2n/(Rd1+Rd2n)*Cf;` : `Tf_calc = ${m(P.Tf0)};   % при Kд >= 1 задано исходное значение`}
Tf = ${m(o.Tf)};   % принято для расчёта последующих работ
fprintf('Tf по расчёту = %.10g с, принято Tf = %.10g с\\n', Tf_calc, Tf);
Wos = tf(Kos, [Tf 1])

%% Вращающийся трансформатор ${o.vt.name}
amax = ${m(P.alphaMax)}${P.deg57 ? '/57' : '*pi/180'};  Kvt = ${rp(m(P.Ua) + '/amax')};
fprintf('Kvt = %.4g В/рад\\n', Kvt);
${P.roundManual ? `
% Округление промежуточных параметров, как в выбранной методике.
function y = ep_round(x)
    y = round(x*1000)/1000;
    if y == 0
        y = round(x, 3, 'significant');
    end
end
` : ''}
`;
  }

  /* ---------------- ЛР2 ---------------- */
  function lr2(R) {
    const o = R.lr1;
    return header('ЛР №2. Нескорректированный контур скорости — расчёт ошибок', R) + params(R) + `
%% Установившиеся ошибки (2.1), (2.2)
du_u = Uz/(1 + Ktp*Kos/c);
du_M = R*Kdv*Kos*Mc0/(c*i*eta*(Kdv*Ktp*Kos + 1));
fprintf('du_u = %.4g В, du_M = %.4g В, du = %.4g В\\n', du_u, du_M, du_u + du_M);

%% Передаточные функции
Wdv = tf(1/c, [Te*Tm Tm 1]);
Wtp = tf(Ktp, [Ttp 1]);
Wos = tf(Kos, [Tf 1]);
W   = Wdv*Wtp*Wos                    % разомкнутый контур
Phi = feedback(Wdv*Wtp, Wos)         % Ω(s)/Uз(s)
pole(Phi)

%% Переходный процесс по заданию (Control System Toolbox)
${plotStyle}t = (0:1e-4:2)';
u = Uz*ones(size(t));
w_u = lsim(Phi, u, t);
% ПФ по моменту для схемы рис. 2.1: Ω/Mc = -(1/(i*c*eta))*G2/(1 + G2*G1*(c + Wtp*Wos))
G1 = tf(1/R, [Te 1]);  G2 = tf(R/(c*Tm), [1 0]);
Wmc = -(1/(i*c*eta))*feedback(G2, G1*(c + Wtp*Wos));
mc = Mc0*(t >= 1);
w = w_u + lsim(Wmc, mc, t);
e = Uz - lsim(Wos, w, t);                        % сигнал рассогласования (блок Display)
k1 = find(t >= 0.99, 1);
fprintf('Моделирование: du_u = %.4g В, du = %.4g В, du_Mc = %.4g В\\n', e(k1), e(end), e(end) - e(k1));
figure('Name', 'Рис. 2.1. Угловая скорость Ωдв(t)'); plot(t, w); xlabel('t, c'); ylabel('\\Omega_{дв}, рад/с'); ep_load(t, w, 1);
title('Нескорректированный контур скорости (Mc приложен при t = 1 c)');
figure('Name', 'Рис. 2.2. Сигнал рассогласования Δu(t)'); plot(t, e); xlabel('t, c'); ylabel('\\Deltau, В'); ep_load(t, e, 1);
title('Сигнал рассогласования (блок Display)');
S = stepinfo(w_u(t<1), t(t<1), 'SettlingTimeThreshold', 0.05);
fprintf('Перерегулирование %.2f %%, время переходного процесса %.3f с\\n', S.Overshoot, S.SettlingTime);
fprintf('Ωуст (без нагрузки) = %.4g рад/с, после наброса Mc = %.4g рад/с\\n', w_u(end), w(end));

% Модель Simulink (рис. 2.15/2.17) строится скриптом lr2_model.m
` + savePng;
  }

  /* ---------- построитель моделей Simulink ---------- */
  const MODELREG = [];
  function Model(name) { this.name = name; this.b = []; this.l = []; MODELREG.push(this); }
  Model.prototype.add = function (nm, lib, col, row, params, opt) {
    opt = opt || {};
    const w = opt.w || 70, h = opt.h || 36;
    const x = 30 + col * 120, y = 40 + row * 90;
    this.b.push({ nm, lib, pos: [x, y, x + w, y + h], params: params || {}, opt });
    return this;
  };
  Model.prototype.ln = function (src, dst) { this.l.push([src, dst]); return this; };
  Model.prototype.code = function () {
    let s = `mdl = '${this.name}_sim';   % имя модели не должно совпадать с именем скрипта
if bdIsLoaded(mdl), close_system(mdl, 0); end
if exist([mdl '.slx'], 'file'), delete([mdl '.slx']); end
new_system(mdl); open_system(mdl);
`;
    for (const b of this.b) {
      const pr = Object.entries(b.params).map(([k, v]) => `, '${k}', ${typeof v === 'string' ? v : "'" + v + "'"}`).join('');
      const orient = b.opt.left ? `, 'Orientation', 'left'` : '';
      s += `add_block('${b.lib}', [mdl '/${b.nm}'], 'Position', [${b.pos.join(' ')}]${orient}${pr});\n`;
    }
    for (const [a, c] of this.l) s += `add_line(mdl, '${a}', '${c}', 'autorouting', 'on');\n`;
    return s;
  };
  const LIB = {
    step: 'simulink/Sources/Step', clock: 'simulink/Sources/Clock', tf: 'simulink/Continuous/Transfer Fcn',
    gain: 'simulink/Math Operations/Gain', sum: 'simulink/Math Operations/Sum', prod: 'simulink/Math Operations/Product',
    scope: 'simulink/Sinks/Scope', disp: 'simulink/Sinks/Display', tows: 'simulink/Sinks/To Workspace',
    dss: 'simulink/Discrete/Discrete State-Space', zoh: 'simulink/Discrete/Zero-Order Hold'
  };
  const toWs = v => ({ VariableName: `'${v}'`, SaveFormat: `'Structure With Time'`, MaxDataPoints: `'inf'` });

  /* модель Simulink из той же схемы, что нарисована на сайте (diagrams.js): имена, параметры,
   * взаимное расположение и связи блоков совпадают; блоки To Workspace — только в модели */
  const DGM = () => root.DIAG || (typeof require !== 'undefined' ? require('./diagrams.js') : null);
  const KPOS = 1.5;
  function fromScheme(name, d) {
    const md = new Model(name), k = KPOS;
    let x0 = Infinity, y0 = Infinity;
    for (const id of d.order) { const p = d.pos(id); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); }
    const P = (v, ax) => Math.round((v - (ax ? y0 : x0)) * k) + 30;
    for (const id of d.order) {
      const b = d.b[id]; if (!b.lib) continue;
      const [l, t, r, bt] = d.pos(id);
      const params = { ...b.mp };
      if (b.lib === LIB.dss) {
        // Сохраняем ту же точность при передаче матриц в блок Simulink.
        for (const key of ['A', 'B', 'C', 'D']) params[key] = params[key].replace(/,\s*\d+\)$/, ', 17)');
      }
      md.b.push({ nm: id, lib: b.lib, pos: [P(l), P(t, 1), P(r), P(bt, 1)], params, opt: { left: !!b.o.flip } });
    }
    for (const L of d.lines) if (!L.free) md.ln(L.src + '/' + L.sk, L.dst + '/' + L.dk);
    const used = {};
    for (const x of d.extra || []) {
      const [, , r, bt] = d.pos(x.src), n = used[x.src] = (used[x.src] || 0) + 1;
      md.b.push({ nm: x.id, lib: x.lib, pos: [P(r) + 20, P(bt, 1) + 15 + 45 * (n - 1), P(r) + 110, P(bt, 1) + 45 + 45 * (n - 1)], params: x.mp, opt: {} });
      md.ln(x.src + '/' + x.sk, x.id + '/1');
    }
    return md;
  }

  function simRun(vars, stop) {
    return `set_param(mdl, 'StopTime', '${stop}', 'Solver', 'ode45', 'MaxStep', '1e-3', 'RelTol', '1e-6');
save_system(mdl);
`;
  }

  /* ---------------- модель ЛР2 ---------------- */
  function lr2model(R) {
    const md = fromScheme('lr2_model', DGM().lr2(R));
    return header('ЛР №2. Модель Simulink нескорректированного контура скорости (рис. 2.1)', R) + params(R) + `
%% Построение модели
` + md.code() + simRun(null, 2) + `
out = sim(mdl);
w = out.get('w_lr2');  e = out.get('e_lr2');
t = w.time; W = w.signals.values; E = e.signals.values;
k1 = find(t >= 0.99, 1);
fprintf('Ошибка по заданию   du_u  = %.4g В (Display до наброса Mc)\\n', E(k1));
fprintf('Суммарная ошибка    du    = %.4g В (Display в конце)\\n', E(end));
fprintf('Моментная ошибка    du_Mc = %.4g В\\n', E(end) - E(k1));
fprintf('Ωуст = %.4g рад/с -> %.4g рад/с после наброса Mc\\n', W(k1), W(end));
${plotStyle}figure('Name', 'Рис. 2.1. Угловая скорость Ωдв(t)'); plot(t, W); xlabel('t, c'); ylabel('\\Omega_{дв}, рад/с'); ep_load(t, W, 1);
title('Зависимость угловой скорости от времени (рис. 2.16/2.18)');
figure('Name', 'Рис. 2.2. Сигнал рассогласования Δu(t)'); plot(t, E); xlabel('t, c'); ylabel('\\Deltau, В'); ep_load(t, E, 1);
title('Сигнал рассогласования (блок Display)');
` + savePng;
  }

  /* ---------------- ЛР3 ---------------- */
  function lr3(R) {
    const o = R.lr1, l3 = R.lr3;
    const roundReg = R.P.roundManual && !l3.keepPrecision;
    let s = header('ЛР №3. Оптимизация контура скорости (ПИД-регулятор, ОМ)', R) + params(R) + `
%% Расчёт параметров регулятора скорости
`;
    if (o.caseA) s += `% Tм >= 4Tэ
Trc1 = 2*Te/(1 - sqrt(1 - 4*Te/Tm));
Trc2 = 2*Te/(1 + sqrt(1 - 4*Te/Tm));
`; else s += `% Tм < 4Tэ — комплексные нули: Tрс1 = Tм, Tрс2 = Tэ
Trc1 = Tm;  Trc2 = Te;
`;
    if (l3.keepPrecision) s += '% Для выполнения требования по M в ЛР5 и ЛР6 сохраняем Trc1, Trc2 и Krc без округления.\n';
    if (roundReg && o.caseA) s += `% Округление до трёх значащих цифр, как при расчёте регулятора скорости.
Trc1 = str2double(sprintf('%.3g', Trc1)); Trc2 = str2double(sprintf('%.3g', Trc2));
`;
    s += `% По условию на с. 63 Trc3 <= Trc2/N. Коэффициент выбран при проверке M в ЛР5 и ЛР6.
N = ${m(R.P.Nr)}; trcFactor = ${m(l3.trcFactor || 1)};
Trc3 = Trc2/(N*trcFactor);
TS   = Ttp + Tf + Trc3;
Krc  = Trc1/(2*Ktp*Kdv*Kos*TS);
${roundReg ? "Krc = str2double(sprintf('%.3g', Krc));\n" : ''}fprintf('Trc1 = %.10g c, Trc2 = %.10g c, Trc3 = %.10g c, TS = %.10g c, Krc = %.10g\\n', Trc1, Trc2, Trc3, TS, Krc);
` + regParams(R, false) + `
%% ЛЧХ разомкнутого контура скорости (как в методичке: sys1..sys5)
sys1 = tf(num_rc, den_rc);          % W_рс(s)
sys2 = tf(Ktp, [Ttp 1]);            % W_тп(s)
sys3 = tf(Kdv, [Te*Tm Tm 1]);       % W_дв(s)
sys4 = tf(Kos, [Tf 1]);             % W_ос(s)
sys5 = sys1*sys2*sys3*sys4          % W_кс(s)
${plotStyle}figure('Name', 'Рис. 3.1. ЛАЧХ и ЛФЧХ разомкнутого контура скорости'); margin(sys5); grid on;
[Gm, Pm, Wcg, Wcp] = margin(sys5);
fprintf('Запас по амплитуде %.3g дБ (w = %.4g), запас по фазе %.3g град (wc = %.4g)\\n', 20*log10(Gm), Wcg, Pm, Wcp);

%% Переходные характеристики (CST)
Phi = feedback(sys1*sys2*sys3, sys4);           % Ω/Uкс
figure('Name', 'Рис. 3.2. Ω(t) по сигналу задания'); [y_, t_] = step(Uz*Phi, 0.5); plot(t_, y_); grid on; xlabel('t, c'); ylabel('\\Omega(t), рад/с'); ep_step(t_, y_, dcgain(Uz*Phi));
S = stepinfo(Uz*Phi, 'SettlingTimeThreshold', 0.05);
fprintf('sigma = %.2f %%, t_н (по 4.7TΣ) = %.4g c\\n', S.Overshoot, 4.7*TS);
% по моменту сопротивления: Mc0 = -${m(R.P.Mc)} Н*м, Uкс = 0
Wd  = tf(KMc*[Te 1], [0.1*Te 1]);
Wmc = -Wd*feedback(tf(1, [Te*Tm Tm 1]), sys1*sys2*Kdv*sys4);   % Ω/Mc
figure('Name', 'Рис. 3.3. Ω(t) по моменту сопротивления'); [y_, t_] = step(-Mc0*Wmc, 1); plot(t_, y_); grid on; xlabel('t, c'); ylabel('\\Omega(t), рад/с'); ep_dist(t_, y_);
`;
    if (o.caseA && l3.rc && l3.rc.R1 > 0) {
      const rc = l3.rc;
      s += `
%% RC-элементы ПИД-регулятора (рис. 3.9)
C2 = ${m(rc.C2)}; C1 = ${m(rc.C1)};          % Ф (табл. П.6)
R3 = Trc1/C2;  R2 = Trc2/C1;
R2n = ${m(rc.R2)}; R3n = ${m(rc.R3)};  % номиналы E192
R1 = (R3n - R2n*Krc)/Krc;              % по номиналам R2, R3 — чтобы Kрс сохранился
fprintf('R3 = %.4g Ом, R2 = %.4g Ом, R1 = %.4g Ом\\n', R3, R2, R1);
R1n = ${m(rc.R1)};
fprintf('Krc по номиналам = %.4g\\n', R3n/(R1n+R2n));
`;
    }
    return s + savePng;
  }
  function lr3model(R) {
    const md = fromScheme('lr3_model', DGM().speedChain(R, false));
    return header('ЛР №3. Модель Simulink контура скорости с аналоговым регулятором (рис. 3.10)', R) + params(R) + regParams(R) + `
Uz_step = Uz; Mc_step = 0;
` + md.code() + simRun(null, 0.5) + `
${plotStyle}% 1) по сигналу задания
set_param([mdl '/Step'], 'After', num2str(Uz));  set_param([mdl '/Step1'], 'After', '0');
out = sim(mdl, 'StopTime', '0.5');  w = out.get('w_lr3');
t1 = w.time; W1 = w.signals.values;
Wust = W1(end); [Wm, km] = max(W1);
sigma = (Wm - Wust)/Wust*100;  tn = t1(find(W1 >= Wust, 1));
fprintf('Ωmax = %.4g, Ωуст = %.4g рад/с, sigma = %.2f %%, t_н = %.4g c (4.7TΣ = %.4g c)\\n', Wm, Wust, sigma, tn, 4.7*${m(R.lr3.TS)});
figure('Name', 'Рис. 3.2. Ω(t) по сигналу задания (модель)'); plot(t1, W1); xlabel('t, c'); ylabel('\\Omega(t), рад/с'); title('По сигналу задания'); ep_step(t1, W1, W1(end));
% 2) по моменту сопротивления (Uкс = 0, Mc0 = -${m(R.P.Mc)})
set_param([mdl '/Step'], 'After', '0');  set_param([mdl '/Step1'], 'After', num2str(-Mc0));
out = sim(mdl, 'StopTime', '1');  w = out.get('w_lr3');
figure('Name', 'Рис. 3.3. Ω(t) по моменту сопротивления (модель)'); plot(w.time, w.signals.values); xlabel('t, c'); ylabel('\\Omega(t), рад/с'); title('По моменту сопротивления'); ep_dist(w.time, w.signals.values);
set_param([mdl '/Step'], 'After', num2str(Uz));  set_param([mdl '/Step1'], 'After', '0');
save_system(mdl);
` + savePng;
  }

  /* ---------------- ЛР4 ---------------- */
  function lr4(R) {
    const l4 = R.lr4, P = R.P;
    return header('ЛР №4. Цифровой регулятор скорости', R) + params(R) + regParams(R) + `
T0 = ${m(P.T0)};  fs = 1/T0;

%% Дискретная аппроксимация регулятора (формула трапеций)
num = num_rc;  den = den_rc;
[numd, dend] = bilin(num, den, fs)
% ожидаемый результат: numd = ${mvec(l4.bz.num)}
%                      dend = ${mvec(l4.bz.den)}

%% Уравнения состояния цифрового регулятора (tf2ss)
[A, B, C, D] = tf2ss_mat(numd, dend)

%% ЛПЧХ разомкнутого цифрового контура скорости
Gs  = tf(Ktp, [Ttp 1]) * tf(Kdv, [Te*Tm Tm 1]) * tf(Kos, [Tf 1]);
Gz  = c2d(Gs, T0, 'zoh');            % непрерывная часть с экстраполятором нулевого порядка
Wrz = tf(numd, dend, T0);            % цифровой регулятор W_рс(z)
Wz  = Wrz*Gz                         % W_кс(z)
Wv  = d2c(Wz, 'tustin');             % υ-преобразование -> абсолютная псевдочастота
${plotStyle}figure('Name', 'Рис. 4.2. ЛПЧХ разомкнутого цифрового контура скорости'); margin(Wv); grid on;
[Gm, Pm, Wcg, Wcp] = margin(Wv);
fprintf('Lз = %.3g дБ (ωπ = %.4g), θз = %.3g град (ωс = %.4g)\\n', 20*log10(Gm), Wcg, Pm, Wcp);
figure('Name', 'Рис. 4.3. АФЧХ (псевдочастотная)'); ep_nyq(Wv); title('АФЧХ (псевдочастотная)');

%% Вариант методички (рис. 4.13): bilinear всей разомкнутой ПФ W_кс(s)
% sys5 = tf(num_rc, den_rc)*tf(Ktp,[Ttp 1])*tf(Kdv,[Te*Tm Tm 1])*tf(Kos,[Tf 1]);
% [n5, d5] = tfdata(sys5, 'v');  [nd, dd] = bilinear(n5, d5, fs);
% syms a b; a = (1+b)/(1-b);   % υ-подстановка (требуется Symbolic Math Toolbox)
% Wb = simplify(poly2sym(nd, a)/poly2sym(dd, a));

%% Переходная характеристика цифрового регулятора (рис. 4.16)
figure('Name', 'Рис. 4.1. Переходная характеристика цифрового регулятора'); step(Wrz, 0.05); grid on; title('Реакция W_{рс}(z) на единичный скачок');

%% Рабочая программа для CoDeSys — см. файл PLC_PRG.st
` + savePng + fallbacks;
  }
  function lr4model(R) {
    const md = fromScheme('lr4_model', DGM().speedChain(R, true));
    const ss = R.lr4.ss4;
    return header('ЛР №4. Модель Simulink контура скорости с цифровым регулятором (рис. 4.7)', R) + params(R) + regParams(R) + `
T0 = ${m(R.P.T0)};
A_rc = ${mmat(ss.A)};
B_rc = ${mmat(ss.B)};
C_rc = ${mmat(ss.C)};
D_rc = ${mmat(ss.D)};
Uz_step = Uz; Mc_step = 0;
% квантователь, как на рис. 4.7: Switch пропускает сигнал ошибки в моменты импульсов Pulse Generator (период T0)
` + md.code() + simRun(null, 0.5) + `
${plotStyle}out = sim(mdl, 'StopTime', '0.5');  w = out.get('w_lr4');
t1 = w.time; W1 = w.signals.values;
Wust = W1(end); Wm = max(W1); sigma = (Wm - Wust)/Wust*100; tn = t1(find(W1 >= Wust, 1));
fprintf('Ωmax = %.4g, Ωуст = %.4g рад/с, sigma = %.2f %%, t_н = %.4g c\\n', Wm, Wust, sigma, tn);
figure('Name', 'Рис. 4.4. Ω(t) по сигналу задания (цифровой РС)'); plot(t1, W1); xlabel('t, c'); ylabel('\\Omega(t), рад/с'); title('По сигналу задания (цифровой РС)'); ep_step(t1, W1, W1(end));
set_param([mdl '/Step'], 'After', '0');  set_param([mdl '/Step1'], 'After', num2str(-Mc0));
out = sim(mdl, 'StopTime', '1');  w = out.get('w_lr4');
figure('Name', 'Рис. 4.5. Ω(t) по моменту сопротивления (цифровой РС)'); plot(w.time, w.signals.values); xlabel('t, c'); ylabel('\\Omega(t), рад/с'); title('По моменту сопротивления'); ep_dist(w.time, w.signals.values);
set_param([mdl '/Step'], 'After', num2str(Uz));  set_param([mdl '/Step1'], 'After', '0');
save_system(mdl);
` + savePng;
  }

  /* ---------------- ЛР5 ---------------- */
  function desiredTime(R) {
    const t = R.P.T1zh;
    if (t !== 'auto' && t !== '' && t != null) return `T1zh = ${m(R.lr5.T1zh1)};   % задано вручную`;
    return `% В (5.8) при w*T1zh >> 1 коэффициент участка -40 дБ/дек равен KW/T1zh.
% Приравниваем его к Ke из (5.6), чтобы совместить эти участки желаемых ЛАЧХ.
T1zh = KW/Ke;
if wM*T1zh < 5, warning('Проверьте разнос частот по (5.9)'); end`;
  }

  function lr5(R) {
    const l5 = R.lr5, P = R.P;
    const a2 = l5.ap2, a1 = l5.ap1;
    const pid = a2.manual ? `% Введённые вручную параметры
Krp2 = ${m(a2.K)}; T1 = ${m(a2.T1)}; T2 = ${m(a2.T2)}; T3 = ${m(a2.T3)};` : `% Пример 5.1, с. 104. Первая асимптота через точку при 1 с^(-1), (5.15).
KI = 10^(db2(1)/20);
% Исходная горизонталь проходит через минимум ЛАЧХ. Уточняем частоты по M.
b02 = KI/10^(Lmin2/20);
[w12, w22] = ep_tune(sys8, KI, 0, b02, Mk);
Krp2 = KI/w12;
T1 = 1/w12; T2 = 1/w22; T3 = 1/1000;`;
    const id = a1.manual ? `% Введённые вручную параметры
Krp1 = ${m(a1.K)}; T1i = ${m(a1.T1)}; T2i = ${m(a1.T2)}; T3i = ${m(a1.T3)}; T4i = ${m(a1.T4)};` : `% Пример 5.2, с. 112. Ориентир первого отсчёта на рис. 5.9: 36.6 - 35.1 = 1.5 дБ.
Krp1 = KW*i*Kos/Kdp; L0 = 20*log10(Krp1);
drop = max(0, min(1.5, (L0-Lmin1)/2));
lo = min(wref1, 0.001/T1zh); hi = wm1;
for k = 1:60
    v = sqrt(lo*hi);
    if db1(v) > L0-drop, lo = v; else, hi = v; end
end
% Начальную горизонталь и первый излом сохраняем при уточнении по M.
if drop == 0
    warning('Нет спада относительно начального уровня. Проверьте T1ж.');
    w1i = min(1/T1zh, 100); w2i = w1i; w3i = 100;
else
    w1i = sqrt(lo*hi); b01 = w1i*Krp1/10^(Lmin1/20);
    [w2i, w3i] = ep_tune(sys8, Krp1, w1i, b01, Mk);
end
T1i = 1/w1i; T2i = 1/w2i; T3i = 1/w3i; T4i = 1/1000;`;
    return header('ЛР №5. Синтез аналогового регулятора положения (графоаналитический метод)', R) + params(R) + regParams(R) + `
%% Желаемые ЛАЧХ
Ke = sqrt(2)*Emax_deg*60/dAE;   KW = sqrt(2)*Wmax_deg*60/dAW;   w0 = sqrt(Ke);
Ta = 1/w0*sqrt(Mk/(Mk-1));      Tb = sqrt(Mk*(Mk-1))/(w0*(Mk+1));
h = (Mk+1)/(Mk-1);  wM = 1/(Tb*sqrt(h));
fprintf('Ke = %.5g, KW = %.5g, w0 = %.4g, Ta = %.4g c, Tb = %.4g c, wм = %.4g\\n', Ke, KW, w0, Ta, Tb, wM);
T0 = ${m(P.T0)};
${desiredTime(R)}

%% Неизменяемая часть: Wн(s) = Фкс(s)*Kдп/(i*s)  (как в примере 5.1)
sys1 = tf(num_rc, den_rc);  sys2 = tf(Ktp, [Ttp 1]);  sys3 = tf(Kdv, [Te*Tm Tm 1]);
sys4 = sys1*sys2*sys3;
sys5 = tf(Kos, [Tf 1]);
sys6 = feedback(sys4, sys5);
sys7 = tf(Kdp, [i 0]);
sys8 = sys6*sys7                    % W_н(s)

${plotStyle}%% Рис. 5.1. Запретная область и желаемые асимптотические ЛАЧХ
% Частота задания по с. 97 и излом границы при двух разных допусках.
wk = Emax_deg/Wmax_deg; wx = Ke/KW;
mx = @(x) max(1, x);
Lj2 = @(v) 20*log10(Ke*mx(v*Ta)./(v.^2.*mx(v*Tb)));
Lj1 = @(v) 20*log10(KW*mx(v*Ta)./(v.*mx(v*T1zh).*mx(v*Tb)));
Lb = @(v) 20*log10(min(KW./v, Ke./v.^2)/sqrt(2));
Lk = Lb(wk); nodes = [wx 1/T1zh 1/Ta 1/Tb];
gap1 = min(Lj1(nodes)-Lb(nodes)); gap2 = min(Lj2(nodes)-Lb(nodes));
fprintf('Aк: ω = %.5g с^-1, L = %.5g дБ. Излом границы: %.5g с^-1\\n', wk, Lk, wx);
fprintf('T1ж = %.6g с, запас ν=1: %.5g дБ, ν=2: %.5g дБ\\n', T1zh, gap1, gap2);
if min(gap1,gap2) < 3, warning('Запас над границей меньше 3 дБ'); end
% Частоты среза по фактическим пересечениям с осью.
wc1 = exp(fzero(@(x) Lj1(exp(x)), log([min(KW,1/T1zh)*1e-3 max(KW,1/Tb)*1e3])));
wc2 = Ke*Ta;
wlo = min([wk wx 1/T1zh])/10; whi = max([KW 1/Tb wc1 wc2])*2;
wv = unique([logspace(log10(wlo), log10(whi), 280) nodes wk wc1 wc2]);
wz = wv(Lb(wv) > -30 | wv == wk | wv == wx);
ytop = max(Lj2(wlo), Lj1(wlo)) + 8;
figure('Name', 'Рис. 5.1. Запретная область и желаемые ЛАЧХ', 'Position', [100 100 960 540]);
h1 = semilogx(wv, Lj2(wv), 'b', 'LineWidth', 1.5); hold on; grid on;
h2 = semilogx(wv, Lj1(wv), '--', 'Color', [0.85 0.33 0.1], 'LineWidth', 1.5);
h3 = semilogx(wz, Lb(wz), 'r', 'LineWidth', 1.2);
for v = wz(1:4:end)
    semilogx([v v/1.18], [Lb(v) Lb(v)-5], 'r', 'LineWidth', 0.7);
end
semilogx([wlo wk wk], [Lk Lk 0], 'k--', 'LineWidth', 0.7);
semilogx([wlo KW], [Lj1(wlo) 0], ':', 'Color', [0.85 0.33 0.1]);
semilogx([wlo w0], [Lj2(wlo) 0], 'b:');
wg = 2*wlo;
semilogx([wg wg], [Lb(wg) Lj1(wg)], 'k', 'LineWidth', 2);
text(wg*1.1, Lj1(wg)+3, '3 дБ');
semilogx([wlo whi], [0 0], 'k', 'LineWidth', 0.7);
px = [wk 1/T1zh 1/Ta 1/Tb w0 wc2 KW];
py = [Lk Lj1(1/T1zh) Lj2(1/Ta) Lj2(1/Tb) 0 0 0];
pn = {'A_{к}', '\\omega_1', '\\omega_2', '\\omega_3', '\\omega_0', '\\omega_{c2}', 'K_{\\Omega}'};
dx = [0 0 0.025 0.02 -0.02 -0.02 0]; dy = [-0.11 0.10 0.09 -0.09 -0.08 0.08 0.08];
if abs(log10(wc1/wc2)) < 1e-8
    pn{6} = '\\omega_c';
else
    px(end+1) = wc1; py(end+1) = 0; pn{end+1} = '\\omega_{c1}';
    dx(end+1) = 0.01; dy(end+1) = 0.15;
end
if abs(log10(wx/wk)) > 1e-8
    px(end+1) = wx; py(end+1) = Lb(wx); pn{end+1} = '\\omega_{\\times}';
    dx(end+1) = -0.035; dy(end+1) = -0.06;
    if wx > wk, dx(1) = -0.025; dx(end) = 0.015; dy(end) = -0.09; end
end
semilogx(px, py, 'ko', 'MarkerFaceColor', 'k', 'MarkerSize', 4);
for k = 1:numel(px)
    tx = px(k)*(whi/wlo)^dx(k); ty = py(k) + dy(k)*(ytop+40);
    semilogx([px(k) tx], [py(k) ty], 'k', 'LineWidth', 0.6);
    text(tx, ty, pn{k}, 'HorizontalAlignment', 'center', 'BackgroundColor', 'w');
end
text(wlo*2, -24, 'Запретная область', 'Color', 'r');
xlim([wlo whi]); ylim([-40 ytop]);
xlabel('\\omega, с^{-1}'); ylabel('L(\\omega), дБ');
legend([h1 h2 h3], 'L_{ж}, \\nu = 2', 'L_{ж}, \\nu = 1', 'Граница запретной области', 'Location', 'northeast');
hold off;

%% ===== ν = 2: ПИД-регулятор положения =====
Wzh2 = tf([Ke*Ta Ke], [Tb 1 0 0])
Wrp2 = Wzh2/sys8                    % точная ПФ регулятора
db2 = @(v) reshape(20*log10(abs(squeeze(freqresp(Wrp2,v)))),1,[]);
[Lmin2, wm2] = ep_floor(db2, 1, 1000);
${pid}
fprintf('ν=2: K = %.8g, частоты сопряжения (с^-1) = %.6g, %.6g, %.6g\\n', Krp2, 1/T1, 1/T2, 1/T3);
Wrp2a = tf(Krp2*conv([T1 1], [T2 1]), conv([T1 0], [T3 1]))
figure('Name', 'Рис. 5.2. ЛАЧХ регулятора положения, ν = 2', 'Position', [100 100 960 540]); ep_asym(Wrp2, Krp2, [T1 T2 T3], 2, ${m(a2.wref)}, wm2);
title('ЛАЧХ регулятора положения, ν = 2');
L2 = Wrp2a*sys8;  Phi2 = feedback(L2, 1);
[Mfact2, errSteady2] = ep_quality(Phi2, L2, 2, Emax);
fprintf('Показатель колебательности M: %.5g, задано %.5g\\n', Mfact2, Mk);
fprintf('Установившаяся ошибка: %.5g рад = %.4g угл. мин\\n', errSteady2, errSteady2*${P.deg57 ? '57' : '180/pi'}*60);
figure('Name', 'Рис. 5.3. α(t), ν = 2'); [y_, t_] = step(Phi2, 4); plot(t_, y_); grid on; xlabel('t, c'); ylabel('\\alpha(t), рад'); ep_step(t_, y_, 1); title('Переходная характеристика по заданию, ν = 2');
S2 = stepinfo(Phi2, 'SettlingTimeThreshold', 0.05); fprintf('ν=2: sigma = %.1f %%, tп (5 %%) = %.3g c\\n', S2.Overshoot, S2.SettlingTime);
t = (0:1e-3:4)';
e2 = lsim(feedback(1, L2), Emax*t.^2/2, t);
fprintf('ν=2: ошибка в 4 с при Emax*t^2/2: %.4g рад = %.3g угл.мин (треб. <= %g)\\n', e2(end), e2(end)*${P.deg57 ? '57' : '180/pi'}*60, dAE);
figure('Name', 'Рис. 5.4. Ошибка при εmax·t²/2'); plot(t, e2); xlabel('t, c'); ylabel('\\Delta\\alpha, рад'); title('Ошибка при квадратично возрастающем задании'); ep_end(t, e2, dAE/60/${P.deg57 ? '57' : '(180/pi)'});
[GmA, PmA] = margin(L2); fprintf('ν=2: Lз = %.3g дБ, θз = %.3g град\\n', 20*log10(GmA), PmA);

%% ===== ν = 1: интегро-дифференцирующий регулятор =====
Wzh1 = tf([KW*Ta KW], conv(conv([T1zh 1], [Tb 1]), [1 0]))

Wrp1 = Wzh1/sys8
wref1 = min(0.01, 0.1/T1zh);
db1 = @(v) reshape(20*log10(abs(squeeze(freqresp(Wrp1,v)))),1,[]);
[Lmin1, wm1] = ep_floor(db1, wref1, 1000);
${id}
fprintf('ν=1: K = %.8g, частоты сопряжения (с^-1) = %.6g, %.6g, %.6g, %.6g\\n', Krp1, 1/T1i, 1/T2i, 1/T3i, 1/T4i);
Wrp1a = tf(Krp1*conv([T2i 1], [T3i 1]), conv([T1i 1], [T4i 1]))
figure('Name', 'Рис. 5.6. ЛАЧХ регулятора положения, ν = 1', 'Position', [100 100 960 540]); ep_asym(Wrp1, Krp1, [T1i T2i T3i T4i], 1, wref1, wm1);
title('ЛАЧХ регулятора положения, ν = 1');
L1 = Wrp1a*sys8;  Phi1 = feedback(L1, 1);
[Mfact1, errSteady1] = ep_quality(Phi1, L1, 1, Wmax);
fprintf('Показатель колебательности M: %.5g, задано %.5g\\n', Mfact1, Mk);
fprintf('Установившаяся ошибка: %.5g рад = %.4g угл. мин\\n', errSteady1, errSteady1*${P.deg57 ? '57' : '180/pi'}*60);
figure('Name', 'Рис. 5.7. α(t), ν = 1'); [y_, t_] = step(Phi1, 4); plot(t_, y_); grid on; xlabel('t, c'); ylabel('\\alpha(t), рад'); ep_step(t_, y_, 1); title('Переходная характеристика по заданию, ν = 1');
S1 = stepinfo(Phi1, 'SettlingTimeThreshold', 0.05); fprintf('ν=1: sigma = %.1f %%, tп (5 %%) = %.3g c\\n', S1.Overshoot, S1.SettlingTime);
e1 = lsim(feedback(1, L1), Wmax*t, t);
fprintf('ν=1: ошибка в 4 с при Wmax*t: %.4g рад = %.3g угл.мин (треб. <= %g)\\n', e1(end), e1(end)*${P.deg57 ? '57' : '180/pi'}*60, dAW);
figure('Name', 'Рис. 5.8. Ошибка при Ωmax·t'); plot(t, e1); xlabel('t, c'); ylabel('\\Delta\\alpha, рад'); title('Ошибка при линейно возрастающем задании'); ep_end(t, e1, dAW/60/${P.deg57 ? '57' : '(180/pi)'});

% Полные модели Simulink (рис. 5.5 и 5.10) — скрипты lr5_model_pid.m и lr5_model_id.m
` + savePng;
  }
  function posModel(R, kind, digital) {
    return fromScheme((digital ? 'lr6' : 'lr5') + '_model_' + kind, DGM().pos(R, kind, digital));
  }
  function lr5model(R, kind) {
    const P = R.P, a = kind === 'pid' ? R.lr5.ap2 : R.lr5.ap1;
    const md = posModel(R, kind, false);
    const nu = kind === 'pid' ? 2 : 1;
    const inGain = kind === 'pid' ? 'Emax/2' : 'Wmax';
    const mcGain = kind === 'pid' ? 'Mc0/2' : 'Mc0';
    const regp = kind === 'pid' ? `Krp = ${m(a.K)}; T1 = ${m(a.T1)}; T2 = ${m(a.T2)}; T3 = ${m(a.T3)};   % ПИД-регулятор положения` :
      `Krp = ${m(a.K)}; T1 = ${m(a.T1)}; T2 = ${m(a.T2)}; T3 = ${m(a.T3)}; T4 = ${m(a.T4)};   % интегро-дифференцирующий регулятор`;
    return header(`ЛР №5. Модель Simulink следящего ЭП, ν = ${nu} (рис. ${kind === 'pid' ? '5.5' : '5.10'})`, R) + params(R) + regParams(R) + `
${regp}
` + md.code() + simRun(null, 4) + runsPos(kind, inGain, mcGain, 'ЛР5', R.P);
  }
  function runsPos(kind, inGain, mcGain, tag, P) {
    const nu = kind === 'pid' ? 2 : 1;
    // ν = 2: εmax·t²/2 = Ramp(t)·Ramp1((εmax/2)·t), Mc0·t²/2 = Ramp2·Ramp3; ν = 1: Ωmax·t = Ramp, Mc0·t = Ramp1
    const rIn = kind === 'pid' ? 'Ramp1' : 'Ramp', rMc = kind === 'pid' ? 'Ramp3' : 'Ramp1';
    const lr = tag === 'ЛР5' ? 5 : 6, f0 = lr === 5 ? (nu === 2 ? 3 : 7) : (nu === 2 ? 1 : 4);
    return `
${plotStyle}% 1) ступенчатое задание αз = 1 рад
set_param([mdl '/Step'], 'After', '1'); set_param([mdl '/${rIn}'], 'Slope', '0'); set_param([mdl '/${rMc}'], 'Slope', '0');
out = sim(mdl, 'StopTime', '4'); a = out.get('a_pos');
t = a.time; A = a.signals.values;
[Am, km] = max(A); sigma = (Am - 1)*100;
ts = t(find(abs(A - 1) > 0.05, 1, 'last'));
fprintf('${tag}, ν=${nu}: sigma = %.1f %%, время регулирования (5%%) = %.3g c\\n', sigma, ts);
figure('Name', 'Рис. ${lr}.${f0}. α(t), ν = ${nu}'); plot(t, A); xlabel('t, c'); ylabel('\\alpha(t), рад'); title('Переходная характеристика по задающему воздействию'); ep_step(t, A, 1);
% 2) ${kind === 'pid' ? 'квадратично возрастающее задание εmax*t^2/2' : 'линейно возрастающее задание Ωmax*t'}
set_param([mdl '/Step'], 'After', '0'); set_param([mdl '/${rIn}'], 'Slope', num2str(${inGain}, 10));
out = sim(mdl, 'StopTime', '4'); e = out.get('e_pos');
fprintf('${tag}, ν=${nu}: ошибка при t = 4 с равна %.4g рад = %.3g угл. мин\\n', e.signals.values(end), e.signals.values(end)*${P.deg57 ? '57' : '180/pi'}*60);
figure('Name', 'Рис. ${lr}.${f0 + 1}. Ошибка, ν = ${nu}'); plot(e.time, e.signals.values); xlabel('t, c'); ylabel('\\Delta\\alpha, рад'); title('Ошибка при ${kind === 'pid' ? 'квадратично' : 'линейно'} возрастающем задании'); ep_end(e.time, e.signals.values, ${kind === 'pid' ? 'dAE' : 'dAW'}/60/${P.deg57 ? '57' : '(180/pi)'});
% 3) ${kind === 'pid' ? 'квадратично' : 'линейно'} возрастающий момент сопротивления
set_param([mdl '/${rIn}'], 'Slope', '0'); set_param([mdl '/${rMc}'], 'Slope', num2str(${mcGain}, 10));
out = sim(mdl, 'StopTime', '4'); e = out.get('e_pos');
fprintf('${tag}, ν=${nu}: моментная составляющая ошибки = %.4g рад = %.3g угл. мин\\n', e.signals.values(end), e.signals.values(end)*${P.deg57 ? '57' : '180/pi'}*60);
figure('Name', 'Рис. ${lr}.${f0 + 2}. Моментная составляющая ошибки, ν = ${nu}'); plot(e.time, e.signals.values); xlabel('t, c'); ylabel('\\Delta\\alpha^м, рад'); title('Моментная составляющая ошибки'); ep_end(e.time, e.signals.values);
set_param([mdl '/Step'], 'After', '1'); set_param([mdl '/${rMc}'], 'Slope', '0');
save_system(mdl);
` + savePng;
  }

  /* ---------------- ЛР6 ---------------- */
  function lr6(R) {
    const l5 = R.lr5, l6 = R.lr6, P = R.P;
    return header('ЛР №6. Программная реализация регулятора положения (аналитический синтез)', R) + params(R) + regParams(R) + `
T0 = ${m(P.T0)}; fs = 1/T0;
Ke = sqrt(2)*Emax_deg*60/dAE;   KW = sqrt(2)*Wmax_deg*60/dAW;   w0 = sqrt(Ke);
Ta = 1/w0*sqrt(Mk/(Mk-1));      Tb = sqrt(Mk*(Mk-1))/(w0*(Mk+1));
wM = 1/(Tb*sqrt((Mk+1)/(Mk-1)));
${desiredTime(R)}

%% Неизменяемая часть (КС настроен на ОМ)
Phi_om = tf([Tf 1]/Kos, [2*TS^2 2*TS 1]);
Wn = Phi_om*tf(Kdp, [i 0])

%% ===== ν = 2 =====
Wzh2 = tf([Ke*Ta Ke], [Tb 1 0 0]);
sys3 = Wzh2/Wn;
Wrp2 = minreal(sys3)
[num2, den2] = tfdata(Wrp2, 'v');
[numd2, dend2] = bilin(num2, den2, fs)
[A2, B2, C2, D2] = tf2ss_mat(numd2, dend2)
% ожидаемые коэффициенты: numd = ${mvec(l6.bz62.num)}
%                         dend = ${mvec(l6.bz62.den)}

%% ===== ν = 1 =====
Wzh1 = tf([KW*Ta KW], conv(conv([T1zh 1], [Tb 1]), [1 0]));
sys3 = Wzh1/Wn;
Wrp1 = minreal(sys3)
[num1, den1] = tfdata(Wrp1, 'v');
[numd1, dend1] = bilin(num1, den1, fs)
[A1, B1, C1, D1] = tf2ss_mat(numd1, dend1)
% ожидаемые коэффициенты: numd = ${mvec(l6.bz61.num)}
%                         dend = ${mvec(l6.bz61.den)}

%% Проверка M для фактического цифрового контура по схеме ЛР6
% В синтезе выше использована (6.1). В проверке учитываем реальный двигатель,
% преобразователь, обратную связь и экстраполятор нулевого порядка.
Wtp = tf(Ktp, [Ttp 1]); Wdv = tf(Kdv, [Te*Tm Tm 1]); Wos = tf(Kos, [Tf 1]);
Gv = c2d(ss(Wtp*Wdv*Wos), T0, 'zoh');
Gp = c2d(ss(Wtp*Wdv*tf(Kdp, [i 0])), T0, 'zoh');
% Преобразование Тастина эквивалентно использованной выше формуле трапеций.
Wrc_z = c2d(ss(tf(num_rc, den_rc)), T0, 'tustin');
Wrp2_z = c2d(ss(Wrp2), T0, 'tustin');
Wrp1_z = c2d(ss(Wrp1), T0, 'tustin');
Mfact2 = ep_digital_M(Gv, Gp, Wrc_z, Wrp2_z, T0);
Mfact1 = ep_digital_M(Gv, Gp, Wrc_z, Wrp1_z, T0);
fprintf('ПИД (ν=2): M = %.8g, задано %.8g\\n', Mfact2, Mk);
fprintf('ИД  (ν=1): M = %.8g, задано %.8g\\n', Mfact1, Mk);
if Mfact2 > Mk || Mfact1 > Mk, warning('Превышено заданное значение M'); end

${plotStyle}figure('Name', 'ЛР6: ЛАЧХ регуляторов'); bode(Wrp2, Wrp1); grid on; legend('ν = 2 (ПИД)', 'ν = 1 (ИД)');
% Модели Simulink (рис. 6.1 и 6.5) — lr6_model_pid.m и lr6_model_id.m
% Программы CoDeSys — PLC_PRG_RP2.st и PLC_PRG_RP1.st
` + savePng + fallbacks;
  }
  function lr6model(R, kind) {
    const l6 = R.lr6, ss4 = R.lr4.ss4;
    const ss = kind === 'pid' ? l6.ss62 : l6.ss61;
    const md = posModel(R, kind, true);
    const nu = kind === 'pid' ? 2 : 1;
    const inGain = kind === 'pid' ? 'Emax/2' : 'Wmax';
    const mcGain = kind === 'pid' ? 'Mc0/2' : 'Mc0';
    return header(`ЛР №6. Модель Simulink цифро-аналогового следящего ЭП, ν = ${nu} (рис. ${kind === 'pid' ? '6.1' : '6.5'})`, R) + params(R) + regParams(R) + `
T0 = ${m(R.P.T0)};
% цифровой регулятор скорости (ЛР4)
A_rc = ${mmat(ss4.A)};
B_rc = ${mmat(ss4.B)};
C_rc = ${mmat(ss4.C)};
D_rc = ${mmat(ss4.D)};
% цифровой регулятор положения
A_rp = ${mmat(ss.A)};
B_rp = ${mmat(ss.B)};
C_rp = ${mmat(ss.C)};
D_rp = ${mmat(ss.D)};
` + md.code() + simRun(null, 4) + runsPos(kind, inGain, mcGain, 'ЛР6', R.P);
  }

  /* ---------------- README ---------------- */
  function readme(R) {
    const P = R.P, labs = R.labs || ['lr1', 'lr2', 'lr3', 'lr4', 'lr5', 'lr6'];
    const numbers = labs.map(x => x.slice(2)), single = labs.length === 1;
    return readmeText(R, P).split('\n').filter(line => {
      if (single && line.startsWith('  Report/')) return false;
      const match = line.match(/^  LR(\d)\//);
      return !match || labs.includes('lr' + match[1]);
    }).join('\n')
      .replace('ЛАБОРАТОРНЫЕ РАБОТЫ 1–6', (single ? 'ЛАБОРАТОРНАЯ РАБОТА ' : 'ЛАБОРАТОРНЫЕ РАБОТЫ ') + numbers.join(', '))
      .replace('например  lr3_raschet', 'например ' + labs[0] + '_raschet')
      .replace('Otchet_LR1-6_varN', 'Otchet_LR' + numbers.join('-') + '_var' + P.variant)
      .replace('  LRn/Otchet_LRn_varN.docx   отчёт Word по каждой работе (ГОСТ 7.32/2.105)', labs.map(t => '  ' + t.toUpperCase() + '/Otchet_' + t.toUpperCase() + '_var' + P.variant + '.docx   отчёт Word').join('\n'));
  }
  function readmeText(R, P) {
    return `ЭЛЕКТРОПРИВОД: ЛАБОРАТОРНЫЕ РАБОТЫ 1–6. ВАРИАНТ ${P.variant}
=====================================================

Порядок работы в MATLAB R2022:
 1. Распакуйте архив, в MATLAB перейдите в папку нужной лабораторной
    (Current Folder) — каждый скрипт самодостаточен, все параметры
    варианта записаны в начале файла.
 2. Скрипты lrN_raschet.m — расчёты по методичке (Control System
    Toolbox): передаточные функции, ЛЧХ, запасы устойчивости, переходные
    процессы. Запуск: F5 или команда в Command Window, например  lr3_raschet
 3. Скрипты lrN_model*.m — автоматически строят структурную схему
    динамической модели в Simulink (файл .slx сохраняется рядом),
    запускают моделирование с теми же воздействиями, что в методичке,
    и строят графики. Готовую модель можно открыть и править вручную.
 4. Файлы *.st — рабочие программы цифровых регуляторов для CoDeSys
    (ПЛК154): создайте POU «PLC_PRG» на языке ST и вставьте текст.
 5. Окна с графиками подписаны номерами рисунков сайта («Рис. 3.2. …»)
    и автоматически сохраняются в PNG (200 dpi) в папку figures рядом
    со скриптом: lr3_model_Ris_3_2.png и т. п. Отключить: в начале
    скрипта поставить save_figs = false.

Состав:
  LR1/lr1_raschet.m          выбор двигателя, ТП, ТГ, ВТ
  LR2/lr2_raschet.m          установившиеся ошибки, Ω(t)
  LR2/lr2_model.m            модель рис. 2.1 (Display — ошибки)
  LR3/lr3_raschet.m          ПИД-регулятор скорости, ЛЧХ, RC-элементы
  LR3/lr3_model.m            модель рис. 3.10
  LR4/lr4_raschet.m          bilinear, tf2ss, ЛПЧХ, АФЧХ
  LR4/lr4_model.m            модель рис. 4.7 (квантователь Switch + Pulse Generator, Discrete State-Space)
  LR4/PLC_PRG.st             программа цифрового РС
  LR5/lr5_raschet.m          желаемые ЛАЧХ, синтез РП (ν = 2 и ν = 1)
  LR5/lr5_model_pid.m        модель рис. 5.5 (ПИД-РП)
  LR5/lr5_model_id.m         модель рис. 5.10 (интегро-дифф. РП)
  LR6/lr6_raschet.m          аналитический синтез, bilinear, tf2ss
  LR6/lr6_model_pid.m        модель рис. 6.1
  LR6/lr6_model_id.m         модель рис. 6.5
  LR6/PLC_PRG_RP2.st, PLC_PRG_RP1.st
  LRn/Otchet_LRn_varN.docx   отчёт Word по каждой работе (ГОСТ 7.32/2.105)
  Report/Otchet_LR1-6_varN.docx  единый отчёт по всем работам
  Report/                    полный расчёт (HTML), графики PNG, данные CSV

Примечания:
${P.deg57 ? ' * Угловые величины переводятся в радианы, как в методичке, делением на 57.' : ' * Угловые величины переводятся в радианы точно (π/180).'}
 * Модели *_model.m — те же схемы, что на сайте: те же блоки, имена
   и расположение; добавлены только блоки To Workspace (w_out, a_out,
   e_out) для графиков. Задания ЛР5–ЛР6 переключаются параметрами
   блоков: Step (After), наклоны Ramp1 (εmax/2) и Ramp3 (Mc0/2) для ν = 2,
   Ramp (Ωmax) и Ramp1 (Mc0) для ν = 1.
 * Канал момента сопротивления в моделях ЛР3–ЛР6: K = R/(i·c²·η),
   звено (Tэs+1)/(0,1Tэs+1) — как блок Transfer Fcn5 методички.
 * Если в MATLAB нет Signal Processing Toolbox, вместо bilinear/tf2ss
   используются эквивалентные функции, встроенные в скрипты.
`;
  }

  /* модели как данные (для подсказки «что вписать в блоки») */
  function models(R) {
    const out = [];
    const gen = [['lr2', 'lr2_model', () => lr2model(R)], ['lr3', 'lr3_model', () => lr3model(R)], ['lr4', 'lr4_model', () => lr4model(R)],
      ['lr5', 'lr5_model_pid', () => lr5model(R, 'pid')], ['lr5', 'lr5_model_id', () => lr5model(R, 'id')],
      ['lr6', 'lr6_model_pid', () => lr6model(R, 'pid')], ['lr6', 'lr6_model_id', () => lr6model(R, 'id')]];
    for (const [tab, file, f] of gen) { MODELREG.length = 0; const code = f(); const md = MODELREG[MODELREG.length - 1]; if (md) out.push({ tab, file, md, code }); }
    return out;
  }
  /* удаление комментариев из кода MATLAB: строки «% …», «%% …», блоки %{ … %}, хвосты после «...»;
   * текст в кавычках ('…', "…") не трогается, апостроф после имени/скобки — транспонирование, а не строка */
  function strip(src) {
    const out = [];
    let blk = 0;
    for (const line of String(src).split('\n')) {
      const t = line.trim();
      if (t === '%{') { blk++; continue; }
      if (blk) { if (t === '%}') blk--; continue; }
      let code = '', i = 0, cut = false;
      while (i < line.length) {
        const ch = line[i];
        if (ch === '%') { cut = true; break; }
        if (ch === '.' && line.startsWith('...', i)) { code += '...'; cut = true; break; }
        if (ch === '"' || (ch === "'" && !/[\w)\]}.'"]/.test(line[i - 1] || ''))) {
          let j = i + 1;
          while (j < line.length) { if (line[j] === ch) { if (line[j + 1] === ch) { j += 2; continue; } break; } j++; }
          code += line.slice(i, j + 1); i = j + 1; continue;
        }
        code += ch; i++;
      }
      code = code.replace(/\s+$/, '');
      if (cut && !code.trim()) continue;   // строка была только комментарием
      if (!code && (!out.length || out[out.length - 1] === '')) continue;   // без пустых строк подряд и в начале
      out.push(code);
    }
    while (out.length && out[out.length - 1] === '') out.pop();
    return out.join('\n') + (/\n$/.test(src) ? '\n' : '');
  }

  const gens = { lr2, lr2model, lr3, lr3model, lr4, lr4model, lr5, lr5model, lr6, lr6model };
  Object.keys(gens).forEach(k => { const f = gens[k]; gens[k] = (...args) => withHelpers(f(...args)); });
  const api = Object.assign({ models, lr1, readme, strip }, gens);
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MATGEN = api;
})(typeof window !== 'undefined' ? window : globalThis);
