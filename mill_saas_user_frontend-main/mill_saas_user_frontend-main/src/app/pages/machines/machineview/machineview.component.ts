import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, of, switchMap, takeUntil } from 'rxjs';
import { CommonService } from '../../../sevices/commonapi/commonservice.service';

type MachineStatus = 'online' | 'offline' | 'paused' | 'error';
export interface MachineDetail {
  id: string;
  name: string;
  line?: string;
  status: MachineStatus;
  location?: string;
  capacity?: number;
  unit?: string;
  createdAt?: string | number;
  updatedAt?: string | number;
  description?: string;
  linkedDevice?: { id: string; status: 'online' | 'offline' };

  // configured lot number (from MachineLotConfig)
  lotNumber?: string | null;

  latest?: {
    live?: number;
    accumulated?: number;
    setValue?: number | null;
    lot?: number | null;
    tsMs?: number | null;
    iso?: string | null;
  };

  comm?: {
    protocol: string;
    host: string;
    port: number;
    functionBlocks: Array<{
      name: string;
      code: number;
      fields: Array<{
        fieldName: string;
        startAddress: number;
        count: number;
        logic: string;
      }>;
    }>;
  };

  stats?: {
    totalReadings?: number;
    uptimePct?: number;
    monitoring?: string;
  };
}

// ---- API shapes ----
interface ViewApiReading {
  _id: string;
  liveWeight?: number;
  accumulatedWeight?: number;
  deviceTimestampRaw?: number; // seconds or ms
  setValue?: number;
  lotNumber?: number;
  createdAt?: string;
  sourceMsg?: any;
}

interface ViewApiMachine {
  _id: string;
  customerId: string;
  machineId: string;
  name: string;
  location?: string;
  description?: string;
  maxCapacity?: number;
  unit?: string;
  imagePath?: string | null;
  deviceRef?: string | null;
  deviceId?: string | null;
  comm?: {
    protocol: string;
    host: string;
    port: number;
    functionBlocks?: Array<{
      name: string;
      code: number;
      fields?: Array<{
        fieldName: string;
        startAddress: number;
        count: number;
        logic: string;
      }>;
    }>;
  };
  status?: 'Created' | 'Active' | 'Inactive';
  createdAt?: string;
  updatedAt?: string;
  latestReading?: ViewApiReading | null;
  lastSeenTs?: number;
  online?: boolean;

  // NEW: optional lot config from backend
  lotConfig?: { lotNumber?: string };
  lotNumberConfig?: string; // if you project only the value
}

@Component({
  selector: 'app-machineview',
  standalone: false,
  templateUrl: './machineview.component.html',
  styleUrl: './machineview.component.scss',
})
export class MachineviewComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;

  tab: 'overview' | 'mapping' | 'realtime' = 'overview';
  m?: MachineDetail;
  showLotModal = false;
  updatingLot = false;
  lotForm = { lotNumber: '' };
  lotError: string | null = null;
  private destroy$ = new Subject<void>();
  activeLotNumbers: string[] = [];
  lotLoading = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private service: CommonService
  ) {}

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        switchMap((params) => {
          const routeId = params.get('id') || '';
          if (!routeId) return of(null);

          const customerId =
            localStorage.getItem('customerId') ||
            localStorage.getItem('tenantid') ||
            '';

          if (!customerId) {
            this.error = 'Missing customerId';
            this.loading = false;
            return of(null);
          }

          const body: any = { customerId, machineId: routeId };
          return this.service.fetchData(body, 'machines', 'view');
        }),
        takeUntil(this.destroy$)
      )
      .subscribe({
        next: (res: any) => {
          if (!res?.status || !res?.data) {
            this.error = res?.message || 'Machine not found';
            this.loading = false;
            return;
          }
          const api: ViewApiMachine = res.data as ViewApiMachine;
          this.m = this.mapApiToDetail(api);
          this.loading = false;
        },
        error: (err) => {
          console.error('[MACHINE VIEW] fetch failed', err);
          this.error = 'Failed to load machine';
          this.loading = false;
        },
      });
  }

  private fetchActiveLots(customerId: string) {
    this.lotLoading = true;
    this.service
      .fetchData({ customerId, status: 'Active' }, 'lot', 'list')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          const rows = res?.data?.rows || res?.data || [];
          this.activeLotNumbers = Array.isArray(rows)
            ? rows
                .map((x: any) =>
                  String(x?.lotNumber || '')
                    .trim()
                    .toUpperCase()
                )
                .filter(Boolean)
            : [];
          this.lotLoading = false;
          const cur = String(this.lotForm.lotNumber || '')
            .trim()
            .toUpperCase();
          if (cur && !this.activeLotNumbers.includes(cur)) {
            this.lotForm.lotNumber = '';
          }
        },
        error: () => {
          this.activeLotNumbers = [];
          this.lotLoading = false;
        },
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  back(): void {
    this.router.navigate(['/app/machines']);
  }

  openLive(): void {
    this.router.navigate(['/app/rtm'], {
      queryParams: { machineId: this.m?.id },
    });
  }

  switchTab(t: 'overview' | 'mapping' | 'realtime') {
    this.tab = t;
  }

  pillClass(status: MachineStatus) {
    return {
      'badge-online': status === 'online',
      'badge-offline': status === 'offline',
      'badge-paused': status === 'paused',
      'badge-error': status === 'error',
    };
  }

  fmtDate(v?: string | number): string {
    if (v === undefined || v === null) return '';
    const n = typeof v === 'string' ? Date.parse(v) : Number(v);
    if (!Number.isFinite(n)) return '';
    return new Date(n).toLocaleString();
  }

  lastSeenText(tsMs?: number | null, iso?: string | null): string {
    const t = tsMs ?? (iso ? Date.parse(iso) : NaN);
    if (!Number.isFinite(t)) return '—';
    const diff = Date.now() - t;
    if (diff < 0) return 'just now';
    const s = Math.floor(diff / 1000);
    if (s < 60) return `${s}s ago`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    return `${d}d ago`;
  }

  private mapApiToDetail(api: ViewApiMachine): MachineDetail {
    const toMs = (v?: number | null): number | null => {
      if (v == null) return null;
      const n = Number(v);
      if (!Number.isFinite(n)) return null;
      return n < 1e12 ? n * 1000 : n;
    };
    const unitPretty =
      (api.unit || 'kg').toLowerCase() === 'kg'
        ? 'Kg'
        : (api.unit || '').toUpperCase();
    const status: MachineStatus = api.online ? 'online' : 'offline';
    const createdAt = api.createdAt;
    const updatedAt =
      api.updatedAt || api.latestReading?.createdAt || api.createdAt;
    const lr = api.latestReading;
    const latest = lr
      ? {
          live: lr.liveWeight,
          accumulated: lr.accumulatedWeight,
          setValue: lr.setValue ?? null,
          lot: lr.lotNumber ?? null,
          tsMs:
            toMs(lr.deviceTimestampRaw) ??
            (lr.createdAt ? Date.parse(lr.createdAt) : null),
          iso: lr.createdAt || null,
        }
      : undefined;
    const comm = api.comm
      ? {
          protocol: api.comm.protocol || 'modbus-tcp',
          host: api.comm.host || '',
          port: api.comm.port ?? 502,
          functionBlocks: (api.comm.functionBlocks || []).map((fb) => ({
            name: fb.name,
            code: fb.code,
            fields: (fb.fields || []).map((f) => ({
              fieldName: f.fieldName,
              startAddress: f.startAddress,
              count: f.count,
              logic: f.logic,
            })),
          })),
        }
      : undefined;
    const lotNumberCfg =
      (api as any).lotNumber ?? (api as any).lotNumberConfig ?? null;

    return {
      id: api.machineId || api._id,
      name: api.name || api.machineId || 'Machine',
      line: api.location || '',
      status,
      location: api.location || '',
      capacity: api.maxCapacity ?? undefined,
      unit: unitPretty,
      createdAt,
      updatedAt,
      description: api.description || '',
      linkedDevice: {
        id: api.deviceId || '',
        status: api.online ? 'online' : 'offline',
      },
      lotNumber: lotNumberCfg,
      latest,
      comm,
      stats: {
        totalReadings: undefined,
        uptimePct: api.online ? 100 : 0,
        monitoring: '—',
      },
    };
  }

  private getCustomerIdFromStorage(): string | null {
    return (
      localStorage.getItem('customerId') ||
      localStorage.getItem('tenantid') ||
      null
    );
  }

  openLotModal(): void {
    if (!this.m) return;
    this.lotError = null;
    this.lotForm.lotNumber = (this.m.lotNumber || '').toUpperCase();
    this.showLotModal = true;
    const customerId = this.getCustomerIdFromStorage();
    if (customerId) {
      this.fetchActiveLots(customerId);
    }
  }

  closeLotModal(): void {
    if (this.updatingLot) return;
    this.showLotModal = false;
    this.lotError = null;
  }

  async saveLotNumber(): Promise<void> {
    if (!this.m) return;

    this.lotError = null;
    const lotNumber = (this.lotForm.lotNumber || '').trim();
    if (!lotNumber) {
      this.lotError = 'Lot number is required.';
      return;
    }
    const customerId = this.getCustomerIdFromStorage();
    if (!customerId) {
      this.lotError = 'Missing customerId.';
      return;
    }
    const selected = (this.lotForm.lotNumber || '').trim().toUpperCase();
    if (
      this.activeLotNumbers.length &&
      !this.activeLotNumbers.includes(selected)
    ) {
      this.lotError = 'Please select a valid ACTIVE lot number.';
      return;
    }
    const deviceId = this.m.linkedDevice?.id || '';
    if (!deviceId) {
      this.lotError = 'Linked device not found.';
      return;
    }
    const payload = {
      customerId,
      machineId: this.m.id,
      deviceId,
      lotNumber: selected,
    };
    this.updatingLot = true;
    this.service
      .fetchData(payload, 'machines', 'updatelot')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (_res: any) => {
          this.m = { ...(this.m as MachineDetail), lotNumber };
          this.updatingLot = false;
          this.showLotModal = false;
        },
        error: (err) => {
          this.lotError = err?.error?.message || 'Failed to update lot number.';
          this.updatingLot = false;
        },
      });
  }
}
