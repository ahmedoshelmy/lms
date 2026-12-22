import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Payment } from '../interfaces/Ledger';
import {
  RECEIPT_HEIGHT,
  RECEIPT_WIDTH,
  ReceiptParty,
  drawReceipt,
  receiptFileName,
} from '../utils/receipt-pdf';

/** Receipts as PDF, made in the browser; jsPDF is loaded on demand. */
@Injectable({ providedIn: 'root' })
export class ReceiptPdfService {
  private readonly platformId = inject(PLATFORM_ID);

  async save(payment: Payment, party: ReceiptParty): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'pt',
      format: [RECEIPT_WIDTH, RECEIPT_HEIGHT],
      compress: true,
    });
    drawReceipt(doc, payment, party);
    const url = URL.createObjectURL(doc.output('blob'));
    const link = document.createElement('a');
    link.href = url;
    link.download = receiptFileName(payment);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
