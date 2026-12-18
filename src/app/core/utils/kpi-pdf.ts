import type { jsPDF } from 'jspdf';
import {
  InstructorKpi,
  KPI_BAND_LABELS,
  KPI_INDICATORS,
  KpiBand,
  KpiIndicatorKey,
  KpiMonth,
} from '../interfaces/InstructorKpi';
import { formatPercent, indicatorBasis, monthLabel } from './kpi.utils';
import { displayDate } from './date.utils';

/**
 * Instructor KPI sheets for the owner: one page per instructor, and for the
 * whole school a summary in front of them. A4 portrait in points, in the house
 * style of the monthly report.
 *
 * One month only. There is no trend here on purpose: the owner is sent this to
 * answer "how did November go", and a table of the last six months answered a
 * different question badly — six columns of percentages with no room to say
 * what any of them were counted from.
 *
 * What replaced it is the arithmetic. Each indicator shows the points it
 * contributed towards the overall, so the page says where a score was lost
 * rather than leaving the owner to work it out from three percentages and a set
 * of weights. The points are worked out the way the server works out the
 * overall — see `contributions` — so the three of them always add up to the
 * figure in the headline.
 *
 * Every adjustment is printed with the figure it replaced, who made it and
 * why: a report that hides its edits is not one an owner can rely on.
 */

export const PAGE_WIDTH = 595;
export const PAGE_HEIGHT = 842;

const MARGIN = 46;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const FOOTER_TOP = PAGE_HEIGHT - 52;

/** The meter: thin, so the page reads as a report rather than a dashboard. */
const METER_HEIGHT = 9;

type Rgb = [number, number, number];
const INK: Rgb = [0x11, 0x18, 0x27];
const BODY: Rgb = [0x37, 0x41, 0x51];
const MUTED: Rgb = [0x5f, 0x66, 0x73];
const BRAND: Rgb = [0x1a, 0x2b, 0x4c];
const ACCENT: Rgb = [0x3e, 0x6d, 0xb5];
const RULE: Rgb = [0xe5, 0xe7, 0xeb];
const SHADE: Rgb = [0xf6, 0xf7, 0xf9];
const GOLD: Rgb = [0xb5, 0x47, 0x08];
const PAPER: Rgb = [0xff, 0xff, 0xff];
const BAND_INK: Record<KpiBand, Rgb> = {
  Excellent: [0x02, 0x7a, 0x48],
  Good: [0x3e, 0x6d, 0xb5],
  NeedsAttention: [0xb4, 0x23, 0x18],
};

interface Cursor {
  doc: jsPDF;
  y: number;
}

/**
 * One indicator's share of the overall.
 *
 * The server drops an indicator with nothing to measure and divides by the
 * weights that are left (`InstructorKpis.Overall`), so a month with no classes
 * assigned is scored on reports and registers alone. The same has to happen
 * here, or the points would not add up to the headline — which is the one way
 * a page like this loses an owner's trust for good.
 */
export interface Contribution {
  key: KpiIndicatorKey;
  label: string;
  value: number | null;
  /** The weight actually applied, after the unmeasured ones are dropped. */
  weight: number;
  /** `value` x `weight` / 100. These sum to the overall. */
  points: number | null;
}

export function contributions(month: KpiMonth, kpi: InstructorKpi): Contribution[] {
  const parts = KPI_INDICATORS.map(({ key, label }) => ({
    key,
    label,
    value: kpi[key].value,
    configured: month.settings.weights[key],
  }));

  const counted = parts.filter((p) => p.value !== null && p.configured > 0);
  const total = counted.reduce((sum, p) => sum + p.configured, 0);

  return parts.map((p) => {
    const counts = p.value !== null && p.configured > 0 && total > 0;
    const weight = counts ? (p.configured / total) * 100 : 0;
    return {
      key: p.key,
      label: p.label,
      value: p.value,
      weight,
      points: counts ? (p.value! * weight) / 100 : null,
    };
  });
}

export function kpiSheetFileName(kpi: InstructorKpi): string {
  return `KPI-${safe(kpi.instructorName)}-${kpi.month}.pdf`;
}

export function kpiMonthFileName(month: string): string {
  return `KPI-all-instructors-${month}.pdf`;
}

/** One instructor's month. */
export function drawInstructorSheet(doc: jsPDF, month: KpiMonth, kpi: InstructorKpi): void {
  const cursor: Cursor = { doc, y: 0 };
  drawMasthead(cursor, 'Instructor KPI Report', month);
  drawHeadline(cursor, kpi);
  drawIndicators(cursor, month, kpi);
  drawNotes(cursor, month, kpi);
}

/** Every instructor: the school at a glance, the table, then a page each. */
export function drawMonthReport(doc: jsPDF, month: KpiMonth): void {
  const cursor: Cursor = { doc, y: 0 };
  drawMasthead(cursor, 'Instructor KPIs — All Instructors', month);
  drawSchoolAtAGlance(cursor, month);
  drawSummary(cursor, month);
  for (const kpi of month.instructors) {
    doc.addPage();
    drawInstructorSheet(doc, month, kpi);
  }
}

/** Page numbers and the date on every page; run once the pages are drawn. */
export function stampPages(doc: jsPDF, generatedOn: Date): void {
  const pages = doc.getNumberOfPages();
  const when = displayDate(generatedOn, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...RULE);
    doc.setLineWidth(1);
    doc.line(MARGIN, FOOTER_TOP, PAGE_WIDTH - MARGIN, FOOTER_TOP);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(`Generated ${when}`, MARGIN, FOOTER_TOP + 16);
    doc.text(`Page ${i} of ${pages}`, PAGE_WIDTH - MARGIN, FOOTER_TOP + 16, { align: 'right' });
  }
}

// ── Parts ───────────────────────────────────────────────────────────────────

function drawMasthead(cursor: Cursor, title: string, month: KpiMonth): void {
  const { doc } = cursor;
  doc.setFillColor(...BRAND);
  doc.rect(0, 0, PAGE_WIDTH, 96, 'F');
  doc.setFillColor(...ACCENT);
  doc.rect(0, 92, PAGE_WIDTH, 4, 'F');

  doc.setTextColor(...PAPER);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('MINDVALLEY', MARGIN, 36, { charSpace: 2.4 });
  doc.setFontSize(19);
  doc.text(title, MARGIN, 64);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(monthLabel(month.month), PAGE_WIDTH - MARGIN, 64, { align: 'right' });

  cursor.y = 122;

  // Figures from a month nobody has approved can still move; say so on the page.
  if (month.status !== 'Approved') {
    doc.setFillColor(...GOLD);
    doc.roundedRect(MARGIN, cursor.y - 13, 232, 18, 4, 4, 'F');
    doc.setTextColor(...PAPER);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('NOT YET APPROVED — FIGURES MAY CHANGE', MARGIN + 10, cursor.y);
    cursor.y += 26;
  } else {
    const approved = [...month.events].reverse().find((e) => e.action === 'Approved');
    if (approved) {
      doc.setTextColor(...MUTED);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(`Approved by ${approved.byName} on ${shortDate(approved.at)}`, MARGIN, cursor.y);
      cursor.y += 22;
    }
  }
}

function drawHeadline(cursor: Cursor, kpi: InstructorKpi): void {
  const { doc } = cursor;
  const height = 86;
  const top = cursor.y;
  doc.setFillColor(...SHADE);
  doc.setDrawColor(...RULE);
  doc.setLineWidth(1);
  doc.roundedRect(MARGIN, top, CONTENT_WIDTH, height, 8, 8, 'FD');

  // The band's colour as a stripe down the card: the one place on the page
  // where the verdict can be seen before anything is read.
  if (kpi.band) {
    doc.setFillColor(...BAND_INK[kpi.band]);
    doc.rect(MARGIN, top + 8, 3, height - 16, 'F');
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text('INSTRUCTOR', MARGIN + 18, top + 24, { charSpace: 0.6 });
  doc.text('OVERALL', PAGE_WIDTH - MARGIN - 16, top + 24, { align: 'right', charSpace: 0.6 });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...INK);
  doc.text(fit(doc, kpi.instructorName, CONTENT_WIDTH - 210), MARGIN + 18, top + 48);

  // The page's one hero figure.
  doc.setFontSize(30);
  doc.text(formatPercent(kpi.overall), PAGE_WIDTH - MARGIN - 16, top + 54, { align: 'right' });

  if (kpi.band) {
    chip(doc, PAGE_WIDTH - MARGIN - 16, top + 70, KPI_BAND_LABELS[kpi.band], BAND_INK[kpi.band]);
  }
  cursor.y = top + height + 24;
}

function drawIndicators(cursor: Cursor, month: KpiMonth, kpi: InstructorKpi): void {
  const { doc } = cursor;
  const { bands } = month.settings;
  const parts = contributions(month, kpi);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK);
  doc.text('How the overall was reached', MARGIN, cursor.y);
  cursor.y += 20;

  for (const part of parts) {
    const indicator = kpi[part.key];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...INK);
    doc.text(part.label, MARGIN, cursor.y);

    doc.setFontSize(12);
    doc.text(formatPercent(part.value), PAGE_WIDTH - MARGIN - 112, cursor.y, { align: 'right' });

    // The arithmetic, which is the thing a percentage on its own will not say:
    // what this indicator put into the overall, out of what it could have.
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text(
      part.points === null
        ? 'not measured'
        : `${round(part.points)} of ${round(part.weight)} points`,
      PAGE_WIDTH - MARGIN,
      cursor.y,
      { align: 'right' }
    );
    cursor.y += 10;

    meter(doc, MARGIN, cursor.y, CONTENT_WIDTH, part.value, bandOf(part.value, bands), bands);
    cursor.y += METER_HEIGHT + 13;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...BODY);
    doc.text(indicatorBasis(part.key, indicator.detail as never), MARGIN, cursor.y);
    cursor.y += 14;

    if (indicator.override) {
      const o = indicator.override;
      const note =
        `Adjusted from ${formatPercent(indicator.calculated)} by ${o.byName} ` +
        `on ${shortDate(o.at)}: ${o.reason}`;
      doc.setTextColor(...BODY);
      doc.setFontSize(9);
      const lines = doc.splitTextToSize(note, CONTENT_WIDTH - 12);
      doc.setFillColor(...GOLD);
      doc.rect(MARGIN, cursor.y - 9, 2, lines.length * 11 + 2, 'F');
      doc.text(lines, MARGIN + 10, cursor.y);
      cursor.y += lines.length * 11 + 6;
    }

    doc.setDrawColor(...RULE);
    doc.setLineWidth(1);
    doc.line(MARGIN, cursor.y, PAGE_WIDTH - MARGIN, cursor.y);
    cursor.y += 20;
  }

  const counted = parts.filter((p) => p.points !== null);
  const total = counted.reduce((sum, p) => sum + p.points!, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  doc.text('Overall', MARGIN, cursor.y);

  // A month with nothing in it scored nothing; it did not score zero, and the
  // headline says so with a dash. "0 of 100 points" here would contradict it.
  doc.text(
    counted.length === 0 ? 'nothing to measure' : `${round(total)} of 100 points`,
    PAGE_WIDTH - MARGIN,
    cursor.y,
    { align: 'right' }
  );
  cursor.y += 24;

  // Said only when it happened, because it is the one case where the weights
  // on the page are not the weights in the settings.
  if (counted.length > 0 && counted.length < parts.length) {
    const dropped = parts.filter((p) => p.points === null).map((p) => p.label.toLowerCase());
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    const lines = doc.splitTextToSize(
      `There was nothing to measure for ${list(dropped)} this month, so the remaining ` +
        `weights were scaled up to 100 between them.`,
      CONTENT_WIDTH
    );
    doc.text(lines, MARGIN, cursor.y);
    cursor.y += lines.length * 10 + 12;
  }
}

/** The month in words, for an owner who reads the page rather than scans it. */
function drawNotes(cursor: Cursor, month: KpiMonth, kpi: InstructorKpi): void {
  const { doc } = cursor;
  const { bands } = month.settings;
  const notes: string[] = [];

  const reports = kpi.reports.detail;
  if (reports.due === 0) {
    notes.push('No monthly reports were due.');
  } else if (reports.onTime === reports.due) {
    notes.push(`All ${reports.due} monthly reports were handed in before the month ended.`);
  } else {
    const detail = [
      reports.missing && `${reports.missing} not handed in at all`,
      reports.late && `${reports.late} handed in after the month ended`,
    ].filter(Boolean);
    notes.push(
      `Of ${reports.due} monthly reports due, ${reports.onTime} were on time` +
        (detail.length ? ` — ${detail.join(', ')}.` : '.')
    );
  }

  const registers = kpi.registers.detail;
  if (registers.taught === 0) {
    notes.push('No classes were taught.');
  } else {
    const detail = [
      registers.never && `${registers.never} still has no register`,
      registers.late && `${registers.late} taken after the window closed`,
      registers.recordedByAdmin && `${registers.recordedByAdmin} written by operations`,
    ].filter(Boolean);
    notes.push(
      `${registers.onTime} of ${registers.taught} registers were taken inside the window` +
        (detail.length ? ` — ${detail.join(', ')}.` : '.')
    );
  }

  const kept = kpi.cancellations.detail;
  if (kept.assigned > 0) {
    notes.push(
      kept.cancelledByThem === 0
        ? `None of the ${kept.assigned} classes assigned were cancelled by the instructor.`
        : `${kept.cancelledByThem} of ${kept.assigned} classes were cancelled by the instructor.`
    );
  }

  notes.push(
    `Excellent is ${bands.excellent}% and above; Good from ${bands.good}%. ` +
      'Below that is Needs attention.'
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...INK);
  doc.text('The month in words', MARGIN, cursor.y);
  cursor.y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  for (const note of notes) {
    if (cursor.y > FOOTER_TOP - 24) return;
    doc.setTextColor(...MUTED);
    doc.text('•', MARGIN + 2, cursor.y);
    doc.setTextColor(...BODY);
    const lines = doc.splitTextToSize(note, CONTENT_WIDTH - 14);
    doc.text(lines, MARGIN + 14, cursor.y);
    cursor.y += lines.length * 11 + 6;
  }
}

/**
 * The school before the individuals: the average, how many were measured, and
 * how the bands fell out. An owner who reads nothing else should still come
 * away with the shape of the month.
 */
function drawSchoolAtAGlance(cursor: Cursor, month: KpiMonth): void {
  const { doc } = cursor;
  const scored = month.instructors.filter((i) => i.overall !== null);
  const average = scored.length
    ? scored.reduce((sum, i) => sum + i.overall!, 0) / scored.length
    : null;

  const counts: Record<KpiBand, number> = { Excellent: 0, Good: 0, NeedsAttention: 0 };
  for (const i of month.instructors) {
    if (i.band) counts[i.band]++;
  }

  const top = cursor.y;
  const height = 78;
  doc.setFillColor(...SHADE);
  doc.setDrawColor(...RULE);
  doc.setLineWidth(1);
  doc.roundedRect(MARGIN, top, CONTENT_WIDTH, height, 8, 8, 'FD');

  const tiles: [string, string][] = [
    ['School average', formatPercent(average)],
    ['Instructors measured', `${scored.length} of ${month.instructors.length}`],
    ['Need attention', String(counts.NeedsAttention)],
  ];
  const column = CONTENT_WIDTH / tiles.length;
  tiles.forEach(([label, value], i) => {
    const x = MARGIN + column * i + 18;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(label.toUpperCase(), x, top + 24, { charSpace: 0.6 });
    doc.setFont('helvetica', 'bold');
    // The hero on this page is the average; the other two sit a step below it.
    doc.setFontSize(i === 0 ? 26 : 18);
    doc.setTextColor(...(i === 2 && counts.NeedsAttention > 0 ? BAND_INK.NeedsAttention : INK));
    doc.text(value, x, top + 56);

    if (i > 0) {
      doc.setDrawColor(...RULE);
      doc.setLineWidth(1);
      doc.line(MARGIN + column * i, top + 16, MARGIN + column * i, top + height - 16);
    }
  });
  cursor.y = top + height + 20;

  // Part-to-whole at a glance, named in the key beneath. Drawn only when there
  // is a whole to divide: one band fills the bar end to end and says nothing
  // the tile above it has not already said.
  const shown = (Object.keys(counts) as KpiBand[]).filter((b) => counts[b] > 0);
  const banded = shown.reduce((sum, b) => sum + counts[b], 0);
  if (shown.length > 1) {
    const bar = 8;
    const gap = 2;
    const usable = CONTENT_WIDTH - gap * (shown.length - 1);
    let x = MARGIN;
    shown.forEach((band, i) => {
      const width = Math.max((counts[band] / banded) * usable, bar);
      doc.setFillColor(...BAND_INK[band]);
      doc.roundedRect(x, cursor.y, width, bar, bar / 2, bar / 2, 'F');
      x += width + (i < shown.length - 1 ? gap : 0);
    });
    cursor.y += bar + 16;

    let keyX = MARGIN;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    for (const band of shown) {
      doc.setFillColor(...BAND_INK[band]);
      doc.circle(keyX + 3, cursor.y - 3, 3, 'F');
      const text = `${KPI_BAND_LABELS[band]} ${counts[band]}`;
      doc.setTextColor(...BODY);
      doc.text(text, keyX + 11, cursor.y);
      keyX += 11 + doc.getTextWidth(text) + 18;
    }
    cursor.y += 22;
  }

  drawSchoolIndicators(cursor, month);
}

/**
 * The three indicators for the school as a whole, counted rather than averaged.
 *
 * An average of percentages would let somebody with two classes weigh as much
 * as somebody with forty; these are the totals, so the figure is the school's
 * actual rate. It is the fastest answer on the page to the only question a
 * month's report has to settle: which of the three is the problem.
 */
function drawSchoolIndicators(cursor: Cursor, month: KpiMonth): void {
  const { doc } = cursor;
  const { bands } = month.settings;
  const all = month.instructors;

  const sum = (read: (kpi: InstructorKpi) => number) => all.reduce((t, k) => t + read(k), 0);
  const rate = (part: number, whole: number) => (whole === 0 ? null : (part / whole) * 100);

  const reportsDue = sum((k) => k.reports.detail.due);
  const reportsOnTime = sum((k) => k.reports.detail.onTime);
  const taught = sum((k) => k.registers.detail.taught);
  const registersOnTime = sum((k) => k.registers.detail.onTime);
  const assigned = sum((k) => k.cancellations.detail.assigned);
  const cancelled = sum((k) => k.cancellations.detail.cancelledByThem);

  const rows: [string, number | null, string][] = [
    [
      'Monthly reports on time',
      rate(reportsOnTime, reportsDue),
      reportsDue === 0
        ? 'No reports were due'
        : `${reportsOnTime} of ${reportsDue} handed in before the month ended`,
    ],
    [
      'Registers on time',
      rate(registersOnTime, taught),
      taught === 0
        ? 'No classes were taught'
        : `${registersOnTime} of ${taught} taken inside the window`,
    ],
    [
      'Classes kept',
      rate(assigned - cancelled, assigned),
      assigned === 0
        ? 'No classes were assigned'
        : `${cancelled} of ${assigned} cancelled by an instructor`,
    ],
  ];

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK);
  doc.text('Where the school stands', MARGIN, cursor.y);
  cursor.y += 20;

  for (const [label, value, basis] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    doc.text(label, MARGIN, cursor.y);
    doc.setFontSize(11);
    doc.text(formatPercent(value), PAGE_WIDTH - MARGIN, cursor.y, { align: 'right' });
    cursor.y += 10;

    meter(doc, MARGIN, cursor.y, CONTENT_WIDTH, value, bandOf(value, bands), bands);
    cursor.y += METER_HEIGHT + 12;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text(basis, MARGIN, cursor.y);
    cursor.y += 25;
  }
  cursor.y += 2;
}

function drawSummary(cursor: Cursor, month: KpiMonth): void {
  const { doc } = cursor;
  const { weights, bands } = month.settings;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  const intro =
    `Overall = reports ${weights.reports}% + registers ${weights.registers}% + ` +
    `classes kept ${weights.cancellations}%. Excellent from ${bands.excellent}%, ` +
    `Good from ${bands.good}%. Worst first. An asterisk marks a figure an admin ` +
    `adjusted; each instructor's page says why, and shows the points every figure ` +
    `contributed.`;
  const lines = doc.splitTextToSize(intro, CONTENT_WIDTH);
  doc.text(lines, MARGIN, cursor.y);
  cursor.y += lines.length * 11 + 14;

  const columns = [
    { title: 'Instructor', x: MARGIN + 8, align: 'left' as const },
    ...KPI_INDICATORS.map((ind, i) => ({
      title: ind.short,
      x: MARGIN + 190 + i * 56,
      align: 'right' as const,
    })),
    { title: 'Overall', x: MARGIN + 190 + 3 * 56 + 6, align: 'right' as const },
    { title: 'Band', x: PAGE_WIDTH - MARGIN - 8, align: 'right' as const },
  ];

  const header = () => {
    doc.setFillColor(...BRAND);
    doc.rect(MARGIN, cursor.y, CONTENT_WIDTH, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...PAPER);
    for (const c of columns) doc.text(c.title, c.x, cursor.y + 13, { align: c.align });
    cursor.y += 20;
  };
  header();

  // Worst first: the rows an owner needs are the ones at the bottom of an
  // alphabetical list, and a page that buries them has made them optional
  // reading. A month with nothing to measure sorts last rather than first.
  const ranked = [...month.instructors].sort(
    (a, b) =>
      (a.overall ?? 101) - (b.overall ?? 101) || a.instructorName.localeCompare(b.instructorName)
  );

  ranked.forEach((kpi, r) => {
    if (cursor.y + 22 > FOOTER_TOP - 10) {
      doc.addPage();
      cursor.y = MARGIN;
      header();
    }
    if (r % 2 === 1) {
      doc.setFillColor(...SHADE);
      doc.rect(MARGIN, cursor.y, CONTENT_WIDTH, 22, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    doc.text(fit(doc, kpi.instructorName, 172), columns[0].x, cursor.y + 14);
    KPI_INDICATORS.forEach(({ key }, i) => {
      const ind = kpi[key];
      doc.text(
        formatPercent(ind.value) + (ind.override ? '*' : ''),
        columns[i + 1].x,
        cursor.y + 14,
        { align: 'right' }
      );
    });
    doc.setFont('helvetica', 'bold');
    doc.text(formatPercent(kpi.overall), columns[4].x, cursor.y + 14, { align: 'right' });
    if (kpi.band) {
      chip(doc, columns[5].x, cursor.y + 14, KPI_BAND_LABELS[kpi.band], BAND_INK[kpi.band]);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...MUTED);
      doc.text('No data', columns[5].x, cursor.y + 14, { align: 'right' });
    }
    cursor.y += 22;
  });
}

// ── Marks ───────────────────────────────────────────────────────────────────

/**
 * A meter: the figure as a filled track, with the two band cut-offs marked on
 * it, so 80% can be seen as near or far from where it needed to be.
 *
 * The track is a pale step of the fill's own colour rather than a flat grey, so
 * the band reads across the whole bar and not only across the filled part.
 */
function meter(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  value: number | null,
  band: KpiBand | null,
  bands: { excellent: number; good: number }
): void {
  const colour = band ? BAND_INK[band] : MUTED;
  const radius = METER_HEIGHT / 2;

  doc.setFillColor(...tint(colour, 0.86));
  doc.roundedRect(x, y, width, METER_HEIGHT, radius, radius, 'F');

  if (value !== null && value > 0) {
    // Below its own height a rounded rectangle degenerates, so the shortest
    // mark the meter can draw is a dot.
    const filled = Math.max((Math.min(value, 100) / 100) * width, METER_HEIGHT);
    doc.setFillColor(...colour);
    doc.roundedRect(x, y, filled, METER_HEIGHT, radius, radius, 'F');
  }

  // The cut-offs, as hairlines in the paper colour: recessive, and legible
  // whether they fall on the filled part or the track.
  doc.setDrawColor(...PAPER);
  doc.setLineWidth(1);
  for (const at of [bands.good, bands.excellent]) {
    if (at <= 0 || at >= 100) continue;
    const tick = x + (at / 100) * width;
    doc.line(tick, y, tick, y + METER_HEIGHT);
  }
}

/** The band as a filled pill with its name in it, never colour on its own. */
function chip(doc: jsPDF, xRight: number, baseline: number, label: string, colour: Rgb): void {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  const width = doc.getTextWidth(label) + 16;
  doc.setFillColor(...colour);
  doc.roundedRect(xRight - width, baseline - 8.5, width, 12, 6, 6, 'F');
  doc.setTextColor(...PAPER);
  doc.text(label, xRight - width / 2, baseline, { align: 'center' });
}

// ── Helpers ─────────────────────────────────────────────────────────────────

/** A paler step of a colour: `amount` of the way to white. */
function tint(colour: Rgb, amount: number): Rgb {
  return colour.map((c) => Math.round(c + (255 - c) * amount)) as Rgb;
}

function bandOf(value: number | null, bands: { excellent: number; good: number }): KpiBand | null {
  if (value === null) return null;
  if (value >= bands.excellent) return 'Excellent';
  if (value >= bands.good) return 'Good';
  return 'NeedsAttention';
}

/** Whole numbers where they are whole, one decimal where they are not. */
function round(value: number): string {
  const r = Math.round(value * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** "reports", or "reports and registers". */
function list(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function fit(doc: jsPDF, text: string, width: number): string {
  if (doc.getTextWidth(text) <= width) return text;
  let cut = text;
  while (cut.length > 1 && doc.getTextWidth(cut + '…') > width) cut = cut.slice(0, -1);
  return cut + '…';
}

function shortDate(iso: string): string {
  return displayDate(iso, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function safe(name: string): string {
  return name
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}
