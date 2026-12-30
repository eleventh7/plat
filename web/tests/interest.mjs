import assert from 'node:assert/strict';
import { Interest } from '../src/interest.ts';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const db = new DatabaseSync(':memory:');
const sql = file => readFileSync(new URL('../../api/' + file + '.sql', import.meta.url), 'utf8');
db.exec(sql('schema'));
db.exec(sql('seed'));
db.exec(sql('updates'));
const settings = () => db.prepare(sql('queries/ranking')).get();
const detail = id => ({
  id,
  ingredients: db.prepare(sql('queries/ingredients')).all(id),
  shared: db.prepare(sql('queries/shared')).all(id, '').map(row => ({
    ...row, ingredients: row.ingredients.split(','),
  })),
});

const session = new Interest(settings());
const pick = id => session.record(detail(id));
assert.equal(session.bonus(1), 0);
pick(1);
assert.ok(session.bonus(1) > 0);
assert.equal(session.bonus(3), 0);
assert.equal(session.bonus(2), 0);
pick(3);
assert.ok(session.bonus(5) > session.bonus(2));
assert.equal(session.bonus(5), session.bonus(9));
pick(2);
pick(11);
pick(10);
assert.ok(session.bonus(2) > session.bonus(5));
assert.equal(new Interest(settings()).bonus(1), 0);

const butter = new Interest(settings());
const gnocchi = detail(9);
assert.ok(!gnocchi.shared.some(link => link.id === 12));
assert.ok(!gnocchi.shared.some(link => link.id === 4 && link.ingredients.includes('감자')));
for (let i = 0; i < 3; i++) {
  butter.record({ ...gnocchi, shared: [...gnocchi.shared, { id: 12, ingredients: ['버터'] }] });
}
assert.equal(butter.bonus(12), 0);


db.exec('UPDATE ranking_settings SET direct_points=10, ingredient_points=4, decay=0.5 WHERE id=1');
const changed = new Interest(settings());
changed.record(detail(1));
assert.equal(changed.bonus(1), 10);
changed.record(detail(3));
assert.equal(changed.bonus(1), 7);
assert.equal(changed.bonus(5), 2);

for (const id of [10, 23]) {
  const food = detail(id);
  assert.equal(food.ingredients.find(i => i.name === '밀가루').role, '반죽 재료');
  assert.ok(!food.shared.some(row => row.ingredients.includes('밀가루')));
  assert.ok(!db.prepare(sql('queries/shared')).all(2, '밀가루').some(row => row.id === id));
  const baking = new Interest(settings());
  baking.record(food);
  baking.record(food);
  assert.equal(baking.bonus(2), 0);
}
assert.ok(detail(2).shared.some(row => row.id === 1));
assert.equal(detail(23).ingredients.find(i => i.name === '바게트').role, '주재료');
for (const id of [23, 24]) {
  const food = detail(id);
  assert.equal(food.ingredients.find(i => i.name === '돼지고기').role, '부재료');
  assert.ok(!food.shared.some(row => row.ingredients.includes('돼지고기')));
  assert.ok(db.prepare(sql('queries/shared')).all(id, '돼지고기').some(row => row.id === 22));
}
for (const [id, primary] of [
  [4, ['된장']], [8, ['배추김치']], [23, ['바게트', '무절임', '당근절임']],
  [24, ['쌀가루', '강황']], [56, ['카레']],
]) {
  const names = detail(id).ingredients.filter(i => i.role === '주재료').map(i => i.name);
  assert.deepEqual(names.sort(), primary.sort());
}
assert.ok(db.prepare(sql('queries/shared')).all(9, '감자').some(row => row.id === 4));

for (const { id } of db.prepare('SELECT id FROM food').all()) {
  const food = detail(id);
  const primary = food.ingredients.filter(i => i.role === '주재료').map(i => i.name);
  assert.ok(primary.length, 'Missing primary ingredient for ' + id);
  for (const link of food.shared) {
    assert.ok(link.ingredients.every(name => primary.includes(name)));
  }
}
for (const [id, main, meat] of [
  [15, '돼지뼈 육수', '돼지고기'], [17, '두부', '소고기'],
  [19, '소고기 육수', '소고기'], [21, '쌀국수면', '소고기'],
  [48, '고추기름', '돼지고기'], [51, '화자오', '소고기'],
]) {
  const food = detail(id);
  assert.equal(food.ingredients.find(i => i.name === main)?.role, '주재료');
  assert.equal(food.ingredients.find(i => i.name === meat)?.role, '부재료');
  assert.ok(db.prepare(sql('queries/shared')).all(id, meat)
    .some(row => row.ingredients.split(',').includes(meat)));
}

for (const [country, count] of [['캐나다', 4], ['프랑스', 5]]) {
  assert.equal(db.prepare(sql('queries/foods')).all(country).length, count);
}
assert.ok(detail(61).shared.some(row => row.id === 5 && row.ingredients.includes('감자')));
assert.ok(db.prepare(sql('queries/category')).all(62).some(row => row.id === 23));
