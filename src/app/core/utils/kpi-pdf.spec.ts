import { jsPDF } from 'jspdf';
import { describe, expect, it } from 'vitest';
import { PAGE_HEIGHT, PAGE_WIDTH, contributions, drawMonthReport, stampPages } from './kpi-pdf';
import { kpiMonth, kpiRow } from '../../testing/kpi-test-data';

/** An instructor whose month had nothing in it at all. */
function nothingMeasured() {
  const row = kpiRow({ overall: null, band: null });
  row.reports = { ...row.reports, calculated: null, value: null };
  row.registers = { ...row.registers, calculated: null, value: null };
  row.cancellations = { ...row.cancellations, calculated: null, value: null };
  return row;
}

function render(month = kpiMonth()) {
  const doc = new jsPDF({ unit: 'pt', format: [PAGE_WIDTH, PAGE_HEIGHT], compress: false });
  drawMonthReport(doc, month);
  stampPages(doc, new Date(2026, 11, 1));
  return { doc, text: doc.output() };
}

describe('the all-instructors KPI PDF', () => {
  it('has the summary page, then a page for each instructor', () => {
    const month = kpiMonth({
      instructors: [kpiRow(), kpiRow({ instructorId: 8, instructorName: 'Ali Hassan' })],
    });
    expect(render(month).doc.getNumberOfPages()).toBe(3);
  });

  it('prints every adjustment with the figure it replaced and why', () => {
    const row = kpiRow();
    row.reports = {
      ...row.reports,
      value: 100,
      override: {
        value: 100,
        reason: 'Reports were late because of the outage',
        byName: 'Sara',
        at: '2026-11-30T10:00:00Z',
      },
    };
    const { text } = render(kpiMonth({ instructors: [row] }));
    expect(text).toContain('Adjusted from 80% by Sara');
    expect(text).toContain('Reports were late because of the outage');
  });

  it('says on its face when the month is not approved yet', () => {
    expect(render().text).toContain('NOT YET APPROVED');
    expect(render(kpiMonth({ status: 'Approved' })).text).not.toContain('NOT YET APPROVED');
  });

  it('carries this month only, with no table of previous months', () => {
    // The owner is sent this to answer "how did November go". Six columns of
    // percentages answered a different question and crowded out the counts.
    expect(render().text).not.toContain('The last months');
  });

  it('shows the points each indicator put into the overall', () => {
    // 80% of 40 + 95% of 40 + 100% of 20 = 32 + 38 + 20 = 90, the headline.
    const { text } = render();
    expect(text).toContain('32 of 40 points');
    expect(text).toContain('38 of 40 points');
    expect(text).toContain('20 of 20 points');
    expect(text).toContain('90 of 100 points');
  });

  it('describes the month in words as well as figures', () => {
    const { text } = render();
    expect(text).toContain('Of 10 monthly reports due, 8 were on time');
    expect(text).toContain('19 of 20 registers were taken inside the window');
  });

  it('leads with the school before the individuals', () => {
    const month = kpiMonth({
      instructors: [
        kpiRow(),
        kpiRow({
          instructorId: 8,
          instructorName: 'Ali Hassan',
          overall: 50,
          band: 'NeedsAttention',
        }),
      ],
    });
    const { text } = render(month);
    expect(text).toContain('SCHOOL AVERAGE');
    expect(text).toContain('NEED ATTENTION');
  });

  it('ranks the summary table worst first', () => {
    const month = kpiMonth({
      instructors: [
        kpiRow({ instructorName: 'Alphabetically First', overall: 95, band: 'Excellent' }),
        kpiRow({
          instructorId: 8,
          instructorName: 'Zoe Last',
          overall: 40,
          band: 'NeedsAttention',
        }),
      ],
    });
    const { text } = render(month);
    // Both names are on the summary page; the weaker month comes first, so
    // the rows that need acting on are not buried under an alphabet.
    expect(text.indexOf('Zoe Last')).toBeLessThan(text.indexOf('Alphabetically First'));
  });
});

describe('what each indicator contributed', () => {
  it('adds up to the overall', () => {
    const month = kpiMonth();
    const total = contributions(month, month.instructors[0]).reduce(
      (sum, part) => sum + (part.points ?? 0),
      0
    );
    expect(total).toBeCloseTo(month.instructors[0].overall!, 5);
  });

  it('scales the remaining weights up when an indicator has nothing to measure', () => {
    // The server drops an unmeasured indicator and divides by the weights left
    // (InstructorKpis.Overall). If this did not, the points would not add up
    // to the headline figure the same page prints.
    const row = kpiRow();
    row.cancellations = {
      calculated: null,
      override: null,
      value: null,
      detail: { assigned: 0, cancelledByThem: 0 },
    };
    const parts = contributions(kpiMonth({ instructors: [row] }), row);
    const [reports, registers, kept] = parts;

    expect(kept.points).toBeNull();
    expect(kept.weight).toBe(0);
    // 40 and 40 of a remaining 80 become 50 and 50.
    expect(reports.weight).toBeCloseTo(50, 5);
    expect(registers.weight).toBeCloseTo(50, 5);
    expect(reports.points! + registers.points!).toBeCloseTo(87.5, 5);
  });

  it('says so on the page when the weights were scaled', () => {
    const row = kpiRow();
    row.cancellations = {
      calculated: null,
      override: null,
      value: null,
      detail: { assigned: 0, cancelledByThem: 0 },
    };
    const { text } = render(kpiMonth({ instructors: [row] }));
    expect(text).toContain('nothing to measure for classes kept');
    expect(text).toContain('scaled up to 100');
  });

  it('does not print a month with nothing in it as a zero score', () => {
    // The headline shows a dash for such a month. "0 of 100 points" beneath it
    // would read as a score of nought, which is a different thing entirely.
    const row = nothingMeasured();
    const { text } = render(kpiMonth({ instructors: [row] }));
    expect(text).toContain('nothing to measure');
    expect(text).not.toContain('0 of 100 points');
  });

  it('gives nothing to measure no points at all', () => {
    const row = nothingMeasured();
    const parts = contributions(kpiMonth({ instructors: [row] }), row);
    expect(parts.every((p) => p.points === null && p.weight === 0)).toBe(true);
  });
});
