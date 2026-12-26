'use strict';
// node tools/test-schemes.js
const assert = require('node:assert/strict');
const L = require('../js/labs');
const { variants } = require('../js/data');
const DG = require('../js/diagrams');
const guide = require('../js/scheme_guide');
const notes = require('../js/block_notes');

let count = 0, blocks = 0;
for (const { no } of variants) {
  const R = L.compute(L.fromVariant(no));
  const models = {
    d_lr2: DG.lr2(R), d_lr3: DG.speedChain(R, false), d_lr4: DG.speedChain(R, true),
    d_lr5_pid: DG.pos(R, 'pid', false), d_lr5_id: DG.pos(R, 'id', false),
    d_lr6_pid: DG.pos(R, 'pid', true), d_lr6_id: DG.pos(R, 'id', true)
  };
  for (const [id, model] of Object.entries(models)) {
    const where = id + ', вариант ' + no;
    const original = model.svg();
    const d = guide.screenModel(id, model);
    const { groups, start } = guide.describe(id, d, R);
    assert.deepEqual(d.lint(), [], where);
    assert.deepEqual(groups.flatMap(g => g.blocks).sort(), [...model.order].sort(), where);
    assert.equal(new Set(groups.map(g => g.key)).size, groups.length, where);
    const group = key => groups.find(g => g.key === key);
    assert.ok(group(start), where);
    assert.equal(!!group('speed'), id !== 'd_lr2', where);
    assert.equal(!!group('position'), /^d_lr[56]/.test(id), where);
    if (group('speed')) {
      const expected = /^d_lr[46]/.test(id) ? ['Discrete State-Space'] :
        R.lr1.caseA ? ['Gain', 'Transfer Fcn1', 'Sum1', 'Transfer Fcn'] : ['Transfer Fcn'];
      assert.deepEqual(group('speed').blocks, expected, where);
    }
    const areas = [];
    for (const g of groups) {
      assert.ok(g.label && g.name && g.purpose && g.blocks.length, where);
      const r = guide.bounds(d, g);
      for (const q of areas) {
        assert.ok(q.x >= r.x + r.w || r.x >= q.x + q.w || q.y >= r.y + r.h || r.y >= q.y + q.h,
          where + ', пересечение областей ' + q.key + ' и ' + g.key);
      }
      areas.push({ ...r, key: g.key });
      for (const b of g.blocks) {
        const { name, purpose, input, output } = notes.get(id, b, R);
        assert.ok(name && purpose, where + ' ' + b);
        assert.equal(!!input, d.lines.some(l => l.dst === b), where + ' вход ' + b);
        assert.equal(!!output, d.lines.some(l => l.src === b), where + ' выход ' + b);
        blocks++;
      }
    }
    assert.equal((d.svg().match(/class="hv"/g) || []).length, d.order.length, where);
    assert.equal(model.svg(), original, where + ', изменение исходной схемы');
    count++;
  }
}
console.log('Проверено вариантов', variants.length, 'схем', count, 'блоков', blocks);