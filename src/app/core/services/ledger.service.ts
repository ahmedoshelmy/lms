import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  CreateEnrolment,
  LedgerOverview,
  LedgerSettings,
  PriceListRow,
  RecordPayment,
  SetLevelPrice,
  StudentLedger,
} from '../interfaces/Ledger';
import { LmsService } from './lms.service';

/** The ledger: admins only. Every change answers with the child's ledger as it now stands. */
@Injectable({ providedIn: 'root' })
export class LedgerService {
  private readonly http = inject(HttpClient);
  private readonly lms = inject(LmsService);

  private get base(): string {
    return `${this.lms.getApiUrl()}/ledger`;
  }

  getOverview(): Observable<LedgerOverview> {
    return this.http.get<LedgerOverview>(`${this.base}/overview`);
  }

  getPrices(): Observable<PriceListRow[]> {
    return this.http.get<PriceListRow[]>(`${this.base}/prices`);
  }

  setPrice(price: SetLevelPrice): Observable<PriceListRow> {
    return this.http.post<PriceListRow>(`${this.base}/prices`, price);
  }

  getSettings(): Observable<LedgerSettings> {
    return this.http.get<LedgerSettings>(`${this.base}/settings`);
  }

  saveSettings(settings: LedgerSettings): Observable<LedgerSettings> {
    return this.http.put<LedgerSettings>(`${this.base}/settings`, settings);
  }

  getStudent(studentId: number): Observable<StudentLedger> {
    return this.http.get<StudentLedger>(`${this.base}/students/${studentId}`);
  }

  enrol(enrolment: CreateEnrolment): Observable<StudentLedger> {
    return this.http.post<StudentLedger>(`${this.base}/enrolments`, enrolment);
  }

  cancelEnrolment(id: number, reason: string): Observable<StudentLedger> {
    return this.http.post<StudentLedger>(`${this.base}/enrolments/${id}/cancel`, { reason });
  }

  recordPayment(payment: RecordPayment): Observable<StudentLedger> {
    return this.http.post<StudentLedger>(`${this.base}/payments`, payment);
  }

  reversePayment(id: number, reason: string): Observable<StudentLedger> {
    return this.http.post<StudentLedger>(`${this.base}/payments/${id}/reverse`, { reason });
  }
}
