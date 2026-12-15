import { mockApi } from './support/api';
import { signIn } from './support/session';
import { expect, test } from './support/test';

/**
 * The picker's list is a flex column of fixed height that scrolls. With a real
 * school's roll in it — two hundred and more — every row used to shrink below
 * the height of its own content, so names and emails ran over the row's edge
 * and, on a phone, the group chips and the tick of each row slid underneath the
 * next one: the circle a person tapped beside a name belonged to the child
 * above it. A handful of students never showed it, which is how it shipped.
 */
const MANY = Array.from({ length: 219 }, (_, i) => ({
  id: 1000 + i,
  name: `Student number ${i + 1}`,
  email: `student.${i + 1}@example.test`,
  role: 'Student',
  groups: [
    {
      groupId: 7,
      groupName: 'WEB-011',
      groupStatus: 'Running',
      renewalDue: false,
      renewalHandled: false,
    },
  ],
}));

test('every row of a long student list holds its own email, groups and tick', async ({ page }) => {
  await signIn(page, 'Admin');
  await mockApi(page, { 'GET /students': MANY });
  await page.goto('/groups/3');

  await page
    .getByRole('button', { name: /Add Student$/ })
    .first()
    .click();
  const picker = page.locator('app-student-picker');
  await expect(picker.getByText('Tick all 219')).toBeVisible();

  const rows = picker.locator('.picker__row');
  for (let i = 0; i < 4; i++) {
    const row = rows.nth(i);
    const box = (await row.boundingBox())!;
    const next = (await rows.nth(i + 1).boundingBox())!;

    // Rows follow one another; none is squeezed under the next.
    expect(next.y).toBeGreaterThanOrEqual(box.y + box.height - 1);

    for (const part of ['.picker__email', '.picker__group', '.picker__tick']) {
      const inner = (await row.locator(part).first().boundingBox())!;
      expect(inner.y, `${part} of row ${i + 1} starts inside it`).toBeGreaterThanOrEqual(box.y - 1);
      expect(inner.y + inner.height, `${part} of row ${i + 1} ends inside it`).toBeLessThanOrEqual(
        box.y + box.height + 1
      );
    }
  }
  await expect(rows.first().getByText('WEB-011')).toBeVisible();

  // Ticking a row fills its own circle, and nobody else's.
  await rows.nth(1).click();
  await expect(rows.nth(1).locator('.picker__tick--on')).toBeVisible();
  await expect(rows.nth(0).locator('.picker__tick--on')).toHaveCount(0);
  await expect(rows.nth(2).locator('.picker__tick--on')).toHaveCount(0);
  await expect(picker.getByText('1 ticked')).toBeVisible();
});
