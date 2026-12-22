import type { jsPDF } from 'jspdf';
import { Payment } from '../interfaces/Ledger';
import { displayDate } from './date.utils';
import { formatEgp, methodLabel } from './money.utils';

/**
 * A receipt for one payment, A5 portrait in points, in the house style of the
 * other PDFs. A reversed payment prints as reversed, with the reason, so an old
 * receipt brought back to the desk cannot pass for money still held.
 */

export const RECEIPT_WIDTH = 420;
export const RECEIPT_HEIGHT = 595;

type Rgb = [number, number, number];
const INK: Rgb = [0x11, 0x18, 0x27];
const MUTED: Rgb = [0x5f, 0x66, 0x73];
const BRAND: Rgb = [0x1a, 0x2b, 0x4c];
const PAPER: Rgb = [0xff, 0xff, 0xff];
const DANGER: Rgb = [0xb9, 0x1c, 0x1c];
const RULE: Rgb = [0xe5, 0xe7, 0xeb];

const MARGIN = 36;

export interface ReceiptParty {
  studentName: string;
  studentCode: string | null;
}

/** The lines of the receipt, label and value, in order. */
export function receiptLines(payment: Payment, party: ReceiptParty): [string, string][] {
  const lines: [string, string][] = [
    [
      'Received from',
      party.studentCode ? `${party.studentName} (${party.studentCode})` : party.studentName,
    ],
    ['For', payment.levelName ?? 'Credit on account'],
    [
      'Paid on',
      displayDate(`${payment.paidOn}T12:00:00`, { day: 'numeric', month: 'long', year: 'numeric' }),
    ],
    ['Method', methodLabel(payment.method)],
  ];
  if (payment.reference) lines.push(['Reference', payment.reference]);
  if (payment.recordedByName) lines.push(['Recorded by', payment.recordedByName]);
  return lines;
}

export function receiptFileName(payment: Payment): string {
  return `Receipt-${payment.receiptNumber}.pdf`;
}

export function drawReceipt(doc: jsPDF, payment: Payment, party: ReceiptParty): void {
  doc.setFillColor(...BRAND);
  doc.rect(0, 0, RECEIPT_WIDTH, 64, 'F');
  doc.setTextColor(...PAPER);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('MINDVALLEY', MARGIN, 38, { charSpace: 2.4 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Receipt No. ${payment.receiptNumber}`, RECEIPT_WIDTH - MARGIN, 38, { align: 'right' });

  let y = 108;
  doc.setTextColor(...MUTED);
  doc.setFontSize(10);
  doc.text('Amount received', MARGIN, y);
  y += 30;
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.text(formatEgp(payment.amount), MARGIN, y);

  y += 28;
  doc.setDrawColor(...RULE);
  doc.line(MARGIN, y, RECEIPT_WIDTH - MARGIN, y);
  y += 26;

  doc.setFontSize(10.5);
  for (const [label, value] of receiptLines(payment, party)) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...MUTED);
    doc.text(label, MARGIN, y);
    doc.setTextColor(...INK);
    doc.setFont('helvetica', 'bold');
    const wrapped = doc.splitTextToSize(value, RECEIPT_WIDTH - MARGIN * 2 - 110) as string[];
    doc.text(wrapped, MARGIN + 110, y);
    y += 20 * Math.max(1, wrapped.length);
  }

  if (payment.reversedAt) {
    y += 16;
    doc.setTextColor(...DANGER);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('REVERSED', MARGIN, y);
    y += 18;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const reason = doc.splitTextToSize(
      `This payment was reversed${payment.reversalReason ? `: ${payment.reversalReason}` : '.'} It no longer counts.`,
      RECEIPT_WIDTH - MARGIN * 2
    ) as string[];
    doc.text(reason, MARGIN, y);
  }

  doc.setTextColor(...MUTED);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Printed ${displayDate(new Date(), { day: 'numeric', month: 'long', year: 'numeric' })}`,
    MARGIN,
    RECEIPT_HEIGHT - 30
  );
}
