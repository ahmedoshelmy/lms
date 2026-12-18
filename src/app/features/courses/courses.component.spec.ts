import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CourseLevel } from '../../core/interfaces/CourseLevel';
import { SessionSyllabus } from '../../core/interfaces/SessionSyllabus';
import { Topic } from '../../core/interfaces/Topic';
import { AuthService } from '../../core/services/auth.service';
import { LmsService } from '../../core/services/lms.service';
import { NotificationService } from '../../core/services/notification.service';
import { CoursesComponent } from './courses.component';

function render(getCourseLevelSyllabus: (topicId: number, levelId: number) => unknown) {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: LmsService,
        useValue: new Proxy(
          { getCourseLevelSyllabus },
          {
            get: (target, key) =>
              (target as Record<string | symbol, unknown>)[key] ?? (() => of([])),
          }
        ),
      },
      { provide: NotificationService, useValue: { showSuccess: vi.fn(), showWarn: vi.fn() } },
      { provide: AuthService, useValue: { hasRole: () => true } },
    ],
  });
  const fixture = TestBed.createComponent(CoursesComponent);
  return { fixture, page: fixture.componentInstance };
}

const topic = { id: 1, name: 'Python' } as unknown as Topic;
const level = (id: number) => ({ id, level: id }) as unknown as CourseLevel;
const lesson = (title: string) =>
  ({ id: 1, sessionNumber: 1, title }) as unknown as SessionSyllabus;

describe("CoursesComponent showing a level's sessions", () => {
  it('says they could not be loaded, rather than that none were added, and retries', () => {
    const load = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValue(of([lesson('Loops')]));
    const { page } = render(load);

    page.openSyllabus(topic, level(2));
    expect(page.syllabusFailed()).toBe(true);

    page.retrySyllabus();
    expect(load).toHaveBeenCalledTimes(2);
    expect(page.syllabusFailed()).toBe(false);
    expect(page.syllabus().map((s) => s.title)).toEqual(['Loops']);
  });

  it('keeps the spinner for the level open now when an older one answers first', () => {
    const answers = new Map([
      [2, new Subject<SessionSyllabus[]>()],
      [3, new Subject<SessionSyllabus[]>()],
    ]);
    const { page } = render((_topic, levelId) => answers.get(levelId)!);

    page.openSyllabus(topic, level(2));
    page.openSyllabus(topic, level(3));
    answers.get(2)!.next([lesson('Level 2')]);

    expect(page.loadingSyllabus()).toBe(true);
    expect(page.syllabus()).toEqual([]);

    answers.get(3)!.next([lesson('Level 3')]);
    expect(page.syllabus().map((s) => s.title)).toEqual(['Level 3']);
  });
});
