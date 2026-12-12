// src/app/services/report.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { map, catchError } from 'rxjs/operators';
import { environment } from '../../../environments/environments';

export interface MachineReportRow {
  _id: string;
  machineId: string;
  deviceTimestampRaw: number;
  liveWeight: number;
  accumulatedWeight: number;
  setValue: number | null;
  lotNumber: number | null;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export type MachineReportPeriod = 'today' | 'lastMonth' | 'month' | 'firstHalf' | 'secondHalf' | 'custom';
export type LegacyReportPeriod = 'today' | 'yesterday' | 'lastWeek' | 'lastMonth' | 'custom';

export interface ReportMachine {
  machineId: string;
  machineName: string;
  location?: string | null;
  unit: string;
  availableFrom: string | null;
  availableTo: string | null;
  demo?: boolean;
}

export const DEMO_REPORT_MACHINES: ReportMachine[] = Array.from({ length: 5 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0');
  return {
    machineId: `DEMO-MC-${number}`,
    machineName: `Demo Machine ${number}`,
    location: null,
    unit: 'kg',
    availableFrom: null,
    availableTo: null,
    demo: true
  };
});

export interface MachineReportMachineList {
  customerName: string;
  timeZone: string;
  role: 'admin' | 'worker';
  machines: ReportMachine[];
}

export interface MachineReportBlock extends ReportMachine {
  lots: string[];
  rows: Array<{
    label: string;
    lots: Record<string, number>;
    total: number;
  }>;
  total: number;
  recordCount: number;
}

export interface MachineReportResult {
  customerName: string;
  role: 'admin' | 'worker';
  timeZone: string;
  period: MachineReportPeriod;
  from: string;
  to: string;
  generatedAt: string;
  machines: MachineReportBlock[];
}

@Injectable({ providedIn: 'root' })
export class ReportService {
  private baseUrl = environment.baseURL;
  private endpoint = '/machines/report';

  constructor(private http: HttpClient) {}

  fetchReportMachines(): Observable<{ status: boolean; data: MachineReportMachineList }> {
    return this.http.get<{ status: boolean; data: MachineReportMachineList }>(
      `${this.baseUrl}/machines/reports/machines`
    );
  }

  fetchMachineReport(options: {
    period: MachineReportPeriod;
    machineIds: string[];
    month?: number;
    year?: number;
    fromDate?: string;
    fromTime?: string;
    toDate?: string;
    toTime?: string;
  }): Observable<{ status: boolean; data: MachineReportResult; message?: string }> {
    let params = new HttpParams().set('period', options.period);
    for (const machineId of options.machineIds) {
      params = params.append('machineId', machineId);
    }
    if (options.month !== undefined) params = params.set('month', String(options.month));
    if (options.year !== undefined) params = params.set('year', String(options.year));
    if (options.fromDate) params = params.set('fromDate', options.fromDate);
    if (options.fromTime) params = params.set('fromTime', options.fromTime);
    if (options.toDate) params = params.set('toDate', options.toDate);
    if (options.toTime) params = params.set('toTime', options.toTime);

    return this.http.get<{ status: boolean; data: MachineReportResult; message?: string }>(
      `${this.baseUrl}/machines/reports/data`,
      { params }
    );
  }

  fetchReport(opts: {
    by: 'stored' | 'device';
    period: LegacyReportPeriod;
    startISO?: string;
    endISO?: string;
    startEpoch?: number;
    endEpoch?: number;
    sort?: 'asc' | 'desc';
    machineId?: string;
    location?: string;
  }): Observable<MachineReportRow[]> {
    let params = new HttpParams()
      .set('by', opts.by || 'stored')
      .set('period', opts.period);

    if (opts.by === 'stored') {
      params = params
        .set('start', String(opts.startISO ?? ''))
        .set('end', String(opts.endISO ?? ''))
        .set('sort', opts.sort ?? 'desc');
    } else {
      params = params
        .set('start', String(opts.startEpoch ?? ''))
        .set('end', String(opts.endEpoch ?? Date.now()))
        .set('sort', opts.sort ?? 'desc');
    }

    if (opts.machineId) params = params.set('machineId', opts.machineId);
    if (opts.location && opts.location !== 'All')
      params = params.set('location', opts.location);

    return this.http
      .post<{ status: boolean; message?: string; data: MachineReportRow[] }>(
        `${this.baseUrl}${this.endpoint}`,
        {"customerId" : localStorage.getItem('tenantid')},
        { params }
      )
      .pipe(
        map((res) => (Array.isArray(res?.data) ? res.data : [])),
        catchError((err) => {
          console.error('[REPORT] API error', err);
          return throwError(() => err);
        })
      );
  }
}
