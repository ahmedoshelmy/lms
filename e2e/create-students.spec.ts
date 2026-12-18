import { mockApi } from './support/api';
import { FIXTURES } from './support/fixtures';
import { expectAccessible } from './support/a11y';
import { signIn } from './support/session';
import { expect, test } from './support/test';

/**
 * A school takes in a class, not a child. These cover the two batch paths the
 * one-at-a-time forms replaced, and run axe over the form itself -- it only
 * exists after a click, so the page sweep never sees it.
 */
test('operations creates several students in one request', async ({ page }) => {
  await signIn(page, 'Admin');
  const requests = await mockApi(page, {
    'GET /students': [{ id: 20, name: 'Sara Ahmed', email: 'sara@example.test', role: 'Student' }],
    'POST /students/batch': {
      created: [
        { id: 90, name: 'Yehia Tarek' },
        { id: 91, name: 'Lilly Mohamed' },
      ],
      addedToGroups: 1,
    },
  });
  await page.goto('/students');

  await page.getByRole('button', { name: 'Add Several' }).click();
  const form = page.getByRole('dialog');
  await expect(form.getByText('students will be created')).toBeHidden();

  await form.getByLabel('Name, row 1').fill('Yehia Tarek');
  await form.getByLabel('Phone, row 1').fill('01001234567');
  await form.getByLabel('Name, row 2').fill('Lilly Mohamed');
  await expect(form.getByText('2 students will be created')).toBeVisible();

  // The form a person has to read is checked too, not just the page behind it.
  await expectAccessible(page);

  await form.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByText('2 students created.')).toBeVisible();

  const sent = requests.find((r) => r.method() === 'POST' && r.url().includes('/students/batch'))!;
  const body = sent.postDataJSON() as { students: { name: string; phone?: string }[] };
  expect(body.students).toHaveLength(2);
  expect(body.students[0]).toMatchObject({ name: 'Yehia Tarek', phone: '01001234567' });
  expect(body.students[1]).toMatchObject({ name: 'Lilly Mohamed' });
});

test('a row can be dropped before anyone is created', async ({ page }) => {
  await signIn(page, 'Admin');
  await mockApi(page, { 'GET /students': [] });
  await page.goto('/students');

  await page.getByRole('button', { name: 'Add Several' }).click();
  const form = page.getByRole('dialog');

  await form.getByLabel('Name, row 1').fill('Yehia Tarek');
  await form.getByLabel('Name, row 2').fill('Typed by mistake');
  await expect(form.getByText('2 students will be created')).toBeVisible();

  await form.getByRole('button', { name: 'Remove row 2' }).click();
  await expect(form.getByText('1 student will be created')).toBeVisible();
});

/**
 * A select's list hangs off <body>, so its width comes from its own longest
 * option rather than from the field it belongs to. A long group name then grew
 * the list past the edge of a phone screen, where the names at the end of it
 * could not be read.
 */
test('a long option does not push a dropdown off a phone screen', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'about the phone size');
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page, 'Admin');

  const base = FIXTURES['GET /groups/options'] as Record<string, unknown>[];
  await mockApi(page, {
    'GET /students': [{ id: 20, name: 'Sara Ahmed', email: 'sara@example.test', role: 'Student' }],
    'GET /groups/options': [
      ...base,
      { ...base[0], id: 99, name: 'Python Level 1 — Saturday morning, Maadi branch' },
    ],
  });
  await page.goto('/students');

  await page.locator('p-select').first().click();
  const panel = page.locator('.p-select-overlay');
  await expect(panel).toBeVisible();

  const screen = await page.evaluate(() => document.documentElement.clientWidth);
  const box = (await panel.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(screen);
  await expect(panel.getByText('Python Level 1 — Saturday morning, Maadi branch')).toBeVisible();
});
