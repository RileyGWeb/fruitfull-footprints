import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adminRows, adminSummary, loginState } from './admin.ts';

const person = (name: string, extra: { has_login?: boolean; can_reveal?: boolean } = {}) => ({ name, ...extra });

test('login state: no password, one that can be read back, one that can only be replaced', () => {
  assert.equal(loginState({ has_login: false, can_reveal: false }), 'none');
  assert.equal(loginState({}), 'none'); // a member isn't told, so never looks like they can sign in
  assert.equal(loginState({ has_login: true, can_reveal: true }), 'readable');
  assert.equal(loginState({ has_login: true, can_reveal: false }), 'hashed');
  assert.equal(loginState({ has_login: true }), 'hashed');
});

test('rows: by name, filtered by what was typed in any case', () => {
  const all = [person('Sarah Lindqvist'), person('Ben Okafor'), person('Rachel Owens'), person('Mike Brennan')];
  assert.deepEqual(adminRows(all, '').map(p => p.name), ['Ben Okafor', 'Mike Brennan', 'Rachel Owens', 'Sarah Lindqvist']);
  assert.equal(adminRows(all, '  ').length, 4);
  assert.deepEqual(adminRows(all, 'RA').map(p => p.name), ['Rachel Owens', 'Sarah Lindqvist']);
  assert.deepEqual(adminRows(all, ' ben ').map(p => p.name), ['Ben Okafor']);
  assert.deepEqual(adminRows(all, 'zzz'), []);
});

test('rows: leaves the list it was given alone', () => {
  const all = [person('B'), person('A')];
  adminRows(all, '');
  assert.deepEqual(all.map(p => p.name), ['B', 'A']);
});

test('summary', () => {
  assert.equal(adminSummary([{ has_login: true }, { has_login: true }, { has_login: false }]), '3 people · 2 can sign in · 1 without a password');
  assert.equal(adminSummary([{ has_login: true }]), '1 person · 1 can sign in');
  assert.equal(adminSummary([]), '0 people · 0 can sign in');
});
