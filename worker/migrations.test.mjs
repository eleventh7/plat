import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { migrate, parseUpdates } from './migrations.mjs';

const file = name => readFileSync(new URL('../api/' + name + '.sql', import.meta.url), 'utf8');
const updates = file('updates');
const versions = parseUpdates(updates);
for (const { version, statements } of versions) {
  for (const sql of statements) assert.ok(Buffer.byteLength(sql) < 90000, 'D1 allows 100 KB per statement: version ' + version);
}
const db = new DatabaseSync(':memory:');
db.exec(file('schema'));
db.exec(file('seed'));
db.exec('INSERT INTO catalog_version VALUES (1)');

// Exercise the same prepared statements and transaction boundaries as D1.
const adapter = {
  prepare(sql) {
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      all: () => ({ results: db.prepare(sql).all(...args) }),
      first: () => db.prepare(sql).get(...args),
      run: () => db.prepare(sql).run(...args),
    };
  },
  batch(commands) {
    db.exec('BEGIN');
    try {
      for (const cmd of commands) cmd.run();
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },
};
const current = await migrate(adapter, updates);
assert.equal(current, versions.at(-1).version);
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
assert.equal(await migrate(adapter, updates), current);
const recipe = db.prepare(file('queries/recipe'));
const bibimbap = recipe.all(6);
assert.equal(bibimbap.length, 13);
for (const name of ["소고기", "시금치", "콩나물", "고사리", "표고버섯", "비빔장"]) {
  assert.ok(bibimbap[0].materials.includes(name));
  assert.ok(bibimbap.some(step => step.instruction.includes(name)));
}
const translation = db.prepare(file('queries/translation'));
for (const { id } of db.prepare('SELECT id FROM food').all()) {
  for (const locale of ['en', 'fr']) {
    const translated = translation.all(locale, id);
    assert.deepEqual(translated.map(s => s.step_no), recipe.all(id).map(s => s.step_no));
    for (const step of translated) {
      for (const key of ['title', 'description', 'materials', 'instruction']) {
        assert.ok(step[key].trim() && !/[가-힣]/u.test(step[key]), [locale, key, id].join(' '));
      }
    }
  }
  const steps = recipe.all(id);
  assert.ok(steps.length >= 4, 'Incomplete recipe ' + id);
  steps.forEach((step, index) => {
    assert.equal(step.step_no, index + 1);
    assert.ok(step.materials.trim() && step.instruction.trim());
  });
}
const stepImages = db.prepare(file('queries/step_images'));
const photos = db.prepare('SELECT id FROM food').all().flatMap(({ id }) => stepImages.all(id));
assert.ok(photos.length);
assert.equal(photos.length, db.prepare('SELECT count(*) AS n FROM recipe_step_image').get().n);
for (const photo of photos) {
  assert.ok(photo.source_name.trim() && photo.source_url.startsWith('https://'));
  for (const folder of ['public', 'dist']) {
    assert.ok(existsSync(new URL('../web/' + folder + photo.image_url, import.meta.url)), folder + photo.image_url);
  }
}
const search = db.prepare(file('queries/foods'));
const found = term => search.all(term).map(food => food.name);
assert.equal(found('').length, db.prepare('SELECT count(*) AS n FROM food').get().n);
assert.deepEqual(found('김치 찌개'), found('김치찌개'));
assert.deepEqual(found('김치찌개'), ['김치찌개']);
assert.equal(found('감자된장찌개')[0], '감자 된장찌개');
assert.equal(found('감자 된장찌개')[0], '감자 된장찌개');
assert.deepEqual(found('  소고기   감자 '), found('감자 소고기'));
const beef = new Set(found('소고기'));
assert.ok(found('소고기 감자').length);
assert.deepEqual([...found('소고기 감자')].sort(), found('감자').filter(name => beef.has(name)).sort());
assert.deepEqual(found('터키'), found('튀르키예'));
for (const none of ['없는재료', '감자 없는재료', "';--", '%']) assert.deepEqual(found(none), []);
assert.ok(!('search_text' in search.all('')[0]));
const n = current + 1;
const example = updates + `
-- version ${n}
CREATE TABLE migration_test (name TEXT);
INSERT INTO migration_test VALUES ('Kim''s; test'); -- ; in comment
/* comment ; */ INSERT INTO migration_test VALUES ('second');
`;
await Promise.all([migrate(adapter, example), migrate(adapter, example)]);
await migrate(adapter, example.replaceAll('\n', '\r\n'));
assert.deepEqual(db.prepare('SELECT name FROM migration_test').all().map(row => row.name), ["Kim's; test", 'second']);
const failed = example + `
-- version ${n + 1}
DELETE FROM migration_test;
INSERT INTO missing_table VALUES (1);
-- version ${n + 2}
DROP TABLE migration_test;
`;
await assert.rejects(migrate(adapter, failed), /migration failed/);
assert.equal(db.prepare('SELECT count(*) AS n FROM migration_test').get().n, 2);
assert.equal(db.prepare('SELECT max(version) AS v FROM catalog_version').get().v, n);
for (const invalid of [`-- version ${n}`, `-- version ${n + 2}`, '-- version invalid']) {
  assert.throws(() => parseUpdates(example + invalid + '\nSELECT 1;'));
}
assert.throws(() => parseUpdates(example + `-- version ${n+1}\nSELECT 1`));
console.log('OK: catalog through version', current, 'plus simulated upgrades, concurrency and rollback');
