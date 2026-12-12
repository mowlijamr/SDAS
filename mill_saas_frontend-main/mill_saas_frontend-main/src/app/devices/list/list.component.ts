import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';

type ApiDevice = {
  _id: string;
  deviceId: string;
  serialNumber: string;
  modelNumber: string;
  softwareVersion: string;
  status: string;
  createdAt?: string;
  updatedAt?: string;
  iotdata?: any;
};

type DeviceRow = {
  _id: string;
  deviceId: string;
  serialNumber: string;
  modelNumber: string;
  softwareVersion: string;
  status: string; // Created | Active | Inactive ...
};

@Component({
  selector: 'app-list',
  standalone: false,
  templateUrl: './list.component.html',
  styleUrl: './list.component.scss'
})
export class ListComponent implements OnInit {
  constructor(
    private router: Router,
    private api: CommonapiService,
    private alert: AlertService
  ) {}

  // UI state
  loading = false;
  searchText = '';
  pageSize = 10;
  currentPage = 1;
  totalRecords = 0;
  totalPages = 1;
  paginationItems: Array<{ page: number | '...'; isActive?: boolean }> = [];

  // summary (fill what we can; total from server)
  summary = { totalDevices: 0, online: 0, offline: 0, unclaimed: 0 };

  // table data
  private all: DeviceRow[] = []; // current page (or filtered)
  data: DeviceRow[] = [];

  ngOnInit() {
    this.loadDevices();
  }

  // ---- API ----
  loadDevices() {
    this.loading = true;

    const qs = `page=${this.currentPage}&limit=${this.pageSize}`; // tweak status if needed
    this.api.fetchData({}, 'devices', `list?${qs}`).subscribe({
      next: (res: any) => {
        const rows: ApiDevice[] = res?.data || [];
        const meta = res?.meta || { total: rows.length, page: 1, pages: 1, limit: this.pageSize };

        // map to view rows
        this.all = rows.map(d => ({
          _id: d._id,
          deviceId: d.deviceId,
          serialNumber: d.serialNumber,
          modelNumber: d.modelNumber,
          softwareVersion: d.softwareVersion,
          status: d.status
        }));

        // client-side search on the page’s rows (server didn’t specify q)
        this.applySearchToCurrentPage();

        // pagination from server meta
        this.totalRecords = meta.total ?? this.all.length;
        this.totalPages = Math.max(1, meta.pages ?? Math.ceil(this.totalRecords / this.pageSize));
        this.buildPagination();

        // summary
        this.summary.totalDevices = this.totalRecords;
        // If you track online/offline/unclaimed in API, map them here; otherwise keep 0.
      },
      error: (err: any) => {
        this.alert.error(err?.error?.message || 'Failed to load devices.');
      },
      complete: () => {
        this.loading = false;
      }
    });
  }

  // ---- search & paging (client-side search across the current page) ----
  onSearch() {
    this.currentPage = 1;
    this.applySearchToCurrentPage();
    this.buildPagination();
  }

  onPageSizeChange(size: number) {
    this.pageSize = +size;
    this.currentPage = 1;
    this.loadDevices(); // request server again with new limit
  }

  onPageChange(page: number) {
    if (page < 1 || page > this.totalPages) return;
    this.currentPage = page;
    this.loadDevices(); // ask server page=…
  }

  private applySearchToCurrentPage() {
    const q = (this.searchText || '').trim().toLowerCase();
    const pageRows = q
      ? this.all.filter(r =>
          `${r.deviceId} ${r.serialNumber} ${r.modelNumber} ${r.softwareVersion}`
            .toLowerCase()
            .includes(q)
        )
      : this.all;

    // since server already paged, just show filtered rows (no additional slice)
    this.data = pageRows;
  }

  private buildPagination() {
    const p = this.currentPage;
    const total = this.totalPages;
    const items: Array<{ page: number | '...'; isActive?: boolean }> = [];

    if (total <= 5) {
      for (let i = 1; i <= total; i++) items.push({ page: i, isActive: i === p });
    } else {
      items.push({ page: 1, isActive: p === 1 });
      if (p > 3) items.push({ page: '...' });
      for (let i = Math.max(2, p - 1); i <= Math.min(total - 1, p + 1); i++) {
        items.push({ page: i, isActive: i === p });
      }
      if (p < total - 2) items.push({ page: '...' });
      items.push({ page: total, isActive: p === total });
    }
    this.paginationItems = items;
  }

  // ---- actions ----
  view(row: DeviceRow) {
    this.router.navigate(['/app/devices/view'], { state: { data: row } });
  }
  edit(row: DeviceRow) { console.log('Edit', row); }
  remove(row: DeviceRow) { console.log('Remove', row); }

  // trackBy
  trackByRow = (_: number, r: DeviceRow) => r._id || r.deviceId;
  trackByPage = (_: number, it: { page: any }) => it.page;

  addDevice() {
    this.router.navigate(['/app/devices/create'], { state: { mode: 'create' } });
  }

  openCotaConfig(row: any) {
    this.router.navigate(['/app/devices/docota'], { state: { data: row } });
  }
  startFotaUpdate(row: any) {
    this.router.navigate(['/app/devices/dofota'], { state: { data: row } });
  }
  assignTenant(row: any) {
    this.router.navigate(['/app/devices/assign'], { state: { data: row } });
  }
}