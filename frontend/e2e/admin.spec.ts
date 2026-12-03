// Admin (as a leader): getting someone in at group. From one list a password is given, read back and
// replaced, and what comes up on the screen is what works at the door. What a member sees instead
// (nothing) is in roles.spec.ts.
import { MEMBER_PASSWORD } from './env';
import { dialog, expect, h1, open, test } from './fixtures';

/** A browser with nobody signed in (every context here would otherwise start as the project's leader). */
const signedOut = { storageState: { cookies: [], origins: [] } };

test('gives someone a password, reads it back, replaces it, and each works at the door', async ({ page, qa, browser }) => {
  const person = await qa.member('Robin');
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

  let first = '';
  await test.step('give them one: it comes up big enough to read out', async () => {
    const reset = page.waitForRequest(r => /\/api\/members\/\d+\/password\/reset$/.test(r.url()));
    await row.getByRole('button', { name: 'Give a password to QA' }).click();
    expect((await reset).method()).toBe('POST');
    const shown = dialog(page, 'QA’s new password');
    await expect(shown).toContainText('It’s what they type to open the app.');
    first = (await shown.getByTestId('password').textContent()) ?? '';
    expect(first).toMatch(/^[a-z]+-[a-z]+-\d\d$/);
    await shown.getByRole('button', { name: 'Done' }).click();
    await expect(shown).toHaveCount(0);
  });

  await test.step('the list knows they can sign in now, and can show it again', async () => {
    await expect(row).not.toContainText('No password yet');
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
    await test.step('what was shown signs them in', async () => {
      await theirs.goto('/people');
      await signIn(first);
      await expect(h1(theirs, 'Our group')).toBeVisible();
      await expect(theirs.getByRole('link', { name: 'Admin' })).toHaveCount(0); // a member has no Admin
    });

    let second = '';
    await test.step('a new one asks first, then replaces the old and signs them out', async () => {
      await row.getByRole('button', { name: 'Give a new password to QA' }).click();
      await dialog(page, 'Give QA a new password?').getByRole('button', { name: 'Give a new one' }).click();
      const shown = dialog(page, 'QA’s new password');
      await expect(shown).toContainText('Their old password no longer works');
      second = (await shown.getByTestId('password').textContent()) ?? '';
      expect(second).toMatch(/^[a-z]+-[a-z]+-\d\d$/);
      expect(second).not.toBe(first);
      await shown.getByRole('button', { name: 'Done' }).click();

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

test('cancelling “new password” leaves the old one working', async ({ page, qa }) => {
  const person = await qa.member('Casey', { role: 'member' });
  const given = await qa.api.post<{ password: string }>(`/api/members/${person.id}/password/reset`);
  await open(page, '/admin', 'Admin');
  await page.getByLabel('Find someone').fill(person.name);
  const row = page.getByRole('listitem').filter({ hasText: person.name });

  await row.getByRole('button', { name: 'Give a new password to QA' }).click();
  await dialog(page, 'Give QA a new password?').getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog(page, 'Give QA a new password?')).toHaveCount(0);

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
  const person = await qa.member('Dana');
  await open(page, '/settings', 'Settings');
  await page.getByRole('link', { name: 'Admin' }).click();
  await expect(h1(page, 'Admin')).toBeVisible();
  await expect(page).toHaveTitle(/^Admin · /);

  await page.getByLabel('Find someone').fill(person.name);
  await page.getByRole('listitem').filter({ hasText: person.name }).getByRole('button', { name: 'Edit QA' }).click();
  await expect(dialog(page, 'Edit QA')).toBeVisible();
});
