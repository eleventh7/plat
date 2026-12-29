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
assert.ok(gnocchi.shared.some(link => link.id === 4 && link.ingredients.includes('감자')));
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
