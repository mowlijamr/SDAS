import { Component, OnInit } from '@angular/core';
import { CustomerStore } from '../customer-view.store';
import { AlertService } from '../../services/alert/alert.service';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

declare const bootstrap: any;

@Component({
  selector: 'app-customer-machines',
  standalone: false,
  templateUrl: './customer-machines.component.html',
  styleUrl: './customer-machines.component.scss',
})
export class CustomerMachinesComponent implements OnInit {
  loading = false;
  errorMessage: string | null = null;
  searchText = '';
  pageSize = 10;
  currentPage = 1;
  totalRecords = 0;
  totalPages = 0;
  paginationItems: any[] = [];
  delTarget: any | null = null;
  deleteReason = '';
  deleting = false;
  private deleteModalRef: any;

  constructor(
    public store: CustomerStore,
    private alert: AlertService,
    private service: CommonapiService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.loadPage();
  }

  onSearch() {
    this.currentPage = 1;
    this.loadPage();
  }
  onPageSizeChange(size: number) {
    this.pageSize = size;
    this.currentPage = 1;
    this.loadPage();
  }
  onPageChange(page: number) {
    this.currentPage = page;
    this.loadPage();
  }

  trackByPage(index: number, item: any) {
    return item.page;
  }

  loadPage() {
    this.loading = true;
    this.errorMessage = null;
    try {
      this.totalRecords = this.store.snapshot?.machines?.length ?? 0;
      this.totalPages = Math.ceil(this.totalRecords / this.pageSize);
      this.paginationItems = Array.from(
        { length: this.totalPages },
        (_, i) => ({
          page: i + 1,
          isActive: i + 1 === this.currentPage,
        })
      );
    } catch (e) {
      this.errorMessage = 'Failed to load machines';
    } finally {
      this.loading = false;
    }
  }

  statusClass(status: string) {
    return status === 'Active' ? 'bg-success' : 'bg-secondary';
  }

  deviceLabel(c: any, deviceId: string) {
    const dev = c?.devices?.find((d: any) => d.id === deviceId);
    return dev ? `${dev.alias} (${dev.id})` : deviceId;
  }

  private async getCustomerId(): Promise<string | null> {
    const c: any = await firstValueFrom(this.store.customer$);
    return c?._id || c?.id || null;
  }

  async openEdit(m: any) {
    this.router.navigate(['/app/customers/editmachine'], {
      state: {
        customerId: await this.getCustomerId(),
        machine: m,
      },
    });
  }

  openDelete(m: any) {
    this.delTarget = m;
    this.deleteReason = '';
    const el = document.getElementById('deleteMachineModal');
    this.deleteModalRef = new bootstrap.Modal(el, { backdrop: 'static' });
    this.deleteModalRef.show();
  }

  cancelDelete() {
    if (this.deleteModalRef) this.deleteModalRef.hide();
    this.delTarget = null;
    this.deleteReason = '';
    this.deleting = false;
  }

  async confirmDelete() {
    if (!this.delTarget) return;
    const payload = {
      machineId: this.delTarget.machineId,
      customerId: await this.getCustomerId(),
      reason: (this.deleteReason || '').trim() || 'Removed',
    };
    this.deleting = true;
    this.service.fetchData(payload, 'machines', 'delete').subscribe({
      next: (_res: any) => {
        this.alert?.success?.('Machine removed');
        this.cancelDelete();
        this.loadPage();
      },
      error: (err) => {
        this.alert?.error?.(err?.error?.message || 'Failed to remove machine');
        this.deleting = false;
      },
    });
  }

}
