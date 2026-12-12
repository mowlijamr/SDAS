import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map, catchError } from 'rxjs/operators';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environments';

export interface RtmApiRow {
  _id: string;
  customerId?: string;
  machineId: string;
  name?: string;
  location?: string;
  description?: string | null;
  maxCapacity?: number | null;
  unit?: string;
  imagePath?: string | null;
  deviceId?: string;
  status?: 'Created' | 'Active' | 'Inactive' | string;
  lastSeenTs?: number | null;
  online?: boolean;
  machineCreatedAt?: string;
  machineUpdatedAt?: string;
  readingId?: string;
  liveWeight: number;
  accumulatedWeight: number;
  deviceTimestampRaw?: number | null;
  setValue?: number | null;
  lotNumber?: number | string | null;
  readingCreatedAt?: string;
  sourceMsg?: any;
}

@Injectable({ providedIn: 'root' })
export class RtmService {
  private baseUrl = environment.baseURL;
  private endpoint = '/machines/rtm';

  constructor(private http: HttpClient) {}

  getLive(location?: string): Observable<RtmApiRow[]> {
    const body: any = { customerId: localStorage.getItem('tenantid') };
    if (location && location !== 'All') body.location = location;
    return this.http
      .post<{ status: boolean; message?: string; data: RtmApiRow[] }>(
        `${this.baseUrl}${this.endpoint}`,
        body
      )
      .pipe(
        map((res) => (Array.isArray(res?.data) ? res.data : [])),
        catchError((err) => {
          console.error('[RTM] API error', err);
          return of([]);
        })
      );
  }
}
