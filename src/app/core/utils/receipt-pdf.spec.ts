import { describe, expect, it } from 'vitest';
import { Payment } from '../interfaces/Ledger';
import { receiptFileName, receiptLines } from './receipt-pdf';

const PAYMENT: Payment = {
  id: 4,
  receiptNumber: 1007,
  enrolmentId: 2,
  levelName: 'Python · Level 2',
  amount: 3000,
  paidOn: '2026-12-20',
  method: 'InstaPay',
  reference: 'IP-88213',
  recordedByName: 'Nour',
  recordedAt: '2026-12-20T10:00:00Z',
  reversedAt: null,
  reversedByName: null,
  reversalReason: null,
};

describe('receipt', () => {
  it('says who paid, for what, when and how', () => {
    const lines = receiptLines(PAYMENT, { studentName: 'Mariam Ali', studentCode: 'MV-48213' });

    expect(lines).toEqual([
      ['Received from', 'Mariam Ali (MV-48213)'],
      ['For', 'Python · Level 2'],
      ['Paid on', 'December 20, 2026'],
      ['Method', 'InstaPay'],
      ['Reference', 'IP-88213'],
      ['Recorded by', 'Nour'],
    ]);
    expect(receiptFileName(PAYMENT)).toBe('Receipt-1007.pdf');
  });

  it('calls money held without a level credit', () => {
    const lines = receiptLines(
      { ...PAYMENT, levelName: null, reference: null, recordedByName: null },
      { studentName: 'Mariam Ali', studentCode: null }
    );
    expect(lines[0][1]).toBe('Mariam Ali');
    expect(lines[1][1]).toBe('Credit on account');
    expect(lines).toHaveLength(4);
  });
});
