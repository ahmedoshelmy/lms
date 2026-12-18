import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { LmsService } from '../../../core/services/lms.service';
import { RegisterComplianceComponent } from './register-compliance.component';

describe('RegisterComplianceComponent', () => {
  it('asks for the month as it runs here, from local midnight to local midnight', () => {
    const getRegisterCompliance = vi.fn<LmsService['getRegisterCompliance']>(() =>
      of({ from: '', to: '', measuredFrom: '', instructors: [] })
    );
    TestBed.configureTestingModule({
      imports: [RegisterComplianceComponent],
      providers: [{ provide: LmsService, useValue: { getRegisterCompliance } }],
    });
    const component = TestBed.createComponent(RegisterComplianceComponent).componentInstance;

    component.month.set('2026-11');
    component.load();

    const [from, to] = getRegisterCompliance.mock.calls.at(-1)!;
    expect(from).toBe(new Date(2026, 10, 1).toISOString());
    expect(to).toBe(new Date(2026, 11, 1).toISOString());
  });
});
