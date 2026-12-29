import assert from 'node:assert/strict';
import { Interest } from '../src/interest.ts';
import catalog from '../../worker/catalog.json' with { type: 'json' };

const session = new Interest();
const pick = id => session.record(catalog.details[id]);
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
assert.equal(new Interest().bonus(1), 0);
