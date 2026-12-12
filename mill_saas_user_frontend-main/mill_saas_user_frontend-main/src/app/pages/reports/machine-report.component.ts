import { Component, OnDestroy, OnInit } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import {
  DEMO_REPORT_MACHINES,
  MachineReportPeriod,
  MachineReportResult,
  ReportMachine,
  ReportService
} from './reports.service';
import { MachineReportPdfService } from './machine-report-pdf.service';

@Component({
  selector: 'app-machine-report',
  standalone: false,
  templateUrl: './machine-report.component.html',
  styleUrls: ['./machine-report.component.scss']
})
export class MachineReportComponent implements OnInit, OnDestroy {
  machines: ReportMachine[] = [];
  private authorizedMachines: ReportMachine[] = [];
  demoMachine: ReportMachine | null = null;
  demoMode = false;
  customerName = '';
  timeZone = 'Asia/Kolkata';
  role: 'admin' | 'worker' = 'worker';
  selectedMachineIds = new Set<string>();
  allMachinesSelected = false;
  report: MachineReportResult | null = null;
  loadingMachines = false;
  loadingReport = false;
  error: string | null = null;
  previewUrl: SafeResourceUrl | null = null;
  selectedPeriod: MachineReportPeriod = 'today';
  selectedMonth = new Date().getMonth() + 1;
  selectedYear = new Date().getFullYear();
  fromDate = '';
  fromTime = '00:00';
  toDate = '';
  toTime = '23:59';

  readonly months = [
    { value: 1, label: 'January' },
    { value: 2, label: 'February' },
    { value: 3, label: 'March' },
    { value: 4, label: 'April' },
    { value: 5, label: 'May' },
    { value: 6, label: 'June' },
    { value: 7, label: 'July' },
    { value: 8, label: 'August' },
    { value: 9, label: 'September' },
    { value: 10, label: 'October' },
    { value: 11, label: 'November' },
    { value: 12, label: 'December' }
  ];

  private previewObjectUrl: string | null = null;
  private routeMachineId = '';
  private machinesLoaded = false;
  private routeSubscription?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private reports: ReportService,
    private pdf: MachineReportPdfService,
    private sanitizer: DomSanitizer
  ) {
  }

  ngOnInit(): void {
    this.routeSubscription = this.route.paramMap.subscribe((params) => {
      this.routeMachineId = params.get('machineId') || '';
      if (this.machinesLoaded) this.selectRouteMachine();
    });
    this.loadingMachines = true;
    this.reports.fetchReportMachines().subscribe({
      next: (response) => {
        this.loadingMachines = false;
        this.customerName = response.data.customerName;
        this.timeZone = response.data.timeZone || 'Asia/Kolkata';
        this.role = response.data.role;
        this.authorizedMachines = response.data.machines || [];
        this.machines = this.authorizedMachines;
        this.setDefaultCustomRange();
        this.machinesLoaded = true;
        this.selectRouteMachine();
      },
      error: (error) => {
        this.loadingMachines = false;
        this.error = this.getErrorMessage(error, 'Unable to load authorized machines.');
      },
      complete: () => {
        this.loadingMachines = false;
      }
    });
  }

  ngOnDestroy(): void {
    this.routeSubscription?.unsubscribe();
    this.clearPreview();
  }

  get years(): number[] {
    const currentYear = new Date().getFullYear();
    return Array.from({ length: currentYear - 1999 }, (_, index) => currentYear - index);
  }

  toggleMachine(machineId: string, checked: boolean): void {
    this.error = null;
    this.report = null;
    this.clearPreview();

    if (this.role === 'worker') {
      this.selectedMachineIds = checked ? new Set([machineId]) : new Set();
      this.allMachinesSelected = false;
      if (checked && machineId !== this.routeMachineId) {
        this.router.navigate(['/app/reports/machine', machineId]);
      } else if (checked) {
        this.generateReport('today');
      }
      return;
    }

    if (this.allMachinesSelected) {
      this.allMachinesSelected = false;
      this.selectedMachineIds = new Set(this.machines.map((machine) => machine.machineId));
    }
    if (checked) this.selectedMachineIds.add(machineId);
    else this.selectedMachineIds.delete(machineId);
  }

  selectAllMachines(): void {
    this.allMachinesSelected = true;
    this.selectedMachineIds = new Set(this.machines.map((machine) => machine.machineId));
    this.report = null;
    this.clearPreview();
  }

  generateReport(period: MachineReportPeriod): void {
    if (this.loadingReport) return;
    if (this.demoMode) {
      this.error = 'Demo machines have no production readings. Use the sample PDF actions instead.';
      return;
    }
    const machineIds = this.allMachinesSelected && this.role === 'admin'
      ? ['all']
      : Array.from(this.selectedMachineIds);
    if (!machineIds.length) {
      this.error = 'Select at least one authorized machine.';
      return;
    }
    if (this.role === 'worker' && period !== 'today' && period !== 'lastMonth') {
      this.error = 'Workers may generate only Today and Last Month reports.';
      return;
    }

    this.error = null;
    this.report = null;
    this.clearPreview();
    this.loadingReport = true;
    this.selectedPeriod = period;
    this.reports.fetchMachineReport({
      period,
      machineIds,
      month: this.selectedMonth,
      year: this.selectedYear,
      fromDate: this.fromDate,
      fromTime: this.fromTime,
      toDate: this.toDate,
      toTime: this.toTime
    }).subscribe({
      next: (response) => {
        this.loadingReport = false;
        this.report = response.data;
      },
      error: (error) => {
        this.loadingReport = false;
        this.error = this.getErrorMessage(error, 'Unable to generate this report.');
      },
      complete: () => {
        this.loadingReport = false;
      }
    });
  }

  previewPdf(): void {
    if (!this.report) return;
    try {
      this.clearPreview();
      this.previewObjectUrl = this.pdf.createPreview(this.report);
      this.previewUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.previewObjectUrl);
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Unable to create the PDF preview.';
    }
  }

  downloadPdf(): void {
    if (!this.report) return;
    try {
      this.pdf.download(this.report);
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Unable to download the PDF report.';
    }
  }

  formatDateTime(value: string | null): string {
    if (!value) return 'No readings yet';
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: this.timeZone
    }).format(new Date(value));
  }

  availableRange(machine: ReportMachine): string {
    if (machine.demo) return 'Demo only — no readings';
    if (!machine.availableFrom || !machine.availableTo) return 'No readings available';
    return `${this.formatDateTime(machine.availableFrom)} – ${this.formatDateTime(machine.availableTo)}`;
  }

  previewSamplePdf(): void {
    if (!this.demoMachine) return;
    try {
      this.clearPreview();
      this.previewObjectUrl = this.pdf.createSamplePreview({
        customerName: this.customerName,
        machineName: this.demoMachine.machineName,
        machineId: this.demoMachine.machineId,
        timeZone: this.timeZone
      });
      this.previewUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.previewObjectUrl);
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Unable to create the sample PDF preview.';
    }
  }

  downloadSamplePdf(): void {
    if (!this.demoMachine) return;
    try {
      this.pdf.downloadSample({
        customerName: this.customerName,
        machineName: this.demoMachine.machineName,
        machineId: this.demoMachine.machineId,
        timeZone: this.timeZone
      });
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Unable to download the sample PDF.';
    }
  }

  getLotTotal(machine: MachineReportResult['machines'][number], lot: string): number {
    return machine.rows.reduce((sum, row) => sum + Number(row.lots[lot] || 0), 0);
  }

  hasNoReadings(machines: MachineReportResult['machines']): boolean {
    return machines.every((machine) => machine.recordCount === 0);
  }

  periodLabel(period: MachineReportPeriod): string {
    const labels: Record<MachineReportPeriod, string> = {
      today: 'Today',
      lastMonth: 'Last Month',
      month: 'Monthly',
      firstHalf: 'First Half',
      secondHalf: 'Second Half',
      custom: 'Custom Range'
    };
    return labels[period];
  }

  private setDefaultCustomRange(): void {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: this.timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const today = `${values['year']}-${values['month']}-${values['day']}`;
    this.fromDate = today;
    this.toDate = today;
    this.toTime = `${values['hour']}:${values['minute']}`;
  }

  private selectRouteMachine(): void {
    if (!this.authorizedMachines.length) {
      this.demoMachine = DEMO_REPORT_MACHINES.find(
        (machine) => machine.machineId === this.routeMachineId
      ) || null;
      this.demoMode = this.demoMachine !== null;
      this.machines = this.demoMachine ? [this.demoMachine] : [];
    } else {
      this.demoMode = false;
      this.demoMachine = null;
      this.machines = this.authorizedMachines;
    }

    const machine = this.machines.find((item) => item.machineId === this.routeMachineId);
    if (!machine) {
      this.error = 'This machine is not available to your customer account.';
      return;
    }
    this.error = null;
    this.selectedMachineIds = new Set([this.routeMachineId]);
    this.allMachinesSelected = false;
    if (machine.demo) {
      this.selectedPeriod = 'today';
      return;
    }
    this.generateReport('today');
  }

  private clearPreview(): void {
    if (this.previewObjectUrl) URL.revokeObjectURL(this.previewObjectUrl);
    this.previewObjectUrl = null;
    this.previewUrl = null;
  }

  private getErrorMessage(error: any, fallback: string): string {
    return error?.error?.message || error?.message || fallback;
  }
}
