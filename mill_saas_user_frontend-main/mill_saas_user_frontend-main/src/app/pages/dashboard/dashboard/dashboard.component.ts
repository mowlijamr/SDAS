import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { CommonService } from '../../../sevices/commonapi/commonservice.service';

type Status = 'active' | 'inactive' | 'error';

interface Kpi {
  label: string;
  value: number | string;
  delta?: string;
  icon: string;
}

interface MiniMachineRow {
  id: string;
  name: string;
  deviceId?: string;
  status: Status;
  lastValue?: number | null;
  unit?: string;
  updatedAt?: number | null; // normalized to ms
}

interface ActivityItem {
  id: string;
  icon: string;
  title: string;
  subtitle?: string;
  time: number | string;
  tone?: 'default' | 'warn' | 'danger';
}

// ---- API shapes ----
interface DashboardApiCards {
  totalMachines: number;
  onlineMachines: number;
  activeDevices: number;
  errors24h: number;
}
interface DashboardApiMachine {
  _id: string;
  machineId: string;
  name: string;
  deviceId?: string;
  status: 'Online' | 'Offline';
  lastValue?: number | null;
  unit?: string; // "Kg" | "TON" etc
  updatedAt?: number; // epoch seconds OR ms
}
interface DashboardApiResponse {
  status: boolean;
  message: string;
  from: number;
  to: number;
  cards: DashboardApiCards;
  myMachines: DashboardApiMachine[];
}

@Component({
  selector: 'app-dashboard',
  standalone: false,
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;

  kpis: Kpi[] = [];
  myMachines: MiniMachineRow[] = [];
  activity: ActivityItem[] = []; // keep empty for now

  private destroy$ = new Subject<void>();

  constructor(private router: Router, private service: CommonService) {}

  ngOnInit(): void {
    this.fetchDashboard();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ---------- helpers ----------
  /** Normalize epoch seconds/ms or ISO-ish string to ms */
  private toMs(v: number | string | null | undefined): number | null {
    if (v == null) return null;
    if (typeof v === 'string') {
      const n = Number(v);
      if (Number.isFinite(n)) {
        return n < 1e12 ? n * 1000 : n;
      }
      const p = Date.parse(v);
      return Number.isFinite(p) ? p : null;
    }
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    return n < 1e12 ? n * 1000 : n; // seconds → ms
  }

  // ---------- API ----------
  private fetchDashboard(): void {
    this.loading = true;
    this.error = null;

    const customerId =
      localStorage.getItem('customerId') ||
      localStorage.getItem('tenantid') ||
      '';

    if (!customerId) {
      this.loading = false;
      this.error = 'Missing customerId';
      return;
    }

    // POST {{HOST}}/machines/dashboard  body: { customerId }
    this.service
      .fetchData({ customerId }, 'machines', 'dashboard')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: DashboardApiResponse | any) => {
          if (!res?.status) {
            this.error = res?.message || 'Failed to load dashboard';
            this.loading = false;
            return;
          }

          // 1) bind KPIs from API
          this.bindKpis(res.cards as DashboardApiCards);

          // 2) bind machine rows with 5-min active/inactive logic
          this.bindMyMachines((res.myMachines || []) as DashboardApiMachine[]);

          // 3) override "Online Machines" KPI using our computed statuses
          this.updateOnlineKpiFromMachines();

          this.loading = false;
        },
        error: (err) => {
          console.error('[DASHBOARD] fetch error', err);
          this.error = 'Failed to load dashboard';
          this.loading = false;
        },
      });
  }

  private bindKpis(cards: DashboardApiCards) {
    this.kpis = [
      {
        label: 'Total Machines',
        value: cards.totalMachines ?? 0,
        icon: 'fa-scale-balanced',
      },
      {
        label: 'Online Machines',
        value: cards.onlineMachines ?? 0,
        icon: 'fa-wave-square',
      },
    ];
  }

  private bindMyMachines(rows: DashboardApiMachine[]) {
    const FIVE_MIN_MS = 5 * 60 * 1000;

    this.myMachines = rows.map((r) => {
      const updatedMs = this.toMs(r.updatedAt as any);
      const lastValue = r.lastValue ?? null;
      const v = typeof lastValue === 'number' ? lastValue : Number(lastValue);
      const accumulated = Number.isFinite(v) ? v : 0;
      let status: Status = 'inactive';
      if (accumulated > 0 && updatedMs !== null) {
        const age = Date.now() - updatedMs;
        status = age <= FIVE_MIN_MS ? 'active' : 'inactive';
      } else {
        status = 'inactive';
      }
      return {
        id: r.machineId || r._id,
        name: r.name || r.machineId || 'Machine',
        deviceId: r.deviceId || '—',
        status,
        lastValue,
        unit: r.unit || 'Kg',
        updatedAt: updatedMs,
      };
    });
  }

  /** Override the "Online Machines" KPI based on current myMachines status */
  private updateOnlineKpiFromMachines(): void {
    const onlineCount = this.myMachines.filter(
      (m) => m.status === 'active'
    ).length;

    this.kpis = this.kpis.map((k) =>
      k.label === 'Online Machines' ? { ...k, value: onlineCount } : k
    );
  }

  // ---------- navigation ----------
  openRTM() {
    this.router.navigate(['/app/rtm']);
  }
  viewMachines() {
    this.router.navigate(['/app/machines']);
  }
  viewActivity() {
    this.router.navigate(['/activity']);
  }
  viewMachineRow(r: MiniMachineRow) {
    this.router.navigate(['/app/machines/view', r.id]);
  }

  // ---------- helpers for template ----------
  pillClass(s: Status) {
    return {
      'badge-online': s === 'active', // reuse existing colors
      'badge-offline': s === 'inactive',
      'badge-error': s === 'error',
    };
  }

  displayValue(row: MiniMachineRow): string {
    if (row.lastValue == null) return '-----';
    return `${row.lastValue.toLocaleString()} ${row.unit || 'Kg'}`;
  }

  timeAgo(v?: number | string | null): string {
    if (v == null) return '';
    const ms = this.toMs(v);
    if (ms == null) return '';
    const diff = Date.now() - ms;
    if (diff < 0) return 'just now';

    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min ago`;

    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs} h ago`;

    const days = Math.floor(hrs / 24);
    return `${days} d ago`;
  }

  formatClock(v: number | string): string {
    const ms = this.toMs(v);
    if (ms == null) return '';
    return new Date(ms).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
}
