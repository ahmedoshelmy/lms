import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  CreateEnrolment,
  LedgerOverview,
  LedgerSettings,
  LevelOffer,
  PriceListRow,
  RecordGroupLevel,
  RecordPayment,
  Seller,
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

  getSellers(): Observable<Seller[]> {
    return this.http.get<Seller[]>(`${this.base}/sellers`);
  }

  setSeller(enrolmentId: number, soldById: number | null): Observable<StudentLedger> {
    return this.http.put<StudentLedger>(`${this.base}/enrolments/${enrolmentId}/seller`, {
      soldById,
    });
  }

  /** Null when every child in the group already has its level recorded. */
  getLevelOffer(groupId: number): Observable<LevelOffer | null> {
    return this.http.get<LevelOffer | null>(`${this.base}/groups/${groupId}/level-offer`);
  }

  recordGroupLevel(groupId: number, level: RecordGroupLevel): Observable<{ recorded: number }> {
    return this.http.post<{ recorded: number }>(`${this.base}/groups/${groupId}/enrolments`, level);
  }

  recordPayment(payment: RecordPayment): Observable<StudentLedger> {
    return this.http.post<StudentLedger>(`${this.base}/payments`, payment);
  }

  reversePayment(id: number, reason: string): Observable<StudentLedger> {
    return this.http.post<StudentLedger>(`${this.base}/payments/${id}/reverse`, { reason });
  }
}
