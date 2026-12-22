import { ChargeStatus, Payment, PaymentMethod } from '../interfaces/Ledger';

/** "EGP 3,000" or "EGP 2,750.50": pounds, with piastres only when there are some. */
export function formatEgp(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  const whole = amount % 1 === 0;
  return `EGP ${amount.toLocaleString('en-US', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'Cash', label: 'Cash' },
  { value: 'InstaPay', label: 'InstaPay' },
  { value: 'Card', label: 'Card' },
  { value: 'BankTransfer', label: 'Bank transfer' },
  { value: 'Wallet', label: 'Mobile wallet' },
  { value: 'Other', label: 'Other' },
  { value: 'Earlier', label: 'Paid before the ledger' },
];

export function methodLabel(method: PaymentMethod): string {
  return PAYMENT_METHODS.find((m) => m.value === method)?.label ?? method;
}

export function chargeStatusLabel(status: ChargeStatus, daysOverdue = 0): string {
  switch (status) {
    case 'Paid':
      return 'Paid';
    case 'PartPaid':
      return 'Part paid';
    case 'Due':
      return 'Due';
    case 'Overdue':
      return daysOverdue === 1 ? '1 day overdue' : `${daysOverdue} days overdue`;
    default:
      return 'Cancelled';
  }
}

/** A typed amount, or null when it is not a positive number of pounds with at most piastres. */
export function parseAmount(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/,/g, '').trim());
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100 === n ? n : null;
}

/** Payments that still count: reversed ones stay listed but add nothing. */
export function countedTotal(payments: Payment[]): number {
  return payments.filter((p) => !p.reversedAt).reduce((sum, p) => sum + p.amount, 0);
}
