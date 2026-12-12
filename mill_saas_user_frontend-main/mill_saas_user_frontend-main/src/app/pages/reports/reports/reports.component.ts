import { Component, OnInit } from '@angular/core';
import { DEMO_REPORT_MACHINES, ReportMachine, ReportService } from '../reports.service';

@Component({
  selector: 'app-reports',
  standalone: false,
  templateUrl: './reports.component.html',
  styleUrls: ['./reports.component.scss']
})
export class ReportsComponent implements OnInit {
  machines: ReportMachine[] = [];
  customerName = '';
  loading = false;
  error: string | null = null;
  showingDemoMachines = false;

  constructor(private reports: ReportService) {}

  ngOnInit(): void {
    this.loading = true;
    this.reports.fetchReportMachines().subscribe({
      next: (response) => {
        this.customerName = response.data.customerName || '';
        const authorizedMachines = response.data.machines || [];
        this.showingDemoMachines = authorizedMachines.length === 0;
        this.machines = authorizedMachines.length ? authorizedMachines : DEMO_REPORT_MACHINES;
        this.loading = false;
      },
      error: (error) => {
        this.error = error?.error?.message || 'Unable to load authorized machines.';
        this.loading = false;
      }
    });
  }
}
