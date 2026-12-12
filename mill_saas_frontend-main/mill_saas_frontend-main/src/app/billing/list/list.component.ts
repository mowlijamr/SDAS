import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';

type InvoiceStatus =
  | 'draft'
  | 'confirmed'
  | 'partially_paid'
  | 'paid'
  | 'cancelled';

@Component({
  selector: 'app-list',
  standalone: false,
  templateUrl: './list.component.html',
  styleUrl: './list.component.scss',
})
export class ListComponent {
  loading = false;
  searchText = '';
  pageSize = 10;
  currentPage = 1;
  summary = {
    revenue: 0,
    totalInvoices: 0,
    pendingPayments: 0,
    outstanding: 0,
  };
  data: any;
  totalRecords = 0;
  totalPages = 1;
  paginationItems: Array<{ page: number | '...'; isActive?: boolean }> = [];

  constructor(
    private router: Router,
    private api: CommonapiService,
    private alert: AlertService
  ) {}

  ngOnInit() {
    this.loadPage();
    this.loadmetrics();
  }

  private loadmetrics() {
    this.api.fetchData({}, 'cust', `bill/stats`).subscribe({
      next: (res: any) => {
        console.log('res ', res);
        this.summary.revenue = res.monthlyRevenue;
        this.summary.totalInvoices = res.totalInvoices;
        this.summary.pendingPayments = res.pendingPayments;
        this.summary.outstanding = res.outstanding;
      },
      error: (err) => {
        this.alert.error(err?.message || 'Failed to load details');
      },
    });
  }

  private loadPage() {
    this.loading = true;
    const q = this.searchText?.trim();
    const qs = new URLSearchParams({
      page: String(this.currentPage),
      limit: String(this.pageSize),
      ...(q ? { search: q } : {}),
    }).toString();

    this.api.fetchData({}, 'cust', `bill/list/all?${qs}`).subscribe({
      next: (res: any) => {
        const rows: any[] = res?.data ?? [];
        const count: number = res?.count ?? rows.length;
        this.data = rows;
        this.totalRecords = count;
        if (res?.summary) {
          this.summary = {
            revenue: res.summary.revenue ?? this.summary.revenue,
            totalInvoices:
              res.summary.totalInvoices ?? this.summary.totalInvoices,
            pendingPayments:
              res.summary.pendingPayments ?? this.summary.pendingPayments,
            outstanding: res.summary.outstanding ?? this.summary.outstanding,
          };
        }
        this.buildPagination();
        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        this.data = [];
        this.totalRecords = 0;
        this.buildPagination();
        this.alert.error(err?.message || 'Failed to load invoices');
      },
    });
  }

  private buildPagination() {
    this.totalPages = Math.max(1, Math.ceil(this.totalRecords / this.pageSize));
    const p = this.currentPage;
    const items: Array<{ page: number | '...'; isActive?: boolean }> = [];
    const push = (v: number | '...', a = false) =>
      items.push({ page: v, isActive: a });

    if (this.totalPages <= 5) {
      for (let i = 1; i <= this.totalPages; i++) push(i, i === p);
    } else {
      push(1, p === 1);
      if (p > 3) push('...');
      const s = Math.max(2, p - 1);
      const e = Math.min(this.totalPages - 1, p + 1);
      for (let i = s; i <= e; i++) push(i, i === p);
      if (p < this.totalPages - 2) push('...');
      push(this.totalPages, p === this.totalPages);
    }

    this.paginationItems = items;
  }

  onSearch() {
    this.currentPage = 1;
    this.loadPage();
  }

  onPageSizeChange(size: number) {
    this.pageSize = +size;
    this.currentPage = 1;
    this.loadPage();
  }

  onPageChange(page: number) {
    if (page < 1 || page > this.totalPages) return;
    this.currentPage = page;
    this.loadPage();
  }

  view(row: any) {
    this.router.navigate(['/app/billing/view'], {
      state: { data: row },
    });
  }

  addInvoice(): void {
    this.router.navigate(['/app/billing/create'], {
      state: { mode: 'create' },
    });
  }

  // editInvoice(row: any): void {
  //   this.router.navigate(['/app/billing/create'], { state: { mode: 'edit', id: row._id, data: row } });
  // }

  asCurrency(n: number): string {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(n);
  }

  trackByRow = (_: number, r: any) => r._id || r.invoiceNo;
  trackByPage = (_: number, it: { page: any }) => it.page;
}
