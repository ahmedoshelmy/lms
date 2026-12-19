import { FIXTURES } from './support/fixtures';
import { mockApi } from './support/api';
import { signIn } from './support/session';
import { expect, test } from './support/test';

/**
 * A group renamed for a new track (WD-095 on Programming Basics becomes
 * PB-040) is still WD-095 to the people who know it, so the old name has to
 * find it and the page has to say what it used to be called.
 */
test('the groups page finds a group by a name it used to have', async ({ page }) => {
  await signIn(page, 'Admin');
  await mockApi(page);
  await page.goto('/groups');

  await page.getByPlaceholder('Search groups...').fill('wd-095');

  await expect(page.getByRole('link', { name: 'Robotics L2 – Monday' })).toBeVisible();
  await expect(page.getByText('formerly WD-095')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Python L1 – Saturday morning' })).toHaveCount(0);
});

test('a group says under its name what it was called before', async ({ page }) => {
  await signIn(page, 'Admin');
  await mockApi(page, {
    'GET /groups/3': {
      ...(FIXTURES['GET /groups/3'] as object),
      formerNames: ['WD-090', 'WD-095'],
    },
  });
  await page.goto('/groups/3');

  await expect(page.getByText('Formerly WD-095, WD-090')).toBeVisible();
});
