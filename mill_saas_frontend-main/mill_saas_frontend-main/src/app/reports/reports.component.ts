import { Component, OnDestroy, OnInit } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription, finalize } from 'rxjs';
import {
  AdminReportQuery,
  AdminReportPeriod,
  MachineReportBlock,
  MachineReportResult,
  ReportCustomer,
  ReportMachine,
  ReportsService
} from './reports.service';

@Component({
  selector: 'app-reports',
  standalone: false,
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.scss'
})
export class ReportsComponent implements OnInit, OnDestroy {
  customers: ReportCustomer[] = [];
  machines: ReportMachine[] = [];
  customerName = '';
  timeZone = 'Asia/Kolkata';
  selectedCustomerId = '';
  selectedMachineIds = new Set<string>();
  allMachinesSelected = false;
  report: MachineReportResult | null = null;
  previewUrl: SafeResourceUrl | null = null;

  loadingCustomers = false;
  loadingMachines = false;
  machinesLoaded = false;
  loadingReport = false;
  loadingPdf = false;
  error: string | null = null;
  message: string | null = null;

  selectedPeriod: AdminReportPeriod = 'day';
  selectedDate = '';
  fromDate = '';
  fromTime = '00:00';
  toDate = '';
  toTime = '23:59';
  selectedMonth = new Date().getMonth() + 1;
  selectedYear = new Date().getFullYear();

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
  private lastReportQuery: AdminReportQuery | null = null;
  private customersSub?: Subscription;
  private machinesSub?: Subscription;
  private reportSub?: Subscription;
  private pdfSub?: Subscription;

  constructor(
    private readonly reports: ReportsService,
    private readonly sanitizer: DomSanitizer
  ) {}

  ngOnInit(): void {
    this.loadCustomers();
  }

  ngOnDestroy(): void {
    this.customersSub?.unsubscribe();
    this.machinesSub?.unsubscribe();
    this.reportSub?.unsubscribe();
    this.pdfSub?.unsubscribe();
    this.clearPreview();
  }

  get years(): number[] {
    const currentYear = new Date().getFullYear();
    return Array.from({ length: currentYear - 1999 }, (_, index) => currentYear - index);
  }

  get canGenerate(): boolean {
    return !!this.selectedCustomerId &&
      (!!this.machines.length && (this.allMachinesSelected || this.selectedMachineIds.size > 0)) &&
      !this.loadingReport;
  }

  loadCustomers(): void {
    this.customersSub?.unsubscribe();
    this.loadingCustomers = true;
    this.error = null;
    this.customersSub = this.reports.listCustomers().pipe(
      finalize(() => {
        this.loadingCustomers = false;
      })
    ).subscribe({
      next: (response) => {
        if (!response?.status || !Array.isArray(response?.data)) {
          this.customers = [];
          this.error = response?.message || 'The server returned an invalid customer-list response.';
          return;
        }
        this.customers = response.data;
        if (!this.customers.length) this.message = 'No customers are available for reporting.';
      },
      error: (error: unknown) => {
        this.setErrorFromResponse(error, 'Unable to load customers.');
      }
    });
  }

  onCustomerChange(customerId?: string): void {
    if (customerId !== undefined) {
      this.selectedCustomerId = customerId;
    }

    this.machinesSub?.unsubscribe();
    this.reportSub?.unsubscribe();
    this.pdfSub?.unsubscribe();
    this.machines = [];
    this.machinesLoaded = false;
    this.customerName = '';
    this.selectedMachineIds.clear();
    this.allMachinesSelected = false;
    this.report = null;
    this.lastReportQuery = null;
    this.loadingReport = false;
    this.loadingPdf = false;
    this.error = null;
    this.message = null;
    this.clearPreview();

    const requestedCustomerId = String(this.selectedCustomerId || '').trim();
    if (!requestedCustomerId) {
      this.loadingMachines = false;
      return;
    }

    this.loadingMachines = true;
    this.machinesSub = this.reports.listMachines(requestedCustomerId).pipe(
      finalize(() => {
        if (String(this.selectedCustomerId || '').trim() === requestedCustomerId) {
          this.loadingMachines = false;
        }
      })
    ).subscribe({
      next: (response) => {
        if (String(this.selectedCustomerId || '').trim() !== requestedCustomerId) return;
        const data = response?.data;
        if (!response?.status || !data || !Array.isArray(data.machines)) {
          this.error = response?.message || 'The server returned an invalid machine-list response.';
          return;
        }

        this.customerName = data.customerName;
        this.timeZone = data.timeZone || 'Asia/Kolkata';
        this.machines = data.machines;
        this.machinesLoaded = true;
        this.setDefaultDates();
        if (!this.machines.length) {
          this.message = 'No machines are registered to this customer.';
        }
      },
      error: (error: unknown) => {
        if (String(this.selectedCustomerId || '').trim() !== requestedCustomerId) return;
        this.setErrorFromResponse(error, 'Unable to load this customer’s machines.');
      }
    });
  }

  toggleMachine(machineId: string, checked: boolean): void {
    this.report = null;
    this.lastReportQuery = null;
    this.clearPreview();
    this.error = null;

    if (this.allMachinesSelected) {
      this.allMachinesSelected = false;
      this.selectedMachineIds = new Set(
        this.machines
          .filter((machine) => machine.machineId !== machineId)
          .map((machine) => machine.machineId)
      );
      if (checked) this.selectedMachineIds.add(machineId);
      return;
    }

    if (checked) this.selectedMachineIds.add(machineId);
    else this.selectedMachineIds.delete(machineId);
  }

  selectAllMachines(checked: boolean): void {
    this.allMachinesSelected = checked;
    this.selectedMachineIds = checked
      ? new Set(this.machines.map((machine) => machine.machineId))
      : new Set();
    this.report = null;
    this.lastReportQuery = null;
    this.clearPreview();
  }

  generateReport(): void {
    if (!this.canGenerate) return;
    if (!this.validatePeriod()) return;

    const machineIds = this.allMachinesSelected
      ? ['all']
      : Array.from(this.selectedMachineIds);
    this.error = null;
    this.message = null;
    this.report = null;
    this.lastReportQuery = null;
    this.clearPreview();
    this.loadingReport = true;

    const options: AdminReportQuery = {
      customerId: this.selectedCustomerId,
      machineIds,
      period: this.selectedPeriod,
      date: this.selectedDate,
      fromDate: this.fromDate,
      fromTime: this.fromTime,
      toDate: this.toDate,
      toTime: this.toTime,
      month: this.selectedMonth,
      year: this.selectedYear
    };
    this.reportSub?.unsubscribe();
    this.reportSub = this.reports.generateReport(options).pipe(
      finalize(() => {
        this.loadingReport = false;
      })
    ).subscribe({
      next: (response) => {
        if (!response?.status || !response?.data) {
          this.error = response?.message || 'The server returned an invalid report response.';
          return;
        }
        this.report = response.data;
        this.lastReportQuery = options;
      },
      error: (error: unknown) => {
        this.setErrorFromResponse(error, 'Unable to generate this report.');
      }
    });
  }

  previewPdf(): void {
    if (!this.report || !this.lastReportQuery || this.loadingPdf) return;
    this.pdfSub?.unsubscribe();
    this.loadingPdf = true;
    this.error = null;
    this.pdfSub = this.reports.downloadPdf(this.lastReportQuery).pipe(
      finalize(() => {
        this.loadingPdf = false;
      })
    ).subscribe({
      next: (blob) => {
        this.clearPreview();
        this.previewObjectUrl = URL.createObjectURL(blob);
        this.previewUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.previewObjectUrl);
      },
      error: (error: unknown) => {
        this.setErrorFromResponse(error, 'Unable to create the PDF preview.');
      }
    });
  }

  downloadPdf(): void {
    if (!this.report || !this.lastReportQuery || this.loadingPdf) return;
    this.pdfSub?.unsubscribe();
    this.loadingPdf = true;
    this.error = null;
    this.pdfSub = this.reports.downloadPdf(this.lastReportQuery).pipe(
      finalize(() => {
        this.loadingPdf = false;
      })
    ).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `SDAS_Admin_Hourly_Summary_${this.report?.from.slice(0, 10) || 'report'}.pdf`;
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
      },
      error: (error: unknown) => {
        this.setErrorFromResponse(error, 'Unable to download the PDF.');
      }
    });
  }

  reportSettingsChanged(): void {
    this.report = null;
    this.lastReportQuery = null;
    this.clearPreview();
    this.error = null;
  }

  getLotTotal(machine: MachineReportBlock, lot: string): number {
    return machine.rows.reduce((sum, row) => sum + Number(row.lots[lot] || 0), 0);
  }

  formatDateTime(value: string | null): string {
    if (!value) return 'No readings yet';
    return new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: this.timeZone
    }).format(new Date(value));
  }

  availableRange(machine: ReportMachine): string {
    if (!machine.availableFrom || !machine.availableTo) return 'No readings available';
    return `${this.formatDateTime(machine.availableFrom)} – ${this.formatDateTime(machine.availableTo)}`;
  }

  periodLabel(period: AdminReportPeriod): string {
    const labels: Record<AdminReportPeriod, string> = {
      day: 'Daily',
      time: 'Time-based',
      month: 'Monthly',
      firstHalf: 'First half',
      secondHalf: 'Second half',
      custom: 'Custom range'
    };
    return labels[period];
  }

  isEmpty(machine: MachineReportBlock): boolean {
    return machine.recordCount === 0;
  }

  private validatePeriod(): boolean {
    if (this.selectedPeriod === 'day' || this.selectedPeriod === 'time') {
      if (!this.selectedDate) {
        this.error = 'Select a report date.';
        return false;
      }
    }
    if (this.selectedPeriod === 'time' && (!this.fromTime || !this.toTime)) {
      this.error = 'Select both a start time and an end time.';
      return false;
    }
    if (this.selectedPeriod === 'time' && this.toTime < this.fromTime) {
      this.error = 'End time must be on or after start time.';
      return false;
    }
    if (this.selectedPeriod === 'custom') {
      if (!this.fromDate || !this.toDate || this.toDate < this.fromDate) {
        this.error = 'Select a valid custom date range.';
        return false;
      }
      if (this.fromDate === this.toDate && this.toTime < this.fromTime) {
        this.error = 'End time must be on or after start time.';
        return false;
      }
      if (!this.fromTime || !this.toTime) {
        this.error = 'Select both a start time and an end time.';
        return false;
      }
    }
    return true;
  }

  private setDefaultDates(): void {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: this.timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const today = `${values['year']}-${values['month']}-${values['day']}`;
    this.selectedDate = today;
    this.fromDate = today;
    this.toDate = today;
    this.toTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: this.timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).format(new Date());
    this.selectedMonth = Number(values['month']);
    this.selectedYear = Number(values['year']);
  }

  private clearPreview(): void {
    if (this.previewObjectUrl) URL.revokeObjectURL(this.previewObjectUrl);
    this.previewObjectUrl = null;
    this.previewUrl = null;
  }

  private setErrorFromResponse(error: unknown, fallback: string): void {
    if (error instanceof HttpErrorResponse && error.error instanceof Blob) {
      this.error = fallback;
      error.error.text().then((text) => {
        try {
          const parsed = JSON.parse(text);
          this.error = parsed?.message || parsed?.error || fallback;
        } catch {
          this.error = text.trim() || error.message || fallback;
        }
      }).catch(() => {
        this.error = error.message || fallback;
      });
      return;
    }
    this.error = this.getErrorMessage(error, fallback);
  }

  private getErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (typeof error.error === 'string' && error.error.trim()) {
        try {
          const parsed = JSON.parse(error.error);
          return parsed?.message || parsed?.error || error.error;
        } catch {
          return error.error.trim();
        }
      }
      return error.error?.message || error.error?.error || error.message || fallback;
    }
    if (error instanceof Error && error.name === 'TimeoutError') {
      return 'The request timed out. Please check that the server is running and try again.';
    }
    return error instanceof Error ? error.message : fallback;
  }
}
