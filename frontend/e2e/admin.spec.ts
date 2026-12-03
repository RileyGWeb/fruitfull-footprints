// Admin (as a leader): getting someone in at group. A leader types the password someone will use (or has
// one made up), can read it back, and what they typed is what works at the door. What a member sees
// instead (nothing) is in roles.spec.ts.
import { MEMBER_PASSWORD } from './env';
import { dialog, expect, expectToast, h1, open, test } from './fixtures';

/** A browser with nobody signed in (every context here would otherwise start as the project's leader). */
const signedOut = { storageState: { cookies: [], origins: [] } };

test('types someone a password, reads it back, changes it, and each works at the door', async ({ page, qa, browser }) => {
  const person = await qa.member('Robin');
  const first = `porch-${qa.uid}-light`;
  const second = `k${qa.uid}`; // a short one is fine
  await open(page, '/admin', 'Admin');

  await test.step('find them by name: they have no password yet', async () => {
    const search = page.getByLabel('Find someone');
    await search.fill('zzz nobody');
    await expect(page.getByRole('heading', { name: 'No one by that name' })).toBeVisible();
    await search.fill(person.name);
  });
  const row = page.getByRole('listitem').filter({ hasText: person.name });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('No password yet');
  await expect(row.getByRole('button', { name: /Show password/ })).toHaveCount(0);

  await test.step('a blank one, a common one and someone else’s are each turned down under the field', async () => {
    await row.getByRole('button', { name: 'Give a password to QA' }).click();
    const set = dialog(page, 'Set QA’s password');
    const field = set.getByLabel('Password');
    await expect(set).toContainText('QA can open the app with it right away.');

    await set.getByRole('button', { name: 'Save password' }).click();
    await expect(set.getByRole('alert')).toHaveText('Type a password for them, or have one made up.');

    await field.fill('password123');
    await set.getByRole('button', { name: 'Save password' }).click();
    await expect(set.getByRole('alert')).toHaveText('That one’s too easy to guess. Try something longer or less common.');
    await expect(field).toHaveAttribute('aria-invalid', 'true');

    await field.fill(MEMBER_PASSWORD);
    await set.getByRole('button', { name: 'Save password' }).click();
    await expect(set.getByRole('alert')).toHaveText('Someone else already uses that password. Try another.');
  });

  await test.step('a good one saves, and the list knows they can sign in', async () => {
    const set = dialog(page, 'Set QA’s password');
    await set.getByLabel('Password').fill(first);
    const patch = page.waitForRequest(r => /\/api\/members\/\d+$/.test(r.url()) && r.method() === 'PATCH');
    await set.getByRole('button', { name: 'Save password' }).click();
    expect((await patch).postDataJSON()).toEqual({ password: first });
    await expectToast(page, 'QA’s password is set');
    await expect(set).toHaveCount(0);
    await expect(row).not.toContainText('No password yet');
  });

  await test.step('“Show password” reads back what was typed', async () => {
    const reveal = page.waitForRequest(r => /\/api\/members\/\d+\/password\/reveal$/.test(r.url()));
    await row.getByRole('button', { name: 'Show password for QA' }).click();
    expect((await reveal).method()).toBe('POST'); // never a GET: the offline copy of the API would keep it
    const shown = dialog(page, 'QA’s password');
    await expect(shown.getByTestId('password')).toHaveText(first);
    await shown.getByRole('button', { name: 'Done' }).click();
  });

  // A different device, a different person: the password alone says who it is.
  const them = await browser.newContext({ ...signedOut, extraHTTPHeaders: { 'X-Forwarded-For': `198.51.100.${1 + Math.floor(Math.random() * 254)}` } });
  const theirs = await them.newPage();
  const signIn = async (password: string) => {
    await theirs.getByLabel('Your password').fill(password);
    await theirs.getByRole('button', { name: 'Open', exact: true }).click();
  };
  try {
    await test.step('what was typed signs them in', async () => {
      await theirs.goto('/people');
      await signIn(first);
      await expect(h1(theirs, 'Our group')).toBeVisible();
      await expect(theirs.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0); // a member has no Admin
    });

    await test.step('changing it replaces the old one and signs them out', async () => {
      await row.getByRole('button', { name: 'Change password for QA' }).click();
      const set = dialog(page, 'Set QA’s password');
      await expect(set).toContainText('Their current password stops working');
      await set.getByLabel('Password').fill(second);
      await set.getByRole('button', { name: 'Save password' }).click();
      await expectToast(page, 'QA’s password is set');

      await theirs.reload();
      await expect(theirs.getByLabel('Your password')).toBeVisible();
    });

    await test.step('the new one opens the app', async () => {
      await signIn(second);
      await expect(h1(theirs, 'Our group')).toBeVisible();
    });
  } finally {
    await them.close();
  }
});

test('“make one up instead” picks an easy one, shows it, and it works', async ({ page, qa }) => {
  const person = await qa.member('Casey');
  await open(page, '/admin', 'Admin');
  await page.getByLabel('Find someone').fill(person.name);
  const row = page.getByRole('listitem').filter({ hasText: person.name });

  await row.getByRole('button', { name: 'Give a password to QA' }).click();
  const reset = page.waitForRequest(r => /\/api\/members\/\d+\/password\/reset$/.test(r.url()));
  await dialog(page, 'Set QA’s password').getByRole('button', { name: 'Make one up instead' }).click();
  expect((await reset).method()).toBe('POST');

  const shown = dialog(page, 'QA’s new password');
  await expect(shown).toContainText('It’s what they type to open the app.');
  const made = (await shown.getByTestId('password').textContent()) ?? '';
  expect(made).toMatch(/^[a-z]+-[a-z]+-\d\d$/);
  await shown.getByRole('button', { name: 'Done' }).click();
  await expect(dialog(page, 'Set QA’s password')).toHaveCount(0); // closes with it

  const kept = await qa.api.post<{ password: string }>(`/api/members/${person.id}/password/reveal`);
  expect(kept.password).toBe(made);
  await expect(row.getByRole('button', { name: 'Show password for QA' })).toBeVisible();
});

test('cancelling leaves the old password working', async ({ page, qa }) => {
  const person = await qa.member('Dana');
  const given = await qa.api.post<{ password: string }>(`/api/members/${person.id}/password/reset`);
  await open(page, '/admin', 'Admin');
  await page.getByLabel('Find someone').fill(person.name);
  const row = page.getByRole('listitem').filter({ hasText: person.name });

  await row.getByRole('button', { name: 'Change password for QA' }).click();
  const set = dialog(page, 'Set QA’s password');
  await set.getByLabel('Password').fill(`never-saved-${qa.uid}`);
  await set.getByRole('button', { name: 'Cancel' }).click();
  await expect(set).toHaveCount(0);

  const kept = await qa.api.post<{ password: string }>(`/api/members/${person.id}/password/reveal`);
  expect(kept.password).toBe(given.password);
});

test('reads back a password that was typed when the person was set up', async ({ page }) => {
  await open(page, '/admin', 'Admin');
  await page.getByLabel('Find someone').fill('Sarah');
  const row = page.getByRole('listitem').filter({ hasText: 'Sarah Lindqvist' });
  await expect(row).toContainText('Sarah Lindqvist');
  await row.getByRole('button', { name: 'Show password for Sarah' }).click();
  await expect(dialog(page, 'Sarah’s password').getByTestId('password')).toHaveText(MEMBER_PASSWORD);
});

test('Admin is one tap from the header, and the list opens Edit for role and sign-in', async ({ page, qa }) => {
  const person = await qa.member('Eli');
  await open(page, '/settings', 'Settings');
  await page.getByRole('link', { name: 'Admin', exact: true }).click();
  await expect(h1(page, 'Admin')).toBeVisible();
  await expect(page).toHaveTitle(/^Admin · /);

  await page.getByLabel('Find someone').fill(person.name);
  await page.getByRole('listitem').filter({ hasText: person.name }).getByRole('button', { name: 'Edit QA' }).click();
  await expect(dialog(page, 'Edit QA')).toBeVisible();
});
