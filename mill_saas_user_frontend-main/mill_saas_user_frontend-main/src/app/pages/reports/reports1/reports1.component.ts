import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup } from '@angular/forms';
import { Chart, ChartConfiguration } from 'chart.js/auto';
import ChartDataLabels from 'chartjs-plugin-datalabels';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { forkJoin } from 'rxjs';
import { ReportService, MachineReportRow, LegacyReportPeriod } from '../reports.service';
import { CommonService } from '../../../sevices/commonapi/commonservice.service';
import zoomPlugin from 'chartjs-plugin-zoom';
Chart.register(zoomPlugin);

@Component({
  selector: 'app-reports1',
  standalone: false,
  templateUrl: './reports1.component.html',
  styleUrl: './reports1.component.scss'
})
export class Reports1Component implements OnInit {
  // ---- Filters / UI state ----
  filterForm: FormGroup;
  filtersLoading = false;
  showCustomDates = false;
  showdata = false;
  loading = false;
  chartLoading = false;
  error: string | null = null;

  // ---- Dropdown options ----
  locations: string[] = [];
  machines: string[] = [];

  // ---- View toggle ----
  activeView: 'table' | 'chart' = 'chart';

  // ---- Table data (per reading rows) ----
  reportData: {
    date: Date;
    machine: string;
    location: string;
    value: number;
    lotNumber: number | null;
  }[] = [];

  // ---- Pagination ----
  pageSize = 10;
  currentPage = 1;
  get totalPages(): number {
    return Math.max(1, Math.ceil(this.reportData.length / this.pageSize));
  }
  get pagedData() {
    const start = (this.currentPage - 1) * this.pageSize;
    return this.reportData.slice(start, start + this.pageSize);
  }
  onPageChange(page: number) {
    this.currentPage = Math.min(Math.max(1, page), this.totalPages);
  }

  // ---- Units / Chart objects ----
  displayUnit = 'kg';
  private chart?: Chart;

  // ---- Current range label & flags ----
  currentRangeLabel = '';
  private isTodayRange = false;

  // ---- Hourly aggregation (chart + export) ----
  hourLabels: string[] = []; // current view labels
  hourSeries: { label: string; data: number[] }[] = []; // current view series
  hourTableRows: any[] = []; // FULL export rows

  // ---- Zoom & filter state (base vs view) ----
  allMachines: string[] = []; // labels for checkboxes
  selectedMachines = new Set<string>(); // selected in filter UI

  private baseHourLabels: string[] = []; // full-range labels
  private baseHourSeries: { label: string; data: number[] }[] = []; // full datasets

  private viewStartIdx = 0;
  private viewEndIdx = 23;
  private viewStacked = false;

  // ---- Precise export boundaries (to minute) ----
  exportStartISO = '';
  exportEndISO = '';

  constructor(
    private fb: FormBuilder,
    private reports: ReportService,
    private service: CommonService
  ) {
    this.filterForm = this.fb.group({
      preset: ['today'],
      from: [''],
      to: [''],
      location: ['All'],
      machine: ['All'],
      unit: ['kg'],
    });
  }

  ngOnInit(): void {
    this.loadFilterOptions();
  }

  // -------------------- Filter options --------------------
  loadFilterOptions() {
    const customerId =
      localStorage.getItem('tenantid') ||
      localStorage.getItem('customerId') ||
      '';
    if (!customerId) return;

    this.loading = true;

    forkJoin({
      loca: this.service.fetchData({ customerId }, 'cust', 'loca/cuslist'),
      machine: this.service.fetchData({ customerId }, 'machines', 'list/cus'),
    }).subscribe({
      next: ({ loca, machine }) => {
        const rawLocs = loca?.data ?? [];
        let locNames: string[] = [];
        if (Array.isArray(rawLocs)) {
          if (rawLocs.length && typeof rawLocs[0] === 'string')
            locNames = rawLocs as string[];
          else {
            locNames = (rawLocs as any[])
              .map((l) => (l?.locationName ?? l?.locatioName ?? '').trim())
              .filter(Boolean);
          }
        }

        const rawMachines = machine?.data ?? [];
        let machineIds: string[] = [];
        if (Array.isArray(rawMachines)) {
          if (rawMachines.length && typeof rawMachines[0] === 'string')
            machineIds = rawMachines as string[];
          else {
            machineIds = (rawMachines as any[])
              .map((m) => (m?.machineId ?? '').trim())
              .filter(Boolean);
          }
        }

        const uniqLocs = Array.from(new Set(locNames));
        const uniqMachines = Array.from(new Set(machineIds));
        this.locations = ['All', ...uniqLocs];
        this.machines = ['All', ...uniqMachines];

        // keep selections valid
        const currLoc = this.filterForm?.value?.location;
        const currMach = this.filterForm?.value?.machine;
        if (!this.locations.includes(currLoc))
          this.filterForm.patchValue({ location: 'All' }, { emitEvent: false });
        if (!this.machines.includes(currMach))
          this.filterForm.patchValue({ machine: 'All' }, { emitEvent: false });
      },
      error: () => {
        /* ignore options error */
      },
      complete: () => {
        this.loading = false;
      },
    });
  }

  onPresetChange() {
    this.showCustomDates = this.filterForm.value.preset === 'custom';
  }

  // -------------------- Conversions / helpers --------------------
  displayValue(v: number): number {
    return this.convert(v);
  }
  private convert(v: number): number {
    const unit = this.filterForm.get('unit')?.value;
    this.displayUnit = unit === 'ton' ? 'Tons' : 'Kgs';
    return unit === 'ton' ? +(v / 1000).toFixed(2) : v;
  }

  private computeRange(): {
    startISO: string;
    endISO: string;
    label: string;
    isToday: boolean;
  } {
    const preset: string = this.filterForm.value.preset;
    const now = new Date();

    if (preset === 'custom') {
      const from = this.filterForm.value.from;
      const to = this.filterForm.value.to;
      const start = from ? new Date(from + 'T00:00:00') : new Date();
      const end = to ? new Date(to + 'T23:59:59.999') : new Date();
      return {
        startISO: start.toISOString(),
        endISO: end.toISOString(),
        label: `${this.dmy(start)} - ${this.dmy(end)}`,
        isToday: false,
      };
    }

    if (preset === 'today') {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      const end = new Date(now);
      return {
        startISO: start.toISOString(),
        endISO: end.toISOString(),
        label: this.dmy(start),
        isToday: true,
      };
    }

    const end = new Date(now);
    const start = new Date(now);

    if (preset === 'yesterday') {
      start.setDate(now.getDate() - 1);
      start.setHours(0, 0, 0, 0);
      end.setDate(now.getDate() - 1);
      end.setHours(23, 59, 59, 999);
      return {
        startISO: start.toISOString(),
        endISO: end.toISOString(),
        label: this.dmy(start),
        isToday: false,
      };
    }
    if (preset === 'lastWeek') {
      end.setDate(now.getDate() - 1);
      end.setHours(23, 59, 59, 999);
      start.setDate(now.getDate() - 7);
      start.setHours(0, 0, 0, 0);
      return {
        startISO: start.toISOString(),
        endISO: end.toISOString(),
        label: `${this.dmy(start)} - ${this.dmy(end)}`,
        isToday: false,
      };
    }
    if (preset === 'lastMonth') {
      const y = now.getFullYear();
      const m = now.getMonth();
      const firstPrev = new Date(y, m - 1, 1, 0, 0, 0, 0);
      const lastPrev = new Date(y, m, 0, 23, 59, 59, 999);
      return {
        startISO: firstPrev.toISOString(),
        endISO: lastPrev.toISOString(),
        label: `${this.dmy(firstPrev)} - ${this.dmy(lastPrev)}`,
        isToday: false,
      };
    }
    return {
      startISO: now.toISOString(),
      endISO: now.toISOString(),
      label: this.dmy(now),
      isToday: false,
    };
  }

  private dmy(d: Date) {
    return d.toLocaleDateString(undefined, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  private toMinuteISO(iso: string): string {
    const d = new Date(iso);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const HH = String(d.getHours()).padStart(2, '0');
    const MM = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${HH}:${MM}`;
  }

  // -------------------- Fetch & Build --------------------
  applyFilters() {
    this.showdata = true;
    this.loading = true;
    this.chartLoading = true;
    this.error = null;

    const { location, machine, unit } = this.filterForm.value as {
      location: string;
      machine: string;
      unit: 'kg' | 'ton';
    };
    const { startISO, endISO, label, isToday } = this.computeRange();
    this.currentRangeLabel = label;
    this.isTodayRange = isToday;

    // keep precise (to minute) range for exports
    this.exportStartISO = this.toMinuteISO(startISO);
    this.exportEndISO = this.toMinuteISO(endISO);

    this.reports
      .fetchReport({
        by: 'stored',
        period: this.filterForm.value.preset as LegacyReportPeriod,
        startISO,
        endISO,
        sort: 'desc',
        machineId: machine !== 'All' ? machine : undefined,
        location: location !== 'All' ? location : undefined,
      })
      .subscribe({
        next: (rows: MachineReportRow[]) => {
          const norm = rows
            .map((r) => {
              const tsMs = this.toMs(
                (r as any).deviceTimestampRaw ??
                  (r as any).sourceMsg?.header?.timestamp
              );
              return {
                ...r,
                _tsMs: tsMs,
                _live: this.safeNum((r as any).liveWeight),
                _lot: (r as any).lotNumber ?? null,
              };
            })
            .filter((r) => r._tsMs !== null)
            .sort((a, b) => (b._tsMs as number) - (a._tsMs as number));

          // Table rows
          this.reportData = norm.map((r) => ({
            date: new Date(r._tsMs as number),
            machine: (r as any).machineId,
            location,
            value: (r as any).liveWeight,
            lotNumber: r._lot ?? null,
          }));
          this.currentPage = 1;

          // Build base hourly series
          if (machine === 'All') {
            this.buildHourlyByMachine(norm);
            this.drawCurrentView();
          } else {
            this.buildHourlyStackedByLot(norm);
            this.drawCurrentView();
          }

          this.displayUnit = unit === 'ton' ? 'Tons' : 'Kgs';
          this.loading = false;
        },
        error: (err) => {
          console.error('[REPORT] fetch failed', err);
          this.loading = false;
          this.chartLoading = false;
          this.error = 'Failed to load report';
        },
      });
  }

  switchView(view: 'table' | 'chart') {
    this.activeView = view;
    if (view === 'chart') {
      // redraw using current state
      this.chartLoading = true;
      this.drawCurrentView();
    }
  }

  // -------------------- Hourly builders (BASE) --------------------
  private lastHour(): number {
    return this.isTodayRange ? new Date().getHours() : 23;
  }

  /** All machines -> one dataset per machine (grouped bars) */
  private buildHourlyByMachine(rows: MachineReportRow[] | any[]) {
    const lastHour = this.lastHour();
    this.baseHourLabels = Array.from({ length: lastHour + 1 }, (_, h) =>
      h.toString().padStart(2, '0')
    );

    const map = new Map<string, number[]>();
    const ensure = (key: string) => {
      if (!map.has(key)) map.set(key, Array(lastHour + 1).fill(0));
      return map.get(key)!;
    };

    rows.forEach((r) => {
      const tsMs = this.toMs(
        (r as any)._tsMs ??
          (r as any).deviceTimestampRaw ??
          (r as any).sourceMsg?.header?.timestamp
      );
      if (tsMs == null) return;
      const hr = new Date(tsMs).getHours();
      if (hr > lastHour) return;

      const machineId = (r as any).machineId ?? 'Unknown';
      ensure(machineId)[hr] += this.safeNum(
        (r as any)._live ?? (r as any).liveWeight
      );
    });

    this.baseHourSeries = Array.from(map.entries()).map(([label, data]) => ({
      label,
      data,
    }));
    this.afterBaseBuilt(false);
  }

  /** Single machine -> stacked by lotNumber */
  private buildHourlyStackedByLot(rows: MachineReportRow[] | any[]) {
    const lastHour = this.lastHour();
    this.baseHourLabels = Array.from({ length: lastHour + 1 }, (_, h) =>
      h.toString().padStart(2, '0')
    );

    const map = new Map<number | 'Unknown', number[]>();
    const ensure = (key: number | 'Unknown') => {
      if (!map.has(key)) map.set(key, Array(lastHour + 1).fill(0));
      return map.get(key)!;
    };

    rows.forEach((r) => {
      const tsMs = this.toMs(
        (r as any)._tsMs ??
          (r as any).deviceTimestampRaw ??
          (r as any).sourceMsg?.header?.timestamp
      );
      if (tsMs == null) return;
      const hr = new Date(tsMs).getHours();
      if (hr > lastHour) return;

      const lotKey = (r as any)._lot ?? (r as any).lotNumber;
      const key: number | 'Unknown' =
        lotKey == null ? 'Unknown' : this.safeNum(lotKey);
      ensure(key)[hr] += this.safeNum(
        (r as any)._live ?? (r as any).liveWeight
      );
    });

    this.baseHourSeries = Array.from(map.entries()).map(([k, data]) => ({
      label: `Lot ${k}`,
      data,
    }));
    this.afterBaseBuilt(true);
  }

  /** Initialize zoom+filter state after any base data rebuild */
  private afterBaseBuilt(stacked: boolean) {
    this.viewStacked = stacked;
    this.viewStartIdx = 0;
    this.viewEndIdx = this.baseHourLabels.length - 1;

    // Machine filters from datasets
    this.allMachines = this.baseHourSeries.map((s) => s.label);
    if (this.selectedMachines.size === 0) {
      this.allMachines.forEach((m) => this.selectedMachines.add(m));
    } else {
      // drop selections no longer present
      this.selectedMachines.forEach((m) => {
        if (!this.allMachines.includes(m)) this.selectedMachines.delete(m);
      });
      if (this.selectedMachines.size === 0)
        this.allMachines.forEach((m) => this.selectedMachines.add(m));
    }

    // Build export table for full range using current selection
    this.rebuildHourlyTableRowsForExport();
  }

  // -------------------- Render current view (zoom + filter) --------------------
  private drawCurrentView(titleSuffix?: string) {
    // Apply filter
    const allowed = this.selectedMachines.size
      ? new Set(this.selectedMachines)
      : new Set(this.allMachines);
    const filtered = this.baseHourSeries.filter((s) => allowed.has(s.label));

    // Apply zoom window
    const labels = this.baseHourLabels.slice(
      this.viewStartIdx,
      this.viewEndIdx + 1
    );
    const series = filtered.map((s) => ({
      label: s.label,
      data: s.data.slice(this.viewStartIdx, this.viewEndIdx + 1),
    }));

    // Store for chart
    this.hourLabels = labels;
    this.hourSeries = series;

    const title = `${
      this.viewStacked ? 'Hourly totals' : 'Hourly by Machine'
    } (${this.displayUnit}) — ${this.currentRangeLabel}${
      titleSuffix ? ' ' + titleSuffix : ''
    }`;
    this.drawChartAsync(this.viewStacked, title);
  }

  // checkbox handler from template
  toggleMachine(label: string, checked?: boolean) {
    if (checked) this.selectedMachines.add(label);
    else this.selectedMachines.delete(label);

    this.rebuildHourlyTableRowsForExport(); // keep exports in sync
    this.drawCurrentView();
  }

  // -------------------- Zoom controls --------------------
  zoomIn() {
    const span = Math.max(
      2,
      Math.floor((this.viewEndIdx - this.viewStartIdx + 1) / 2)
    );
    const center = Math.floor((this.viewStartIdx + this.viewEndIdx) / 2);
    const half = Math.floor(span / 2);
    this.viewStartIdx = Math.max(0, center - half);
    this.viewEndIdx = Math.min(this.baseHourLabels.length - 1, center + half);
    this.drawCurrentView();
  }
  zoomOut() {
    const grow = Math.max(
      1,
      Math.floor((this.viewEndIdx - this.viewStartIdx + 1) / 2)
    );
    this.viewStartIdx = Math.max(0, this.viewStartIdx - grow);
    this.viewEndIdx = Math.min(
      this.baseHourLabels.length - 1,
      this.viewEndIdx + grow
    );
    this.drawCurrentView();
  }
  resetZoom() {
    this.viewStartIdx = 0;
    this.viewEndIdx = this.baseHourLabels.length - 1;
    this.drawCurrentView('(reset)');
  }

  // -------------------- Chart drawing --------------------
  // private async drawChartAsync(stacked: boolean, title: string) {
  //   await new Promise((res) => setTimeout(res, 0))
  //   if (this.chart) this.chart.destroy();
  //   const ctx = document.getElementById('reportChart') as HTMLCanvasElement | null;
  //   if (!ctx) { this.chartLoading = false; return; }
  //   const datasets = this.hourSeries.map((s) => ({
  //     label: s.label,
  //     data: s.data,
  //     stack: stacked ? 'stack' : undefined,
  //     borderWidth: 1,
  //   }));
  //   const config: ChartConfiguration = {
  //     type: 'bar',
  //     data: { labels: this.hourLabels, datasets },
  //     options: {
  //       responsive: true,
  //       maintainAspectRatio: false,
  //       layout: { padding: { left: 8, right: 8, top: 8, bottom: 8 } },
  //       plugins: {
  //         legend: { display: true },
  //         title: { display: true, text: title },
  //         datalabels: { anchor: 'end', align: 'end' },
  //       },
  //       scales: {
  //         x: { stacked, title: { display: true, text: 'Hour (00–23)' }, grid: { display: false } },
  //         y: { stacked, beginAtZero: true, title: { display: true, text: this.displayUnit.toUpperCase() } },
  //       },
  //     },
  //     plugins: [ChartDataLabels],
  //   };

  //   this.chart = new Chart(ctx, config);
  //   requestAnimationFrame(() => { this.chartLoading = false; });
  // }

  private async drawChartAsync(stacked: boolean, title: string) {
    await new Promise((res) => setTimeout(res, 0));

    if (this.chart) this.chart.destroy();

    const canvas = document.getElementById(
      'reportChart'
    ) as HTMLCanvasElement | null;
    if (!canvas) {
      this.chartLoading = false;
      return;
    }

    const datasets = this.hourSeries.map((s) => ({
      label: s.label,
      data: s.data,
      stack: stacked ? 'stack' : undefined,
      borderWidth: 1,
    }));

    const config: ChartConfiguration = {
      type: 'bar',
      data: { labels: this.hourLabels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { left: 8, right: 8, top: 8, bottom: 8 } },
        plugins: {
          legend: { display: true },
          title: { display: true, text: title },
          datalabels: { anchor: 'end', align: 'end' },

          // ←—— Zoom/Pan config
          zoom: {
            limits: {
              x: { min: 0, max: this.hourLabels.length - 1, minRange: 1 },
              y: { min: 0 },
            },
            pan: {
              enabled: true, // drag to pan
              mode: 'x',
              modifierKey: undefined, // no key needed
            },
            zoom: {
              wheel: {
                enabled: true, // mouse wheel zoom
              },
              pinch: {
                enabled: true, // touch pinch
              },
              mode: 'x',
            },
          },
        },
        scales: {
          x: {
            stacked,
            title: { display: true, text: 'Hour (00–23)' },
            grid: { display: false },
          },
          y: {
            stacked,
            beginAtZero: true,
            title: { display: true, text: this.displayUnit.toUpperCase() },
          },
        },
        // Double-click to reset zoom
        onClick: (_evt, _elements, chart) => {
          /* no-op */
        },
      },
      plugins: [ChartDataLabels],
    };

    this.chart = new Chart(canvas, config);

    // double-click reset
    canvas.addEventListener('dblclick', () => {
      // @ts-ignore  // chartjs-plugin-zoom typings
      this.chart?.resetZoom?.();
    });

    requestAnimationFrame(() => (this.chartLoading = false));
  }

  // -------------------- Exports --------------------
  /** Build export table rows from FULL dataset using current selection */
  private rebuildHourlyTableRowsForExport() {
    const cols = this.selectedMachines.size
      ? this.allMachines.filter((m) => this.selectedMachines.has(m))
      : this.allMachines;
    const seriesMap = new Map(
      this.baseHourSeries.map((s) => [s.label, s.data] as const)
    );

    this.hourLabels = [...this.baseHourLabels];
    this.hourSeries = cols.map((label) => ({
      label,
      data: seriesMap.get(label) ?? Array(this.baseHourLabels.length).fill(0),
    }));

    this.hourTableRows = this.baseHourLabels.map((h, idx) => {
      const row: any = { Hour: h };
      let total = 0;
      for (const s of this.hourSeries) {
        const v = Number(s.data[idx] ?? 0);
        row[s.label] = v;
        total += v;
      }
      row.Total = total;
      return row;
    });
  }

  /** Excel export of HOURLY aggregated dataset (selected machines) + totals row */
  // exportExcelHourly() {
  //   if (!this.baseHourLabels.length || !this.hourSeries.length) return;
  //   const rows = [...this.hourTableRows];
  //   const totalRow: any = { Hour: 'TOTAL' };
  //   for (const s of this.hourSeries) {
  //     totalRow[s.label] = (s.data as number[]).reduce((a, b) => a + (Number(b) || 0), 0);
  //   }
  //   totalRow['Total'] = Object.keys(totalRow)
  //     .filter(k => k !== 'Hour')
  //     .reduce((a: number, k: string) => a + (Number((totalRow as any)[k]) || 0), 0);
  //   rows.push(totalRow);
  //   const wb = XLSX.utils.book_new();
  //   const ws = XLSX.utils.json_to_sheet(rows);
  //   const customerName = localStorage.getItem('customerName') || '—';
  //   const metaRows = [
  //     { Key: 'Customer', Value: customerName },
  //     { Key: 'Range (to minute)', Value: `${this.exportStartISO} – ${this.exportEndISO}` },
  //     { Key: 'Unit', Value: this.displayUnit }
  //   ];
  //   const wsMeta = XLSX.utils.json_to_sheet(metaRows);
  //   XLSX.utils.book_append_sheet(wb, wsMeta, 'Meta');
  //   XLSX.utils.book_append_sheet(wb, ws, 'Hourly');
  //   const tag = new Date().toISOString().slice(0, 10);
  //   XLSX.writeFile(wb, `report_hourly_${tag}.xlsx`);
  // }

  exportExcelHourly() {
    if (!this.hourLabels.length || !this.hourSeries.length) return;

    // Build a single table: Hour | <Machine1> | ... | Total
    const headers = ['Hour', ...this.hourSeries.map((s) => s.label), 'Total'];

    const rows: Array<Record<string, string | number>> = [];
    for (let i = 0; i < this.hourLabels.length; i++) {
      const row: Record<string, string | number> = { Hour: this.hourLabels[i] };
      let total = 0;
      for (const s of this.hourSeries) {
        const arr = s.data as Array<number | string | null | undefined>;
        const vNum = Number.isFinite(arr[i] as number)
          ? Number(arr[i] as number)
          : Number(arr[i] ?? 0);
        const v = Number.isFinite(vNum) ? vNum : 0;
        row[s.label] = v;
        total += v;
      }
      row['Total'] = total;
      rows.push(row);
    }

    // Totals footer row (per-series + grand total)
    const totalsRow: Record<string, string | number> = { Hour: 'TOTAL' };
    let grand = 0;
    for (const s of this.hourSeries) {
      const arr = s.data as Array<number | string | null | undefined>;
      const sum: number = arr.reduce<number>((acc: number, v) => {
        const n = typeof v === 'number' ? v : Number(v);
        return acc + (Number.isFinite(n) ? n : 0);
      }, 0);
      totalsRow[s.label] = sum;
      grand += sum;
    }
    totalsRow['Total'] = grand;

    // Workbook with a single sheet that includes meta + table + totals
    const wb = XLSX.utils.book_new();

    const customerName = localStorage.getItem('customerName') || '—';
    const meta: any[][] = [
      ['Customer', customerName],
      ['Range', `${this.exportStartISO} – ${this.exportEndISO}`],
      ['Unit', this.displayUnit],
    ];
    const ws = XLSX.utils.aoa_to_sheet(meta);

    // Blank line
    XLSX.utils.sheet_add_aoa(ws, [[]], { origin: -1 });

    // Table header + data
    XLSX.utils.sheet_add_json(ws, rows, { header: headers, origin: -1 });

    // Totals row
    const totalsAoa: any[][] = [
      [
        totalsRow['Hour'],
        ...this.hourSeries.map((s) => (totalsRow[s.label] as number) ?? 0),
        totalsRow['Total'] as number,
      ],
    ];
    XLSX.utils.sheet_add_aoa(ws, totalsAoa, { origin: -1 });

    // Center align all cells (best-effort; requires style-capable build of xlsx)
    const ref = ws['!ref'];
    if (ref) {
      const range = XLSX.utils.decode_range(ref);
      for (let R = range.s.r; R <= range.e.r; R++) {
        for (let C = range.s.c; C <= range.e.c; C++) {
          const addr = XLSX.utils.encode_cell({ r: R, c: C });
          if (!ws[addr]) continue;
          (ws[addr] as any).s = {
            alignment: { horizontal: 'center', vertical: 'center' },
          };
        }
      }
    }

    XLSX.utils.book_append_sheet(wb, ws, 'Hourly');

    const tag = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `report_hourly_${tag}.xlsx`);
  }

  exportPdf() {
    if (!this.baseHourLabels?.length || !this.hourSeries?.length) return;
    const sumNums = (
      arr: Array<number | string | null | undefined>
    ): number => {
      let total = 0;
      for (const v of arr) {
        const n = typeof v === 'number' ? v : Number(v);
        if (Number.isFinite(n)) total += n;
      }
      return total;
    };

    const formatToMinute = (iso?: string): string => {
      if (!iso) return '—';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso);
      return d.toLocaleString([], {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    };

    const customerName = localStorage.getItem('customerName') || '—';
    const rangeStartTxt = formatToMinute(this.exportStartISO as any);
    const rangeEndTxt = formatToMinute(this.exportEndISO as any);

    const doc = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });
    const marginX = 36;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('Report — Hourly Summary', marginX, 40);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Customer: ${customerName}`, marginX, 58);
    doc.text(`Range: ${rangeStartTxt} – ${rangeEndTxt}`, marginX, 72);
    doc.text(`Unit: ${this.displayUnit}`, marginX, 86);

    // --- Chart image (optional) ---
    const canvas = document.getElementById(
      'reportChart'
    ) as HTMLCanvasElement | null;
    let startY = 100;
    if (canvas) {
      try {
        const img = canvas.toDataURL('image/png', 0.92);
        const maxW = 540;
        const aspect = canvas.height / canvas.width || 0.6;
        const w = Math.min(maxW, canvas.width || maxW);
        const h = w * aspect;
        doc.addImage(img, 'PNG', marginX, startY, w, h);
        startY += h + 16;
      } catch {
        // ignore image errors and just continue with the table
      }
    }

    // --- Table headers ---
    const headers: (string | number)[] = [
      'Hour',
      ...this.hourSeries.map((s) => s.label),
      'Total',
    ];

    // --- Table body: rows per hour (00..23 or up to current hour) ---
    const body: (string | number)[][] = this.baseHourLabels.map((h, idx) => {
      const row: (string | number)[] = [h];
      let rowTotal = 0;
      for (const s of this.hourSeries) {
        const arr = (s.data ?? []) as Array<number | string | null | undefined>;
        const vNum = Number(arr[idx] ?? 0) || 0;
        row.push(vNum);
        rowTotal += vNum;
      }
      row.push(rowTotal);
      return row;
    });

    // --- Footer totals: one total per series + grand total ---
    const perSeriesTotals: number[] = this.hourSeries.map((s) =>
      sumNums((s.data ?? []) as Array<number | string | null | undefined>)
    );
    const grandTotal = sumNums(perSeriesTotals);

    const totalsRow: (string | number)[] = [
      'TOTAL',
      ...perSeriesTotals,
      grandTotal,
    ];

    // --- Render table ---
    autoTable(doc, {
      head: [headers as (string | number)[]],
      body,
      foot: [totalsRow],
      startY,
      styles: {
        fontSize: 9,
        cellPadding: 4,
        halign: 'center',
        valign: 'middle',
      },
      headStyles: {
        fillColor: [0, 0, 0],
        textColor: [255, 255, 255],
        halign: 'center',
      },
      footStyles: {
        fillColor: [0, 0, 0],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
      },
      theme: 'grid',
    });

    const tag = new Date().toISOString().slice(0, 10);
    doc.save(`report_hourly_${tag}.pdf`);
  }

  // -------------------- Utilities --------------------
  formatDateTime(d: Date): string {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const HH = String(d.getHours()).padStart(2, '0');
    const MM = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} ${HH}:${MM}`;
  }

  private toMs(ts: number | string | null | undefined): number | null {
    if (ts == null) return null;
    const n = typeof ts === 'string' ? Number(ts) : ts;
    if (!isFinite(n)) return null;
    return n < 1e12 ? n * 1000 : n; // seconds -> ms
  }

  private safeNum(v: any): number {
    const n = typeof v === 'string' ? Number(v) : v;
    return Number.isFinite(n) ? n : 0;
  }
}
