/* Учебный слой структурных схем. Использует те же блоки и точки соединений,
 * что и генератор Simulink. В файлы модели и в отчёты этот слой не попадает. */
(function (root) {
  'use strict';
  const notes = typeof module !== 'undefined' && module.exports ? require('./block_notes') : root.BLOCK_NOTES;

  function describe(id, d, R) {
    const groups = [];
    const position = /^d_lr[56]/.test(id), digital = /^d_lr[46]/.test(id);
    const pid = id.endsWith('_pid');
    function region(key, color, label, members, name, purpose, below = false, offset = 0) {
      const blocks = members.filter(b => d.b[b]);
      const first = notes.get(id, blocks[0], R);
      groups.push({ key, color, label, blocks, name: name || first.name,
        purpose: purpose || first.purpose, below, offset });
    }
    function single(key, color, label, block, below, offset) {
      region(key, color, label, [block], null, null, below, offset);
    }
    function output() {
      single('output', 'read', position ? 'Угол α' : 'Скорость', 'Scope');
    }
    if (id === 'd_lr2') {
      region('reference', 'reference', 'Задание', ['Step', 'Sum'], 'Задание и сравнение скоростей',
        'Из задающего напряжения вычитается напряжение тахогенератора. Разность поступает прямо на преобразователь.');
      single('error', 'read', 'Ошибка', 'Display');
      single('converter', 'power', 'Преобразователь', 'Transfer Fcn', true);
      region('armature', 'motor', 'Цепь якоря', ['Sum1', 'Transfer Fcn2'], 'Электрическая часть двигателя',
        'Из напряжения преобразователя вычитается противо-ЭДС. Полученная разность определяет ток якоря с учётом сопротивления и индуктивности цепи.', true);
      single('emf', 'feedback', 'Противо-ЭДС', 'Gain');
      region('motor', 'motor', 'Механика', ['Sum2', 'Transfer Fcn1'], 'Механическая часть двигателя',
        'Разность между моментом двигателя и моментом сопротивления определяет ускорение. Интегрирование ускорения даёт скорость.', true, 12);
      region('load', 'load', 'Нагрузка', ['Step1', 'Gain1'], 'Момент сопротивления',
        'Имитирует скачок нагрузки на валу и пересчитывает момент в эквивалентный ток. При увеличении нагрузки скорость сначала снижается.', true);
      single('tachometer', 'feedback', 'Датчик скорости', 'Transfer Fcn3', true);
      output();
      return { groups, start: 'motor', title: 'Контур скорости без отдельного регулятора',
        overview: 'Ошибка сразу поступает на тиристорный преобразователь. В нижней ветви тахогенератор возвращает сигнал скорости на вход, в верхней действует противо-ЭДС двигателя.' };
    }
    function controller(isPosition) {
      const key = isPosition ? 'position' : 'speed', suffix = isPosition ? '1' : '';
      const what = isPosition ? 'положения' : 'скорости', label = 'Регулятор ' + what;
      if (digital) {
        region(key + '-sample', 'sample', 'Квантователь',
          ['Pulse Generator', 'Switch', 'Ground'].map(b => b + suffix), 'Квантователь по времени в контуре ' + what,
          'Генератор импульсов открывает переключатель на время выборки. В эти моменты на регулятор поступает сигнал ошибки, между импульсами на вход подаётся ноль.');
        single(key, key, label, 'Discrete State-Space' + suffix);
        single(key + '-hold', 'sample', 'Удержание', 'Zero-Order Hold' + suffix, true, -12);
      } else if (isPosition) {
        region(key, key, label, ['Gain4', 'Transfer Fcn6', 'Sum5', 'Transfer Fcn7'],
          (pid ? 'ПИД' : 'ИД') + '-регулятор положения',
          'По рассогласованию углов формирует задание скорости для внутреннего контура. ' +
          (pid ? 'Пропорциональная и интегральная составляющие складываются перед дифференцирующим звеном.'
            : 'Усилитель и два последовательных звена задают частотную характеристику регулятора.'));
      } else if (d.b.Sum1) {
        region(key, key, label, ['Gain', 'Transfer Fcn1', 'Sum1', 'Transfer Fcn'], 'ПИД-регулятор скорости',
          'По ошибке скорости формирует команду преобразователю. Параллельные ветви учитывают текущую и накопленную ошибку, а последнее звено реагирует на изменение их суммы.');
      } else single(key, key, label, 'Transfer Fcn');
    }
    if (position) {
      region('reference', 'reference', 'Задание угла', pid ? ['Step', 'Ramp', 'Ramp1', 'Product', 'Sum3'] : ['Step', 'Ramp', 'Sum3'],
        'Задание угла поворота', 'Задаёт желаемое движение выходного вала. В первом опыте угол меняется скачком, во втором ' +
        (pid ? 'растёт по квадратичному закону при постоянном ускорении.' : 'растёт линейно при постоянной скорости.'));
      region('sensor', 'feedback', 'Датчик угла', ['Sum4', 'Gain3'], 'Сравнение углов и датчик положения',
        'Из заданного угла вычитается фактический угол выходного вала. Датчик преобразует разность Δα в напряжение для регулятора положения.', true, 19);
      single('error', 'read', 'Ошибка Δα', 'Display');
      controller(true);
      single('compare', 'reference', 'Ошибка', 'Sum', false, 7);
    } else {
      region('reference', 'reference', 'Задание', ['Step', 'Sum'], 'Задание и сравнение скоростей',
        'Задаёт требуемую скорость в виде напряжения. Сумматор вычитает сигнал обратной связи, и полученная ошибка поступает на регулятор.');
    }
    controller(false);
    single('converter', 'power', 'Преобразователь', 'Transfer Fcn2', !digital, digital ? 0 : 11);
    region('motor', 'motor', 'Двигатель', ['Gain1', 'Sum2', 'Transfer Fcn3'], 'Двигатель постоянного тока',
      'Преобразует напряжение якоря во вращение вала. Сумматор учитывает противодействие нагрузки, последнее звено описывает разгон и торможение.');
    region('load', 'load', 'Момент нагрузки', [...(position ? (pid ? ['Ramp2', 'Ramp3', 'Product1'] : ['Ramp1']) : ['Step1']), 'Gain2', 'Transfer Fcn5'],
      'Канал момента сопротивления', 'Задаёт возмущение на выходном валу и приводит его к входу модели двигателя. Через сумматор нагрузка влияет на скорость.', false, position ? 45 : 0);
    single('tachometer', 'feedback', 'Датчик скорости', 'Transfer Fcn4', true);
    if (position) single('gear', 'motor', 'Редуктор', 'Transfer Fcn8', true);
    output();
    return { groups, start: position ? 'position' : 'speed',
      title: position ? 'Два контура управления' : 'Контур скорости',
      overview: position
        ? 'Сверху регулятор положения задаёт требуемую скорость. Ниже регулятор скорости управляет двигателем. По внешней ветви угол выходного вала возвращается на вход сравнения.'
        : 'Регулятор скорости получает разность между заданием и сигналом датчика. Через преобразователь он меняет напряжение двигателя, чтобы уменьшить эту ошибку.' };
  }

  // Между рядами нужны места под подписи. Меняем только координаты копии
  // для экрана. Общие точки линий и ответвлений переносим ровно один раз.
  function screenModel(id, model) {
    const pos = /^d_lr[56]/.test(id), digital = /^d_lr[46]/.test(id);
    const cuts = [];
    if (id === 'd_lr2') cuts.push([155, 16], [220, 10]);
    else if (pos) cuts.push([220, 36], [digital ? 390 : 348, 34], [digital ? 489 : 449, 14], [digital ? 548 : 508, 24]);
    else if (!digital) cuts.push([146, 34]);
    const yOf = y => cuts.reduce((v, [cut, gap]) => v + (y > cut ? gap : 0), y);
    const point = ([x, y]) => [x, yOf(y)];
    const d = Object.assign(Object.create(Object.getPrototypeOf(model)), model);
    d.b = Object.fromEntries(model.order.map(b => [b, { ...model.b[b], y: yOf(model.b[b].y) }]));
    d.lines = model.lines.map(l => ({ ...l, pts: l.pts.map(point), lpos: l.lpos && point(l.lpos) }));
    // Подпись Δα ставим справа от ответвления к индикатору ошибки.
    if (pos) {
      const tap = d.lines.find(l => l.src === 'Sum4' && l.dst === 'Display').pts[0];
      d.lines.find(l => l.label === 'Δα').lpos = [tap[0] + 12, tap[1] - 4];
    }
    d.dots = model.dots.map(point);
    return d;
  }
  function bounds(d, group) {
    const rects = group.blocks.map(b => d.pos(b));
    const x = Math.min(...rects.map(r => r[0])) - 7, y = Math.min(...rects.map(r => r[1])) - 7;
    const w = Math.max(...rects.map(r => r[2])) + 7 - x, h = Math.max(...rects.map(r => r[3])) + 7 - y;
    const gap = group.key.endsWith('-hold') ? 25 : 18;
    return { x, y, w, h, tx: x + w / 2 + group.offset, ty: group.below ? y + h + gap : y - 7 };
  }

  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  function attach(el, model, R, parameterHtml) {
    const id = el.dataset.scheme, d = screenModel(id, model);
    const { groups, title, overview, start } = describe(id, d, R);
    const groupOf = b => groups.find(g => g.blocks.includes(b));
    const note = b => notes.get(id, b, R);
    const shell = document.createElement('div');
    shell.className = 'scheme-guide';
    const modeNames = { labels: 'С подписями', simulink: 'Simulink', quiz: 'Самопроверка' };
    const btn = (act, text) => `<button type="button" class="btn sm" data-action="${act}">${text}</button>`;
    shell.innerHTML = `<div class="sg-controls">
      <div class="sg-modes" role="group" aria-label="Вид схемы">${Object.entries(modeNames).map(([m, name]) =>
        `<button type="button" data-view="${m}">${name}</button>`).join('')}</div>
      ${btn('expand','Развернуть')}</div>
      <div class="sg-canvas">${d.svg().replace(/(["#])sla(?=["\)])/g, '$1sla-' + id)}</div>
      <div class="sg-panel" aria-live="polite" aria-atomic="true"></div>`;
    el.append(shell);
    const canvas = shell.querySelector('.sg-canvas'), panel = shell.querySelector('.sg-panel');
    const svg = canvas.querySelector('svg'), layer = svg.querySelector(':scope > g');
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', el.querySelector('.dcap').textContent);
    layer.removeAttribute('transform');
    const areas = new Map(), nodes = new Map();
    layer.querySelectorAll('.hv').forEach(node => {
      const b = node.getAttribute('aria-label');
      node.dataset.block = b;
      node.setAttribute('role', 'button');
      nodes.set(b, node);
    });
    function shape(tag, attrs, parent) {
      const e = document.createElementNS(svg.namespaceURI, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      parent.append(e);
      return e;
    }
    const under = shape('g', {class:'sg-areas'}, layer);
    layer.prepend(under);
    for (const g of groups) {
      const {x, y, w, h, tx, ty} = bounds(d, g);
      const area = shape('g', { 'class':'sg-area', 'data-area':g.key, 'data-color':g.color, role:'button', tabindex:0 }, under);
      shape('rect', { x, y, width:w, height:h, rx:7 }, area);
      shape('text', { x:tx, y:ty, 'text-anchor':'middle' }, area).textContent = g.label;
      areas.set(g.key, area);
    }
    // Показываем, откуда и куда возвращается сигнал каждого датчика.
    const wires = layer.querySelectorAll('.wire');
    const returns = [];
    function feedback(key, src, dst, label) {
      const i = d.lines.findIndex(l => l.src === src && l.dst === dst);
      if (i < 0) return;
      const pts = d.lines[i].pts, xs = pts.map(p => p[0]);
      const y = Math.max(...pts.map(p => p[1]));
      const x = (Math.min(...xs) + Math.max(...xs)) / 2;
      shape('text', { x, y:y + 20, 'text-anchor':'middle' }, areas.get(key)).textContent = label;
      wires[i].dataset.area = key;
      returns.push(wires[i]);
    }
    const lr2 = id === 'd_lr2';
    feedback('tachometer', lr2 ? 'Transfer Fcn3' : 'Transfer Fcn4', 'Sum', lr2 ? 'Обратная связь' : 'Обратная связь по скорости');
    feedback('sensor', 'Transfer Fcn8', 'Sum4', 'Обратная связь по углу');
    // Размер с учётом кириллических подписей и имён Simulink во всех режимах.
    const box = layer.getBBox(), w = Math.ceil(box.width) + 28, h = Math.ceil(box.height) + 26;
    svg.setAttribute('viewBox', [Math.floor(box.x) - 14, Math.floor(box.y) - 13, w, h].join(' '));
    svg.setAttribute('width', w);
    svg.setAttribute('height', h);
    svg.style.maxWidth = w + 'px';
    svg.style.minWidth = Math.min(w, 830) + 'px';
    svg.style.setProperty('--sg-natural', w + 'px');
    const expand = shell.querySelector('[data-action="expand"]');
    let mode = 'labels', selected = null, block = null, revealed = false;
    function explanation() {
      const g = selected;
      if (!g) {
        const hint = mode === 'simulink' && !shell.closest('dialog')
          ? 'Наведите на блок, чтобы увидеть параметры, или нажмите на него для разбора.'
          : mode === 'simulink' ? 'Нажмите на блок, чтобы увидеть его назначение и параметры.'
          : 'Нажмите на цветную область или отдельный блок, чтобы узнать его назначение.';
        return `<strong>${title}</strong><p>${overview}</p><small>${hint}</small>`;
      }
      const buttons = mode === 'quiz' ? btn('next', 'Следующий узел') : btn('reset', 'Вся схема');
      if (mode === 'quiz' && !revealed) {
        return `<strong>Что это за ${block ? 'блок' : 'узел'} и какую функцию он выполняет?</strong>
          <p>Назовите выделенную часть схемы. Можно выбрать другую область или отдельный блок.</p>
          <div class="sg-actions">${btn('answer', 'Показать ответ')}${buttons}</div>`;
      }
      const b = block || (g.blocks.length === 1 && g.blocks[0]);
      const info = b ? note(b) : g;
      const signals = [['Вход', info.input], ['Выход', info.output]].filter(([, value]) => value)
        .map(([k, v]) => `<span><b>${k}</b> ${esc(v)}</span>`).join('');
      const heading = `<strong>${esc(info.name)}</strong>${b ? ` <code>${esc(b)}</code>` : ''}`;
      const more = mode === 'quiz' ? '' : b
        ? (g.blocks.length > 1 ? btn('parent', 'К узлу «' + g.label + '»') : '')
        : g.blocks.map(n => `<button type="button" class="btn sm" data-block="${esc(n)}">${esc(n)}</button>`).join('');
      const tip = b && nodes.get(b).dataset.tip;
      const params = parameterHtml && tip ? `<details class="sg-params"><summary>Параметры Simulink</summary><div class="sl-tip">${parameterHtml(tip)}</div></details>` : '';
      return `${heading}<p>${esc(info.purpose)}</p>${signals ? `<div class="sg-signals">${signals}</div>` : ''}
        ${params}<div class="sg-actions">${more}${buttons}</div>`;
    }

    function update(scroll) {
      shell.dataset.mode = mode;
      const quiz = mode === 'quiz';
      shell.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === mode));
      groups.forEach((g, i) => {
        const area = areas.get(g.key);
        area.setAttribute('aria-label', quiz ? 'Узел ' + (i + 1) : g.name);
        area.setAttribute('aria-pressed', selected === g && !block);
        area.setAttribute('tabindex', mode === 'simulink' ? -1 : 0);
        area.classList.toggle('is-current', selected === g && (!block || !quiz));
      });
      for (const wire of returns) {
        const active = selected?.key === wire.dataset.area && !block;
        wire.classList.toggle('sg-feedback', mode === 'labels' || (quiz && active));
        wire.classList.toggle('sg-active', active && mode !== 'simulink');
      }
      for (const [b, node] of nodes) {
        node.setAttribute('aria-label', mode === 'labels' ? note(b).name + ', ' + b : b);
        node.setAttribute('aria-pressed', b === block);
      }
      panel.dataset.color = quiz && !revealed ? 'reference' : selected?.color || 'reference';
      panel.innerHTML = explanation();
      if (scroll && selected) {
        const target = block ? nodes.get(block) : areas.get(selected.key).querySelector('rect');
        const rect = target.getBoundingClientRect(), view = canvas.getBoundingClientRect();
        if (rect.left < view.left + 5 || rect.right > view.right - 5)
          canvas.scrollLeft += rect.left + rect.width / 2 - view.left - view.width / 2;
      }
    }
    function select(g, b = null) {
      selected = g;
      block = b;
      revealed = false;
      update(true);
    }
    function enlarge() {
      const dlg = shell.closest('dialog.sg-modal');
      if (dlg) { dlg.close(); return; }
      const modal = document.createElement('dialog');
      modal.className = 'sg-modal';
      modal.setAttribute('aria-label', svg.getAttribute('aria-label'));
      el.after(modal);
      modal.append(shell);
      expand.textContent = 'Свернуть';
      modal.addEventListener('close', () => {
        el.append(shell);
        modal.remove();
        expand.textContent = 'Развернуть';
        expand.focus({ preventScroll:true });
        update(true);
      }, {once:true});
      modal.showModal();
      expand.focus();
      update(true);
    }
    shell.addEventListener('click', e => {
      const t = e.target.closest('[data-view],[data-area],[data-block],[data-action]');
      if (!t) return;
      const {view, area, block:b, action} = t.dataset;
      if (view) {
        mode = view;
        select(mode === 'quiz' ? groups.find(g => g.key === start) : null);
      } else if (b) select(groupOf(b), b);
      else if (area) select(groups.find(g => g.key === area));
      else if (action === 'expand') enlarge();
      else if (action === 'reset') select(null);
      else if (action === 'parent') select(selected);
      else if (action === 'answer') { revealed = true; update(); }
      else if (action === 'next') select(groups[(groups.indexOf(selected) + 1) % groups.length]);
      if (action === 'answer' || action === 'next') panel.querySelector('button').focus({preventScroll:true});
    });
    svg.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[role="button"]')) {
        e.preventDefault();
        e.target.dispatchEvent(new MouseEvent('click', { bubbles:true }));
      }
    });
    update();
  }
  const api = { attach, describe, screenModel, bounds };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SCHEME_GUIDE = api;
})(typeof window !== 'undefined' ? window : globalThis);
