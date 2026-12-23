import {
  Component,
  OnInit,
  inject,
  signal,
  computed,
  PLATFORM_ID,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { LmsService } from '../../core/services/lms.service';
import { NotificationService } from '../../core/services/notification.service';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { Topic } from '../../core/interfaces/Topic';
import { CourseLevel } from '../../core/interfaces/CourseLevel';
import { Role } from '../../core/interfaces/Role';
import { SessionSyllabus } from '../../core/interfaces/SessionSyllabus';
import { SessionSyllabusComponent } from '../../shared/components/session-syllabus/session-syllabus.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { latestRequest } from '../../core/utils/latest-request';

@Component({
  selector: 'app-courses',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    LoadErrorComponent,
    CommonModule,
    FormsModule,
    ProgressSpinnerModule,
    DialogModule,
    ButtonModule,
    SessionSyllabusComponent,
  ],
  templateUrl: './courses.component.html',
  styleUrl: './courses.component.scss',
})
export class CoursesComponent implements OnInit {
  private lmsService = inject(LmsService);
  private notify = inject(NotificationService);
  private platformId = inject(PLATFORM_ID);
  private auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);

  topics = signal<Topic[]>([]);
  loading = signal<boolean>(false);
  saving = signal<boolean>(false);
  searchQuery = signal<string>('');
  collapsedTopics = signal<Set<number>>(new Set());

  // Modals
  showTopicModal = signal(false);
  showLevelModal = signal(false);

  editingTopic = signal<Topic | null>(null);
  selectedTopic = signal<Topic | null>(null);
  editingLevel = signal<CourseLevel | null>(null);

  // Topic Form
  topicCode = signal('');
  topicName = signal('');
  topicDescription = signal('');

  // Level Form
  levelNumber = signal<number>(1);
  levelTitle = signal('');
  levelDescription = signal('');
  levelSessionCount = signal<number>(12);

  readonly isAdmin = computed(() => this.auth.hasRole(Role.Admin));

  // ─── Course content (per-level syllabus) ──────────────────────────────────
  /**
   * Sessions open in a dialog rather than inside the card. The level cards sit
   * in a three-column grid, so expanding one in place reflows every card after
   * it; a dialog also gives twelve sessions of syllabus room to scroll.
   */
  showSyllabusModal = signal(false);
  syllabusLevel = signal<CourseLevel | null>(null);
  syllabusTopic = signal<Topic | null>(null);
  syllabus = signal<SessionSyllabus[]>([]);
  loadingSyllabus = signal<boolean>(false);
  /** The level's sessions could not be read: said, with a retry. */
  readonly syllabusFailed = signal(false);
  private readonly syllabusRequest = latestRequest();
  /** Cached per level, so reopening does not refetch. */
  private syllabusCache = new Map<number, SessionSyllabus[]>();
  /** Session numbers currently expanded in the list. */
  private expandedSessions = signal<ReadonlySet<number>>(new Set<number>());

  readonly filteredTopics = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const list = this.topics();
    if (!q) return list;

    return list.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q) ||
        t.levels?.some(
          (l) =>
            l.title.toLowerCase().includes(q) ||
            l.description.toLowerCase().includes(q) ||
            `level ${l.level}`.includes(q)
        )
    );
  });

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.loadTopics();
    }
  }

  /** The list could not be loaded; said, rather than shown as empty. */
  readonly loadFailed = signal(false);

  loadTopics(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.lmsService.getTopics().subscribe({
      next: (data) => {
        this.topics.set(data || []);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadFailed.set(true);
      },
    });
  }

  openCreateTopicModal(): void {
    this.editingTopic.set(null);
    this.topicCode.set('');
    this.topicName.set('');
    this.topicDescription.set('');
    this.showTopicModal.set(true);
  }

  openEditTopicModal(topic: Topic): void {
    this.editingTopic.set(topic);
    this.topicCode.set(topic.code);
    this.topicName.set(topic.name);
    this.topicDescription.set(topic.description || '');
    this.showTopicModal.set(true);
  }

  openCreateLevelModal(topic: Topic): void {
    this.selectedTopic.set(topic);
    this.editingLevel.set(null);
    const nextLvl =
      topic.levels && topic.levels.length > 0
        ? Math.max(...topic.levels.map((l) => l.level)) + 1
        : 1;
    this.levelNumber.set(nextLvl);
    this.levelTitle.set(`${topic.name} Level ${nextLvl}`);
    this.levelDescription.set(`${topic.name} course level ${nextLvl}`);
    this.levelSessionCount.set(12);
    this.showLevelModal.set(true);
  }

  openEditLevelModal(topic: Topic, level: CourseLevel): void {
    this.selectedTopic.set(topic);
    this.editingLevel.set(level);
    this.levelNumber.set(level.level);
    this.levelTitle.set(level.title);
    this.levelDescription.set(level.description);
    this.levelSessionCount.set(level.sessionCount);
    this.showLevelModal.set(true);
  }

  async askToDelete(target: {
    type: 'topic' | 'level';
    id: number;
    topicId?: number;
    name: string;
  }): Promise<void> {
    const confirmed = await this.confirm.ask({
      header: 'Confirm Delete',
      message:
        target.type === 'topic'
          ? `Are you sure you want to delete this topic: ${target.name}? Its levels and their class plans are deleted with it. This action cannot be undone.`
          : `Are you sure you want to delete this level: ${target.name}? This action cannot be undone.`,
      acceptLabel: `Delete ${target.type === 'topic' ? 'Topic' : 'Level'}`,
      rejectLabel: 'Cancel',
      danger: true,
    });
    if (confirmed) this.delete(target);
  }

  saveTopic(): void {
    const code = this.topicCode().trim();
    const name = this.topicName().trim();
    const description = this.topicDescription().trim();

    if (!code || !name) {
      this.notify.showWarn('Topic code and name are required.');
      return;
    }

    this.saving.set(true);
    const payload = { code, name, description };

    if (this.editingTopic()) {
      this.lmsService.updateTopic(this.editingTopic()!.id, payload).subscribe({
        next: () => {
          this.notify.showSuccess('Topic updated successfully.');
          this.saving.set(false);
          this.showTopicModal.set(false);
          this.loadTopics();
        },
        error: () => this.saving.set(false),
      });
    } else {
      this.lmsService.createTopic(payload).subscribe({
        next: () => {
          this.notify.showSuccess('Topic created successfully.');
          this.saving.set(false);
          this.showTopicModal.set(false);
          this.loadTopics();
        },
        error: () => this.saving.set(false),
      });
    }
  }

  saveLevel(): void {
    const topic = this.selectedTopic();
    if (!topic) return;

    const level = Number(this.levelNumber());
    const sessionCount = Number(this.levelSessionCount());
    const title = this.levelTitle().trim();
    const description = this.levelDescription().trim();

    if (!title || !level || !sessionCount) {
      this.notify.showWarn('Please fill in all required level fields.');
      return;
    }

    this.saving.set(true);
    const payload = { level, sessionCount, title, description };

    if (this.editingLevel()) {
      this.lmsService.updateCourseLevel(topic.id, this.editingLevel()!.id, payload).subscribe({
        next: () => {
          this.notify.showSuccess('Level updated successfully.');
          this.saving.set(false);
          this.showLevelModal.set(false);
          this.loadTopics();
        },
        error: () => this.saving.set(false),
      });
    } else {
      this.lmsService.createCourseLevel(topic.id, payload).subscribe({
        next: () => {
          this.notify.showSuccess('Course level created successfully.');
          this.saving.set(false);
          this.showLevelModal.set(false);
          this.loadTopics();
        },
        error: () => this.saving.set(false),
      });
    }
  }

  private delete(target: {
    type: 'topic' | 'level';
    id: number;
    topicId?: number;
    name: string;
  }): void {
    this.saving.set(true);

    if (target.type === 'topic') {
      this.lmsService.deleteTopic(target.id).subscribe({
        next: () => {
          this.notify.showSuccess(`Topic "${target.name}" deleted.`);
          this.saving.set(false);
          this.loadTopics();
        },
        error: () => this.saving.set(false),
      });
    } else if (target.type === 'level' && target.topicId) {
      this.lmsService.deleteCourseLevel(target.topicId, target.id).subscribe({
        next: () => {
          this.notify.showSuccess(`Course level deleted.`);
          this.saving.set(false);
          this.loadTopics();
        },
        error: () => this.saving.set(false),
      });
    }
  }

  toggleTopicCollapse(topicId: number): void {
    this.collapsedTopics.update((set) => {
      const next = new Set(set);
      if (next.has(topicId)) next.delete(topicId);
      else next.add(topicId);
      return next;
    });
  }

  /**
   * Opens a course level's sessions in a dialog. The syllabus is fetched once
   * per level and kept, so reopening is instant.
   */
  openSyllabus(topic: Topic, level: CourseLevel): void {
    this.syllabusTopic.set(topic);
    this.syllabusLevel.set(level);
    this.expandedSessions.set(new Set<number>());
    this.showSyllabusModal.set(true);

    const cached = this.syllabusCache.get(level.id);
    if (cached) {
      this.syllabusRequest.cancel();
      this.loadingSyllabus.set(false);
      this.syllabusFailed.set(false);
      this.syllabus.set(cached);
      return;
    }

    this.syllabus.set([]);
    this.syllabusFailed.set(false);
    this.loadingSyllabus.set(true);
    this.lmsService
      .getCourseLevelSyllabus(topic.id, level.id)
      // Only the level open now: an older answer arriving late is dropped.
      .pipe(this.syllabusRequest.latest())
      .subscribe({
        next: (sessions) => {
          this.syllabusCache.set(level.id, sessions || []);
          this.syllabus.set(sessions || []);
          this.loadingSyllabus.set(false);
        },
        // Not "no session content has been added", which a failure used to read as.
        error: () => {
          this.loadingSyllabus.set(false);
          this.syllabusFailed.set(true);
        },
      });
  }

  retrySyllabus(): void {
    const topic = this.syllabusTopic();
    const level = this.syllabusLevel();
    if (topic && level) this.openSyllabus(topic, level);
  }

  closeSyllabus(): void {
    this.showSyllabusModal.set(false);
    this.syllabusLevel.set(null);
    this.syllabusTopic.set(null);
  }

  readonly syllabusWithParentCopy = computed(
    () => this.syllabus().filter((s) => !!s.parentSummary).length
  );

  isSessionExpanded(sessionNumber: number): boolean {
    return this.expandedSessions().has(sessionNumber);
  }

  toggleSession(sessionNumber: number): void {
    const next = new Set(this.expandedSessions());
    if (next.has(sessionNumber)) {
      next.delete(sessionNumber);
    } else {
      next.add(sessionNumber);
    }
    this.expandedSessions.set(next);
  }

  expandAll(): void {
    this.collapsedTopics.set(new Set());
  }

  collapseAll(): void {
    const allIds = this.topics().map((t) => t.id);
    this.collapsedTopics.set(new Set(allIds));
  }

  isCollapsed(topicId: number): boolean {
    return this.collapsedTopics().has(topicId);
  }

  getTopicBadgeClass(code: string): string {
    const c = (code || '').toUpperCase();
    if (c === 'PY') return 'topic-py-badge';
    if (c === 'AR') return 'topic-ma-badge';
    if (c === 'WEB') return 'topic-wd-badge';
    if (c === 'AI') return 'topic-ai-badge';
    return 'topic-default-badge';
  }
}
