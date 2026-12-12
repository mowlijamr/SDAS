import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subject, timer, of } from 'rxjs';
import { exhaustMap, takeUntil, tap, catchError } from 'rxjs/operators';
import { RtmService, RtmApiRow } from '../rtm.service';

type ScaleKey = string;
type ScaleStatus = 'Active' | 'Inactive' | 'Error';
type SimpleState = 'Active' | 'Inactive';

interface ScaleReading {
  name: string;
  icon: string;
  live: number;
  accumulated: number;
  status: ScaleStatus;
  setValue: number | null;
  lotNo: string | null;
  ts: number;
  unit: string;
  maxCapacity: number;
  online: boolean;
  location: string;
  createdAt: number;
}

@Component({
  selector: 'app-rtm',
  standalone: false,
  templateUrl: './rtm.component.html',
  styleUrl: './rtm.component.scss',
})
export class RtmComponent implements OnInit, OnDestroy {
  unit = 'kg';
  now = new Date();

  locations: string[] = ['All'];
  activeLocation = 'All';

  scales: Record<ScaleKey, ScaleReading> = {};
  scaleKeys: ScaleKey[] = [];
  simpleState: Record<ScaleKey, SimpleState> = {};
  trackByKey = (_: number, key: string) => key;

  loading = true;
  error: string | null = null;
  isFiniteNum = (v: any): v is number =>
    typeof v === 'number' && Number.isFinite(v);
  private destroy$ = new Subject<void>();

  constructor(private rtm: RtmService) {}

  ngOnInit(): void {
    timer(0, 60000)
      .pipe(
        exhaustMap(() =>
          this.rtm.getLive().pipe(
            catchError((err) => {
              this.error = 'Failed to load RTM data';
              console.error('[RTM] fetch failed', err);
              return of([] as RtmApiRow[]);
            })
          )
        ),
        takeUntil(this.destroy$)
      )
      .subscribe((rows) => {
        this.now = new Date();
        // this.applyApi(rows);
        // this.loading = false;
        // this.error = null;
        const locs = Array.from(
          new Set(rows.map((r) => (r.location || '').trim()).filter(Boolean))
        );
        this.locations = ['All', ...locs];
        if (!this.locations.includes(this.activeLocation))
          this.activeLocation = 'All';
        const viewRows =
          this.activeLocation === 'All'
            ? rows
            : rows.filter(
                (r) => (r.location || '').trim() === this.activeLocation
              );

        this.applyApi(viewRows);
        this.loading = false;
        this.error = null;
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  setLocation(loc: string) {
    this.activeLocation = loc;
  }

  private applyApi(rows: RtmApiRow[]) {
    const nextScales: Record<ScaleKey, ScaleReading> = {};
    const toMs = (ts?: number | null): number => {
      if (!ts || !Number.isFinite(ts)) return 0;
      return ts < 1e12 ? ts * 1000 : ts;
    };
    for (const r of rows) {
      const key = r.machineId;
      const lastSeenMs = toMs(r.lastSeenTs ?? r.deviceTimestampRaw);
      const createdMs = Date.parse(r.readingCreatedAt || '') || lastSeenMs || 0;
      nextScales[key] = {
        name: r.name || this.prettyName(key),
        icon: 'fa-scale-balanced',
        live: r.liveWeight ?? 0,
        accumulated: r.accumulatedWeight ?? 0,
        status: this.statusFromFlags(r.online, lastSeenMs),
        setValue: r.setValue ?? null,
        lotNo: r.lotNumber != null ? String(r.lotNumber) : null,
        ts: lastSeenMs,
        unit: r.unit || this.unit,
        maxCapacity: this.isFiniteNum(r.maxCapacity) ? r.maxCapacity! : 100_000,
        online: !!r.online,
        location: r.location || '',
        createdAt: createdMs,
      };
      if (r.unit) this.unit = r.unit;
    }
    this.scales = nextScales;
    this.scaleKeys = Object.keys(nextScales);
    this.refreshStates();
  }

  private statusFromFlags(
    online: boolean | undefined,
    lastSeenMs: number
  ): ScaleStatus {
    if (online === true) return 'Active';
    if (online === false) return 'Inactive';
    if (!lastSeenMs) return 'Inactive';
    const ageMs = Date.now() - lastSeenMs;
    return ageMs <= 6000 ? 'Active' : 'Inactive';
  }

  private refreshStates(): void {
    const state: Record<ScaleKey, SimpleState> = {};
    const now = Date.now();
    const FIVE_MIN = 5 * 60 * 1000;
    for (const k of this.scaleKeys) {
      const s = this.scales[k];
      if (!s) continue;
      const acc = this.isFiniteNum(s.accumulated) ? s.accumulated : 0;
      const lastUpdated = s.createdAt || s.ts || 0;
      const isAccumZero = acc <= 0;
      const isStale =
        !isAccumZero && !!lastUpdated && now - lastUpdated > FIVE_MIN;
      if (isAccumZero || isStale) {
        state[k] = 'Inactive';
      } else {
        state[k] = 'Active';
      }
    }
    this.simpleState = state;
  }

  accumPct(value: number, key?: ScaleKey): number {
    const cap =
      key && this.scales[key]?.maxCapacity
        ? this.scales[key].maxCapacity!
        : 100_000;
    if (!cap || cap <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((value / cap) * 100)));
  }

  private prettyName(id: string): string {
    return id.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
  }
}
