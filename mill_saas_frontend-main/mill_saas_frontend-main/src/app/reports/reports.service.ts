import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, timeout } from 'rxjs';
import { environment } from '../../environments/environments';

export interface ReportCustomer {
  _id: string;
  companyName: string;
}

export interface ReportMachine {
  machineId: string;
  machineName: string;
  location: string | null;
  unit: string;
  availableFrom: string | null;
  availableTo: string | null;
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
  role: 'admin';
  timeZone: string;
  period: AdminReportPeriod;
  from: string;
  to: string;
  generatedAt: string;
  machines: MachineReportBlock[];
}

export type AdminReportPeriod = 'day' | 'time' | 'month' | 'firstHalf' | 'secondHalf' | 'custom';

export interface AdminReportQuery {
  customerId: string;
  machineIds: string[];
  period: AdminReportPeriod;
  date?: string;
  fromDate?: string;
  fromTime?: string;
  toDate?: string;
  toTime?: string;
  month?: number;
  year?: number;
}

interface ApiResponse<T> {
  status: boolean;
  data: T;
  message?: string;
}

interface MachineListResult {
  customerName: string;
  timeZone: string;
  role: 'admin';
  machines: ReportMachine[];
}

@Injectable({ providedIn: 'root' })
export class ReportsService {
  private readonly baseUrl = environment.baseURL;

  constructor(private readonly http: HttpClient) {}

  listCustomers(): Observable<ApiResponse<ReportCustomer[]>> {
    return this.http
      .post<ApiResponse<ReportCustomer[]>>(`${this.baseUrl}/cust/list/all`, {})
      .pipe(timeout(15000));
  }

  listMachines(customerId: string): Observable<ApiResponse<MachineListResult>> {
    const params = new HttpParams().set('customerId', customerId);
    return this.http
      .get<ApiResponse<MachineListResult>>(
        `${this.baseUrl}/machines/reports/admin/machines`,
        { params }
      )
      .pipe(timeout(15000));
  }

  generateReport(options: AdminReportQuery): Observable<ApiResponse<MachineReportResult>> {
    return this.http
      .get<ApiResponse<MachineReportResult>>(
        `${this.baseUrl}/machines/reports/admin/data`,
        { params: this.reportParams(options) }
      )
      .pipe(timeout(15000));
  }

  downloadPdf(options: AdminReportQuery): Observable<Blob> {
    return this.http
      .get(`${this.baseUrl}/machines/reports/admin/pdf`, {
        params: this.reportParams(options),
        responseType: 'blob'
      })
      .pipe(timeout(30000));
  }

  private reportParams(options: AdminReportQuery): HttpParams {
    let params = new HttpParams()
      .set('customerId', options.customerId)
      .set('period', options.period);
    for (const machineId of options.machineIds) {
      params = params.append('machineId', machineId);
    }

    if (options.date) params = params.set('date', options.date);
    if (options.fromDate) params = params.set('fromDate', options.fromDate);
    if (options.fromTime) params = params.set('fromTime', options.fromTime);
    if (options.toDate) params = params.set('toDate', options.toDate);
    if (options.toTime) params = params.set('toTime', options.toTime);
    if (options.month !== undefined) params = params.set('month', String(options.month));
    if (options.year !== undefined) params = params.set('year', String(options.year));
    return params;
  }
}
