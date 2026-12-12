import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';

type Status = 'Active' | 'Suspended' | 'Inactive';

export interface CustomerRow {
  _id: string;
  companyName: string;
  contactPerson: string;
  email: string;
  phone: string;
  gstin: string;
  devices: number;
  status: Status;
  createdAt: string;
}

interface PagedResponse<T> {
  data: T[];
  count: number;
  message?: string;
  page?: number;
  limit?: number;
}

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
  private all: CustomerRow[] = [];
  data: CustomerRow[] = [];
  totalRecords = 0;
  totalPages = 1;
  paginationItems: Array<{ page: number | '...'; isActive?: boolean }> = [];
  private readonly listEndpoint = 'list';
  private readonly deleteEndpoint = 'remove';
  private readonly suspendEndpoint = 'suspend';
  private readonly activateEndpoint = 'activate';
  private readonly ns = 'cust';
  customerToDelete: CustomerRow | null = null;
  deleting = false;
  customerToSuspend: CustomerRow | null = null;
  suspending = false;
  customerToActivate: CustomerRow | null = null;
  activating = false;

  constructor(
    private router: Router,
    private service: CommonapiService,
    private alert: AlertService
  ) {}

  ngOnInit() {
    this.refresh();
  }

  refresh() {
    this.loading = true;
    const p = new URLSearchParams();
    p.set('page', String(this.currentPage));
    p.set('limit', String(this.pageSize));
    if (this.searchText.trim()) p.set('search', this.searchText.trim());

    this.service
      .fetchData({}, this.ns, `${this.listEndpoint}?${p.toString()}`)
      .subscribe({
        next: (res: PagedResponse<CustomerRow>) => {
          this.data = res?.data ?? [];
          this.totalRecords = res?.count ?? 0;
          if (typeof res.page === 'number') this.currentPage = res.page;
          if (typeof res.limit === 'number') this.pageSize = res.limit;

          this.buildPagination();
          this.loading = false;
          if (res?.message) this.alert.success(res.message);
        },
        error: (err) => {
          this.loading = false;
          this.data = [];
          this.totalRecords = 0;
          this.buildPagination();
          this.alert.error(err?.message ?? 'Failed to load customers');
          console.error(err);
        },
      });
  }

  private buildPagination() {
    this.totalPages = Math.max(1, Math.ceil(this.totalRecords / this.pageSize));
    const items: Array<{ page: number | '...'; isActive?: boolean }> = [];
    const p = this.currentPage;
    const push = (v: number | '...', active = false) =>
      items.push({ page: v, isActive: active });
    if (this.totalPages <= 5) {
      for (let i = 1; i <= this.totalPages; i++) push(i, i === p);
    } else {
      push(1, p === 1);
      if (p > 3) push('...');
      const start = Math.max(2, p - 1);
      const end = Math.min(this.totalPages - 1, p + 1);
      for (let i = start; i <= end; i++) push(i, i === p);
      if (p < this.totalPages - 2) push('...');
      push(this.totalPages, p === this.totalPages);
    }
    this.paginationItems = items;
  }

  onSearch() {
    this.currentPage = 1;
    this.refresh();
  }

  onPageSizeChange(size: number) {
    this.pageSize = +size;
    this.currentPage = 1;
    this.refresh();
  }
  onPageChange(page: number) {
    if (page < 1 || page > this.totalPages) return;
    this.currentPage = page;
    this.refresh();
  }

  view(row: CustomerRow) {
    this.router.navigate(['/app/customers/view/overview'], {
      state: { id: row._id },
    });
  }

  addCustomer(): void {
    this.router.navigate(['/app/customers/create'], {
      state: { mode: 'create' },
    });
  }

  editCustomer(row: any): void {
    this.router.navigate(['/app/customers/create'], {
      state: { mode: 'edit', id: row._id, preload: row },
    });
  }

  suspend(row: CustomerRow) {
    const next: Status = row.status === 'Suspended' ? 'Active' : 'Suspended';
    this.data = this.data.map((r) =>
      r._id === row._id ? { ...r, status: next } : r
    );
  }

  trackByRow = (_: number, r: CustomerRow) => r.email + r.gstin;
  trackByPage = (_: number, it: { page: any }) => it.page;

  openDelete(row: CustomerRow) {
    this.customerToDelete = row;
  }

  confirmDelete() {
    if (!this.customerToDelete?._id || this.deleting) return;
    this.deleting = true;
    const body = { identity: this.customerToDelete._id };
    this.service
      .fetchData(body, this.ns as any, this.deleteEndpoint)
      .subscribe({
        next: (res: any) => {
          this.deleting = false;
          const el = document.getElementById('confirmDeleteCustomer');
          const bs = (window as any).bootstrap;
          if (el && bs?.Modal) {
            const instance = bs.Modal.getInstance(el) || new bs.Modal(el);
            instance.hide();
          }
          this.alert.success(res?.message ?? 'Customer removed');
          this.customerToDelete = null;
          this.refresh();
        },
        error: (err) => {
          this.deleting = false;
          this.alert.error(err?.message ?? 'Failed to remove customer');
        },
      });
  }

  openSuspend(row: CustomerRow) {
    this.customerToSuspend = row;
  }

  confirmSuspend() {
    if (!this.customerToSuspend?._id || this.suspending) return;
    this.suspending = true;
    const body = { identity: this.customerToSuspend._id };
    this.service
      .fetchData(body, this.ns as any, this.suspendEndpoint)
      .subscribe({
        next: (res: any) => {
          this.suspending = false;
          const el = document.getElementById('confirmSuspendCustomer');
          const bs = (window as any).bootstrap;
          if (el && bs?.Modal) {
            const instance = bs.Modal.getInstance(el) || new bs.Modal(el);
            instance.hide();
          }
          this.alert.success(res?.message ?? 'Customer Suspended !!');
          this.customerToSuspend = null;
          this.refresh();
        },
        error: (err) => {
          this.suspending = false;
          this.alert.error(err?.message ?? 'Failed to remove customer');
        },
      });
  }

  openActivate(row: CustomerRow) {
    this.customerToActivate = row;
  }

  confirmActivate() {
    if (!this.customerToActivate?._id || this.activating) return;
    this.activating = true;
    const body = { identity: this.customerToActivate._id };
    this.service
      .fetchData(body, this.ns as any, this.activateEndpoint)
      .subscribe({
        next: (res: any) => {
          this.activating = false;
          const el = document.getElementById('confirmActivateCustomer');
          const bs = (window as any).bootstrap;
          if (el && bs?.Modal) {
            const instance = bs.Modal.getInstance(el) || new bs.Modal(el);
            instance.hide();
          }
          this.alert.success(res?.message ?? 'Customer Activateed !!');
          this.customerToActivate = null;
          this.refresh();
        },
        error: (err) => {
          this.activating = false;
          this.alert.error(err?.message ?? 'Failed to remove customer');
        },
      });
  }
}
