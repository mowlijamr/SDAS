import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environments';

export interface SdCardMachine {
  machineId: string;
  name: string;
  location?: string;
  deviceId?: string;
}

export interface SdCardConnection {
  online: boolean;
  configured: boolean;
  connectionType: 'wifi' | 'ethernet' | 'unknown';
  message: string | null;
  parserConfigured: boolean;
  parserMessage: string | null;
  cachedRecords: number;
}

export interface SdCardRecord {
  _id: string;
  machineId: string;
  timestamp: string;
  lotNumber: string | null;
  liveWeight: number | null;
  accumulatedWeight: number | null;
  setValue: number | null;
}

export interface SdCardRecordsResponse {
  status: boolean;
  data: SdCardRecord[];
  meta: {
    customerName: string;
    machines: SdCardMachine[];
    from: string;
    to: string;
    totalRecords: number;
    returnedRecords: number;
    importedRecords: number;
    invalidRecords: number;
    duplicateRecords: number;
    truncated: boolean;
    connectionOnline: boolean;
    cached: boolean;
    warning: string | null;
  };
}

@Injectable({ providedIn: 'root' })
export class SdCardDataService {
  private readonly baseUrl = `${environment.baseURL}/machines/sdcard`;

  constructor(private http: HttpClient) {}

  getMachines(): Observable<{ status: boolean; data: SdCardMachine[] }> {
    return this.http.get<{ status: boolean; data: SdCardMachine[] }>(`${this.baseUrl}/machines`);
  }

  getConnection(): Observable<{ status: boolean; connection: SdCardConnection }> {
    return this.http.get<{ status: boolean; connection: SdCardConnection }>(`${this.baseUrl}/status`);
  }

  getRecords(options: { machineId: string; from: string; to: string }): Observable<SdCardRecordsResponse> {
    const params = new HttpParams()
      .set('machineId', options.machineId)
      .set('from', options.from)
      .set('to', options.to);
    return this.http.get<SdCardRecordsResponse>(`${this.baseUrl}/records`, { params });
  }
}
