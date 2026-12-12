import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormBuilder, FormControl } from '@angular/forms';
import { Router } from '@angular/router';
import { Subject, debounceTime, takeUntil, forkJoin } from 'rxjs';
import { CommonService } from '../../../sevices/commonapi/commonservice.service';

type MachineStatus =
  | 'online'
  | 'offline'
  | 'error'
  | 'paused'
  | 'Active'
  | 'Inactive';
type MappingState = 'configured' | 'not_configured' | 'error';

export interface MachineRow {
  id: string;
  _id: string;
  name: string;
  line?: string;
  deviceId?: string;
  status: MachineStatus;
  mapping: MappingState;
  lastValue?: number | null;
  unit?: string;
  updatedAt?: string | number;
}

interface ApiMachine {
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
  status?: string;
  createdAt?: string;
  updatedAt?: string;
  accumulatedWeight?: number | string | null;
  lastPublishedAt?: number | string | null;
}

interface MachinesStats {
  total: number;
  active: number;
  paused: number;
  errors: number;
}
@Component({
  selector: 'app-machinelist',
  standalone: false,
  templateUrl: './machinelist.component.html',
  styleUrl: './machinelist.component.scss',
})
export class MachinelistComponent implements OnInit, OnDestroy {
  searchCtrl = new FormControl<string>('', { nonNullable: true });
  filtersOpen = false;
  loading = true;
  error: string | null = null;
  rows: MachineRow[] = [];
  view: MachineRow[] = [];
  total = 0;
  active = 0;
  paused = 0;
  errors = 0;

  private destroy$ = new Subject<void>();

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private service: CommonService
  ) {}

  ngOnInit(): void {
    this.bootstrap();

    this.searchCtrl.valueChanges
      .pipe(debounceTime(200), takeUntil(this.destroy$))
      .subscribe(() => this.applyFilter());
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  openRTM(): void {
    this.router.navigate(['/app/rtm']);
  }

  viewMachine(row: MachineRow): void {
    this.router.navigate(['/app/machines/view', row._id]);
  }

  toggleFilters(): void {
    this.filtersOpen = !this.filtersOpen;
  }

  trackById = (_: number, r: MachineRow) => r.id;

  private bootstrap(): void {
    this.loading = true;
    this.error = null;
    const customerId =
      localStorage.getItem('customerId') ||
      localStorage.getItem('tenantid') ||
      '';
    if (!customerId) {
      this.loading = false;
      this.error = 'Missing customerId';
      this.rows = [];
      this.view = [];
      return;
    }
    const list$ = this.service.fetchData({ customerId }, 'machines', 'cuslist');
    const stats$ = this.service.fetchData({ customerId }, 'machines', 'stats');
    forkJoin({ list: list$, stats: stats$ }).subscribe({
      next: ({ list, stats }) => {
        const raw: ApiMachine[] = Array.isArray(list?.data) ? list.data : [];
        this.rows = raw.map(this.mapApiToRow);
        console.log("this.rows ",this.rows)
        this.applyFilter();
        const s = (stats?.data ?? {}) as MachinesStats;
        this.total = Number(s.total || 0);
        // this.active = Number(s.active || 0);
        // this.paused = Number(s.paused || 0);
        // this.errors = Number(s.errors || 0);
        this.active = this.rows.filter((r) => r.status === 'Active').length;
        this.loading = false;
      },
      error: (err) => {
        console.error('[MACHINES] bootstrap failed', err);
        this.error = 'Failed to load machines';
        this.rows = [];
        this.view = [];
        this.total = this.active = this.paused = this.errors = 0;
        this.loading = false;
      },
    });
  }

  private mapApiToRow = (m: ApiMachine): MachineRow => {
    const unitPretty =
      (m.unit || 'kg').toLowerCase() === 'kg'
        ? 'Kg'
        : (m.unit || '').toUpperCase();
    const mapping: MappingState = m.deviceRef ? 'configured' : 'not_configured';
    const timeSource = m.lastPublishedAt ?? m.updatedAt;
    const status: MachineStatus = this.computeStatusByAccum(
      m.accumulatedWeight,
      timeSource
    );
    return {
      id: m.machineId,
      _id: m._id,
      name: m.name || m.machineId || 'Machine',
      line: m.location || '—',
      deviceId: m.deviceId || undefined,
      status,
      mapping,
      lastValue:
        typeof m.accumulatedWeight === 'number' ? m.accumulatedWeight : null,
      unit: unitPretty,
      updatedAt: timeSource,
    };
  };

  private applyFilter(): void {
    const q = (this.searchCtrl.value || '').toLowerCase().trim();
    if (!q) {
      this.view = [...this.rows];
      return;
    }
    this.view = this.rows.filter((r) =>
      [r.name, r.line, r.deviceId, r.id]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }

  displayDate(row: MachineRow): string {
    const n =
      typeof row.updatedAt === 'string'
        ? Date.parse(row.updatedAt)
        : Number(row.updatedAt);
    if (!Number.isFinite(n)) return '';
    const d = new Date(n);
    return d.toLocaleString();
  }

  /** Active if accumulated > 0 and updated within 5 minutes, else Inactive */
  /** * Logic:
   * 1. Value Check: accumulatedWeight > 0
   * 2. Time Check: Updated within last 5 minutes
   */
  private computeStatusByAccum(
    accum: number | string | null | undefined,
    last: number | string | null | undefined
  ): MachineStatus {
    const val = Number(accum);
    const hasValue = Number.isFinite(val) && val > 0;
    const ms = this.toMs(last);
    const fiveMin = 5 * 60 * 1000;
    const isRecent = ms != null && Date.now() - ms <= fiveMin;
    if (hasValue && isRecent) {
      return 'Active';
    }
    return 'Inactive';
  }

  /** Normalize epoch seconds/ms or ISO string to ms */
  private toMs(v: number | string | null | undefined): number | null {
    if (v == null) return null;
    if (typeof v === 'string') {
      const n = Number(v);
      if (Number.isFinite(n)) return n < 1e12 ? n * 1000 : n;
      const p = Date.parse(v);
      return Number.isFinite(p) ? p : null;
    }
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    return n < 1e12 ? n * 1000 : n; // Handle seconds vs ms
  }
}
