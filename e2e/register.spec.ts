import { mockApi } from './support/api';
import { FIXTURES } from './support/fixtures';
import { USERS, hoursAgo, signIn } from './support/session';
import { expect, test } from './support/test';

/**
 * The fixture's class, two hours ago and taught by the instructor who signs
 * in, with nobody marked: their own register, inside the 24-hour window.
 */
function classJustTaught() {
  const base = FIXTURES['GET /Schedule/sessions/7'] as {
    attendances: { studentId: number; studentName: string }[];
  };
  return {
    ...base,
    instructorId: USERS.Instructor.id,
    startsAt: hoursAgo(2),
    endsAt: hoursAgo(0.5),
    attendances: base.attendances.map((a) => ({ ...a, status: null })),
  };
}

test('an instructor takes the register and it reaches the server whole', async ({ page }) => {
  await signIn(page, 'Instructor');
  const session = classJustTaught();
  const requests = await mockApi(page, {
    'GET /Schedule/sessions/7': session,
    'POST /Attendance/session/7': {},
  });
  await page.goto('/sessions/7');

  const save = page.getByRole('button', { name: 'Save Attendance' });
  const [first, ...rest] = session.attendances;
  await page.getByRole('button', { name: `Mark ${first.studentName} absent` }).click();
  // Not everyone yet: saving waits.
  await expect(save).toBeDisabled();
  for (const student of rest) {
    await page.getByRole('button', { name: `Mark ${student.studentName} present` }).click();
  }
  await save.click();

  await expect(page.getByText('Attendance saved')).toBeVisible();
  const sent = requests.find((r) => r.method() === 'POST')!;
  const body = sent.postDataJSON() as { studentId: number; status: number }[];
  expect(body).toHaveLength(session.attendances.length);
  expect(body[0]).toMatchObject({ studentId: first.studentId, status: 2 });
  expect(body.slice(1).every((r) => r.status === 1)).toBe(true);
});

/**
 * A class with no group keeps its own roll, so operations picks the child from
 * a list. That list hangs off <body> and takes its width from its own longest
 * name, and a child's full name runs to four or five words: on a phone it grew
 * past the edge of the screen and the names at the end could not be read.
 */
test('the student picker stays inside a phone screen', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'about the phone size');
  // The narrow end of the phones in use, where a long name runs out of room.
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page, 'Admin');
  const base = FIXTURES['GET /Schedule/sessions/7'] as Record<string, unknown>;
  await mockApi(page, {
    // No group, so the page offers the roll bar.
    'GET /Schedule/sessions/7': { ...base, groupId: null, groupName: null },
    'GET /students': [
      {
        id: 90,
        name: 'Mounira Abbas Sayed Abdelrahman Mostafa Elsayed',
        email: 'mounira.abbas@example.test',
      },
      {
        id: 91,
        name: 'Zein Waled Mohamed Mahmoud Abdelaziz Ibrahim',
        email: 'zein.waled.mohamed@example.test',
      },
    ],
  });
  await page.goto('/sessions/7');

  await page.locator('.roll-bar__select').click();
  const panel = page.locator('.p-select-overlay');
  await expect(panel).toBeVisible();

  const screen = await page.evaluate(() => document.documentElement.clientWidth);
  const box = (await panel.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(screen);
  // Both names readable, each on its own row rather than cut off.
  await expect(panel.getByText('Mounira Abbas Sayed Abdelrahman Mostafa Elsayed')).toBeVisible();
  await expect(panel.getByText('Zein Waled Mohamed Mahmoud Abdelaziz Ibrahim')).toBeVisible();
});
