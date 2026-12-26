import { mockApi } from './support/api';
import { FIXTURES } from './support/fixtures';
import { expectAccessible } from './support/a11y';
import { expectSettled, signIn } from './support/session';
import { expect, test } from './support/test';

test('moving a group up offers its next level, filled in for each child', async ({ page }) => {
  await signIn(page, 'Admin');
  const sent = await mockApi(page, {
    'POST /groups/3/promote': FIXTURES['GET /groups/3'],
    'GET /ledger/sellers': [{ id: 5, name: 'Nadia Sales' }],
    'GET /ledger/groups/3/level-offer': {
      groupId: 3,
      groupName: 'PY-104',
      courseLevelId: 8,
      levelName: 'Python · Level 2',
      sessionCount: 8,
      startsOn: '2027-01-04',
      price: 3600,
      paymentGraceDays: 7,
      children: [
        {
          studentId: 20,
          studentName: 'Sara Ahmed',
          studentCode: 'MV-48213',
          credit: 500,
          lastDiscount: 300,
          lastDiscountReason: 'Sibling',
        },
        {
          studentId: 21,
          studentName: 'Omar Ali',
          studentCode: 'MV-51720',
          credit: 0,
          lastDiscount: 0,
          lastDiscountReason: null,
        },
      ],
    },
    'POST /ledger/groups/3/enrolments': { recorded: 1 },
  });
  await page.goto('/groups/3');
  await expectSettled(page);

  await page.getByRole('button', { name: 'Promote' }).first().click();
  await page.getByRole('button', { name: /Confirm & Generate/ }).click();

  const dialog = page.getByRole('dialog', { name: 'Record Python · Level 2' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: /Give it again/ }).click();
  await dialog.getByRole('checkbox', { name: /Omar Ali/ }).uncheck();
  await expectAccessible(page);

  await dialog.getByRole('button', { name: 'Record for 1' }).click();
  await expect(dialog).toBeHidden();
  const body = sent.find((r) => r.url().endsWith('/ledger/groups/3/enrolments'))!.postDataJSON();
  expect(body.children).toEqual([{ studentId: 20, discount: 300, discountReason: 'Sibling' }]);
});
