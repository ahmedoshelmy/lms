import { expectAccessible } from './support/a11y';
import { API, mockApi } from './support/api';
import { FIXTURES } from './support/fixtures';
import { expectSettled, signIn } from './support/session';
import { expect, test } from './support/test';

/** The fixtures' class, called off. */
const CANCELLED = {
  ...(FIXTURES['GET /Schedule/sessions/7'] as Record<string, unknown>),
  status: 'Cancelled',
  cancellationCause: 'Holiday',
  cancellationReason: 'Mid-year break',
};

/**
 * A class called off that went ahead after all.
 *
 * The way back used to be a ghost "Undo" button, inside the edit form, beside
 * a solid red "Cancel this class", in a box whose words were about cancelling.
 * Nobody found it. It is now a button of its own, on the page, saying what it
 * does.
 */
test('a cancelled class can be put back on without opening the edit form', async ({ page }) => {
  await signIn(page, 'Admin');
  const sent = await mockApi(page, {
    'GET /Schedule/sessions/7': CANCELLED,
    'PUT /Schedule/sessions/7': { ...CANCELLED, status: 'Scheduled' },
  });
  await page.goto('/sessions/7');
  await expectSettled(page);

  // On the page, not behind "Edit Session".
  const restore = page.getByRole('button', { name: 'Put this class back on' }).first();
  await expect(restore).toBeVisible();

  // And the register says where to go, for somebody who came to record a
  // class that was taken.
  await expect(page.getByText('put it back on to take the register')).toBeVisible();

  await expectAccessible(page);

  // It asks first, in the shared dialog -- never window.confirm.
  await restore.click();
  await expect(page.getByRole('dialog')).toContainText('Put this class back on?');

  await page.getByRole('button', { name: 'Put it back on' }).click();
  await expectSettled(page);

  // Scheduled (SessionStatus.Scheduled === 1), because taking the register is
  // what completes a class, and the server only does that for a Scheduled one.
  const update = sent.find(
    (r) => r.method() === 'PUT' && r.url().startsWith(`${API}/Schedule/sessions/7`)
  );
  expect(update?.postDataJSON()).toMatchObject({ status: 1 });
});

test('a class that is going ahead is not offered a way to put it back on', async ({ page }) => {
  await signIn(page, 'Admin');
  await mockApi(page);
  await page.goto('/sessions/7');
  await expectSettled(page);

  await expect(page.getByRole('button', { name: 'Put this class back on' })).toHaveCount(0);
});
