import { describe, expect, it } from 'vitest';
import {
  chargeStatusLabel,
  countedTotal,
  formatEgp,
  methodLabel,
  parseAmount,
} from './money.utils';
import { Payment } from '../interfaces/Ledger';

describe('money utils', () => {
  it('shows pounds, and piastres only when there are some', () => {
    expect(formatEgp(3000)).toBe('EGP 3,000');
    expect(formatEgp(2750.5)).toBe('EGP 2,750.50');
    expect(formatEgp(null)).toBe('—');
  });

  it('reads a typed amount', () => {
    expect(parseAmount('3,000')).toBe(3000);
    expect(parseAmount('2750.5')).toBe(2750.5);
    expect(parseAmount('12.345')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('')).toBeNull();
  });

  it('names statuses and methods', () => {
    expect(chargeStatusLabel('Overdue', 1)).toBe('1 day overdue');
    expect(chargeStatusLabel('Overdue', 12)).toBe('12 days overdue');
    expect(chargeStatusLabel('PartPaid')).toBe('Part paid');
    expect(methodLabel('BankTransfer')).toBe('Bank transfer');
  });

  it('leaves reversed payments out of the total', () => {
    const p = (amount: number, reversedAt: string | null) => ({ amount, reversedAt }) as Payment;
    expect(countedTotal([p(1000, null), p(500, '2026-12-01T10:00:00Z')])).toBe(1000);
  });
});
