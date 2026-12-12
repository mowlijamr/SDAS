// import { Component, OnInit } from '@angular/core';
// import { firstValueFrom } from 'rxjs';
// import { CustomerStore } from '../customer-view.store';
// import { CommonapiService } from '../../services/commonapi/commonapi.service';
// import { AlertService } from '../../services/alert/alert.service';
// import { Router } from '@angular/router';

// type ApiRow = {
//   _id: string;
//   deviceRef: {
//     _id: string;
//     deviceId: string;
//     serialNumber: string;
//     modelNumber: string;
//     softwareVersion: string;
//     status: string;
//     isdeleted: boolean;
//   };
//   deviceId: string;
//   ethIp?: string;
// };

// type ViewRow = {
//   _id: string;
//   deviceId: string;
//   serialNumber: string;
//   modelNumber: string;
//   softwareVersion: string;
//   status: string;
//   ethIp?: string;
// };

// @Component({
//   selector: 'app-customer-devices',
//   standalone: false,
//   templateUrl: './customer-devices.component.html',
//   styleUrl: './customer-devices.component.scss',
// })
// export class CustomerDevicesComponent implements OnInit {
//   constructor(
//     public store: CustomerStore,
//     private api: CommonapiService,
//     private alert: AlertService,
//     private router: Router
//   ) {}

//   loading = false;
//   errorMessage: string = '';
//   searchText = '';
//   pageSize = 10;
//   currentPage = 1;
//   totalRecords = 0;
//   totalPages = 0;
//   paginationItems: any[] = [];
//   private pageBuffer: ViewRow[] = [];

//   async ngOnInit(): Promise<void> {
//     await this.loadPage();
//   }

//   onSearch() {
//     this.applySearchToStore();
//   }

//   onPageSizeChange(size: number) {
//     this.pageSize = size;
//     this.currentPage = 1;
//     this.loadPage();
//   }

//   onPageChange(page: number) {
//     if (page < 1 || page > this.totalPages) return;
//     this.currentPage = page;
//     this.loadPage();
//   }

//   trackByPage(index: number, item: any) {
//     return item.page;
//   }

//   private async getCustomerId(): Promise<string | null> {
//     const c: any = await firstValueFrom(this.store.customer$);
//     return c?._id || c?.id || null;
//   }

//   async loadPage() {
//     this.loading = true;
//     this.errorMessage = '';
//     try {
//       const customerId = await this.getCustomerId();
//       if (!customerId) {
//         this.errorMessage = 'No customer selected';
//         this.loading = false;
//         return;
//       }
//       const qp = `page=${this.currentPage}&limit=${this.pageSize}`;
//       this.api
//         .fetchData({ customerId }, 'devices', `customer/list?${qp}`)
//         .subscribe({
//           next: async (res: any) => {
//             const rows: ApiRow[] = res?.data || [];
//             const meta = res?.meta || {
//               total: rows.length,
//               pages: 1,
//               page: 1,
//               limit: this.pageSize,
//             };
//             const mapped: ViewRow[] = rows.map((r) => ({
//               _id: r._id,
//               deviceId: r.deviceRef?.deviceId || r.deviceId || '',
//               serialNumber: r.deviceRef?.serialNumber || '',
//               modelNumber: r.deviceRef?.modelNumber || '',
//               softwareVersion: r.deviceRef?.softwareVersion || '',
//               status: r.deviceRef?.status || 'Unknown',
//               recId: r.deviceRef?._id,
//               ethIp: (r as any).ethIp || '',
//             }));
//             this.pageBuffer = mapped;
//             const filtered = this.filterRows(mapped, this.searchText);
//             if ((this.store as any).set) {
//               const cur: any = await firstValueFrom(this.store.customer$);
//               (this.store as any).set({ ...cur, devices: filtered });
//             } else if ((this.store as any).patch) {
//               (this.store as any).patch({ devices: filtered });
//             } else {
//               (this.store as any).snapshot = {
//                 ...(this.store as any).snapshot,
//                 devices: filtered,
//               };
//             }
//             this.totalRecords = meta.total ?? filtered.length;
//             this.totalPages =
//               meta.pages ?? Math.ceil(this.totalRecords / this.pageSize);
//             this.buildPagination();
//           },
//           error: (err: any) => {
//             this.errorMessage = err?.error?.message || 'Failed to load devices';
//             this.alert.error(this.errorMessage);
//           },
//           complete: () => {
//             this.loading = false;
//           },
//         });
//     } catch {
//       this.errorMessage = 'Failed to load devices';
//       this.loading = false;
//     }
//   }

//   private applySearchToStore() {
//     const filtered = this.filterRows(this.pageBuffer, this.searchText);
//     if ((this.store as any).patch) {
//       (this.store as any).patch({ devices: filtered });
//     } else if ((this.store as any).set) {
//       this.store.customer$
//         .subscribe((cur) => {
//           (this.store as any).set({ ...(cur as any), devices: filtered });
//         })
//         .unsubscribe();
//     } else {
//       (this.store as any).snapshot = {
//         ...(this.store as any).snapshot,
//         devices: filtered,
//       };
//     }
//   }

//   private filterRows(rows: ViewRow[], q: string): ViewRow[] {
//     const qq = (q || '').trim().toLowerCase();
//     if (!qq) return rows;
//     return rows.filter((r) =>
//       `${r.deviceId} ${r.serialNumber} ${r.modelNumber} ${r.softwareVersion}`
//         .toLowerCase()
//         .includes(qq)
//     );
//   }

//   private buildPagination() {
//     const p = this.currentPage;
//     const pages = this.totalPages;
//     const out: Array<{ page: number | '...'; isActive?: boolean }> = [];
//     if (pages <= 5) {
//       for (let i = 1; i <= pages; i++) out.push({ page: i, isActive: i === p });
//     } else {
//       out.push({ page: 1, isActive: p === 1 });
//       if (p > 3) out.push({ page: '...' });
//       for (let i = Math.max(2, p - 1); i <= Math.min(pages - 1, p + 1); i++) {
//         out.push({ page: i, isActive: i === p });
//       }
//       if (p < pages - 2) out.push({ page: '...' });
//       out.push({ page: pages, isActive: p === pages });
//     }
//     this.paginationItems = out;
//   }

//   statusBadgeClass(status: string) {
//     const s = (status || '').toLowerCase();
//     if (s === 'provisioned' || s === 'linked' || s === 'active')
//       return 'bg-success';
//     if (s === 'created' || s === 'inactive') return 'bg-secondary';
//     return 'bg-warning text-dark';
//   }

//   view(row: any) {
//     console.log('row ', row);
//     this.router.navigate(['/app/devices/view'], {
//       state: { recId: row.recId },
//     });
//   }

//   async updateIp(row: any) {
//     try {
//       const customerId = await this.getCustomerId();
//       if (!customerId) {
//         this.alert.error('No customer selected');
//         return;
//       }
//       const current = row.ethIp || '';
//       const input = window.prompt('Enter new static IP address', current);
//       if (input === null) {
//         return;
//       }
//       const ethIp = (input || '').trim();
//       if (!ethIp) {
//         this.alert.error('IP address is required.');
//         return;
//       }
//       const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
//       if (!ipv4Regex.test(ethIp)) {
//         this.alert.error(
//           'Please enter a valid IPv4 address (e.g. 192.168.1.10).'
//         );
//         return;
//       }
//       this.loading = true;
//       this.api
//         .fetchData(
//           {
//             deviceId: row.deviceId,
//             customerId,
//             ethIp,
//           },
//           'devices',
//           'updateIp'
//         )
//         .subscribe({
//           next: (res: any) => {
//             this.alert.success(res?.message || 'Device IP updated.');
//             this.loadPage();
//           },
//           error: (err: any) => {
//             const msg = err?.error?.message || 'Failed to update device IP.';
//             this.alert.error(msg);
//             this.loading = false;
//           },
//         });
//     } catch {
//       this.alert.error('Failed to update device IP.');
//     }
//   }
// }

import { Component, OnInit } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CustomerStore } from '../customer-view.store';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';
import { Router } from '@angular/router';

type ApiRow = {
  _id: string;
  deviceRef: {
    _id: string;
    deviceId: string;
    serialNumber: string;
    modelNumber: string;
    softwareVersion: string;
    status: string;
    isdeleted: boolean;
  };
  deviceId: string; // duplicate of deviceRef.deviceId
  ethIp?: string;   // from DevicesMap
  ethGw?: string;
  ethMask?: string;
};

type ViewRow = {
  _id: string;             // link mapping doc id
  deviceId: string;
  serialNumber: string;
  modelNumber: string;
  softwareVersion: string;
  status: string;          // Provisioned/Created/linked/etc.
  recId: string;           // deviceRef _id
  ethIp?: string;
  ethGw?: string;
  ethMask?: string;
};

@Component({
  selector: 'app-customer-devices',
  standalone: false,
  templateUrl: './customer-devices.component.html',
  styleUrl: './customer-devices.component.scss',
})
export class CustomerDevicesComponent implements OnInit {
  constructor(
    public store: CustomerStore,
    private api: CommonapiService,
    private alert: AlertService,
    private router: Router
  ) {}

  // --- Table state ---
  loading = false;
  errorMessage: string = '';

  searchText = '';
  pageSize = 10;
  currentPage = 1;

  totalRecords = 0;
  totalPages = 0;
  paginationItems: any[] = [];

  // cache of the current page (for client-side search)
  private pageBuffer: ViewRow[] = [];

  // --- Update IP modal state ---
  showIpModal = false;
  updatingIp = false;
  selectedDevice: ViewRow | null = null;
  ipForm: { ethIp: string; ethGw: string; ethMask: string } = {
    ethIp: '',
    ethGw: '',
    ethMask: ''
  };

  async ngOnInit(): Promise<void> {
    await this.loadPage();
  }

  // --- Search / Paging handlers ---
  onSearch() {
    this.applySearchToStore();
  }

  onPageSizeChange(size: number) {
    this.pageSize = size;
    this.currentPage = 1;
    this.loadPage();
  }

  onPageChange(page: number) {
    if (page < 1 || page > this.totalPages) return;
    this.currentPage = page;
    this.loadPage();
  }

  // --- TrackBy for pagination ---
  trackByPage(index: number, item: any) {
    return item.page;
  }

  // --- API integration ---
  private async getCustomerId(): Promise<string | null> {
    const c: any = await firstValueFrom(this.store.customer$);
    return c?._id || c?.id || null;
  }

  async loadPage() {
    this.loading = true;
    this.errorMessage = '';

    try {
      const customerId = await this.getCustomerId();
      if (!customerId) {
        this.errorMessage = 'No customer selected';
        this.loading = false;
        return;
      }

      const qp = `page=${this.currentPage}&limit=${this.pageSize}`;
      this.api.fetchData({ customerId }, 'devices', `customer/list?${qp}`).subscribe({
        next: async (res: any) => {
          const rows: ApiRow[] = res?.data || [];
          const meta = res?.meta || {
            total: rows.length,
            pages: 1,
            page: 1,
            limit: this.pageSize
          };

          // map to view rows
          const mapped: ViewRow[] = rows.map(r => ({
            _id: r._id,
            deviceId: r.deviceRef?.deviceId || r.deviceId || '',
            serialNumber: r.deviceRef?.serialNumber || '',
            modelNumber: r.deviceRef?.modelNumber || '',
            softwareVersion: r.deviceRef?.softwareVersion || '',
            status: r.deviceRef?.status || 'Unknown',
            recId: r.deviceRef?._id,
            ethIp: (r as any).ethIp || '',
            ethGw: (r as any).ethGw || '',
            ethMask: (r as any).ethMask || ''
          }));

          // keep a buffer of current page for client-side search
          this.pageBuffer = mapped;

          // apply search filter (if any) before placing into store
          const filtered = this.filterRows(mapped, this.searchText);

          // put into store so template uses c.devices directly
          if ((this.store as any).set) {
            const cur: any = await firstValueFrom(this.store.customer$);
            (this.store as any).set({ ...cur, devices: filtered });
          } else if ((this.store as any).patch) {
            (this.store as any).patch({ devices: filtered });
          } else {
            (this.store as any).snapshot = {
              ...(this.store as any).snapshot,
              devices: filtered
            };
          }

          // pagination meta (from server)
          this.totalRecords = meta.total ?? filtered.length;
          this.totalPages =
            meta.pages ?? Math.ceil(this.totalRecords / this.pageSize);
          this.buildPagination();
        },
        error: (err: any) => {
          this.errorMessage = err?.error?.message || 'Failed to load devices';
          this.alert.error(this.errorMessage);
        },
        complete: () => {
          this.loading = false;
        }
      });
    } catch {
      this.errorMessage = 'Failed to load devices';
      this.loading = false;
    }
  }

  private applySearchToStore() {
    const filtered = this.filterRows(this.pageBuffer, this.searchText);
    if ((this.store as any).patch) {
      (this.store as any).patch({ devices: filtered });
    } else if ((this.store as any).set) {
      this.store.customer$.subscribe(cur => {
        (this.store as any).set({ ...(cur as any), devices: filtered });
      }).unsubscribe();
    } else {
      (this.store as any).snapshot = {
        ...(this.store as any).snapshot,
        devices: filtered
      };
    }
  }

  private filterRows(rows: ViewRow[], q: string): ViewRow[] {
    const qq = (q || '').trim().toLowerCase();
    if (!qq) return rows;
    return rows.filter(r =>
      `${r.deviceId} ${r.serialNumber} ${r.modelNumber} ${r.softwareVersion}`
        .toLowerCase()
        .includes(qq)
    );
  }

  private buildPagination() {
    const p = this.currentPage;
    const pages = this.totalPages;
    const out: Array<{ page: number | '...'; isActive?: boolean }> = [];

    if (pages <= 5) {
      for (let i = 1; i <= pages; i++) out.push({ page: i, isActive: i === p });
    } else {
      out.push({ page: 1, isActive: p === 1 });
      if (p > 3) out.push({ page: '...' });
      for (let i = Math.max(2, p - 1); i <= Math.min(pages - 1, p + 1); i++) {
        out.push({ page: i, isActive: i === p });
      }
      if (p < pages - 2) out.push({ page: '...' });
      out.push({ page: pages, isActive: p === pages });
    }
    this.paginationItems = out;
  }

  // UI helpers
  statusBadgeClass(status: string) {
    const s = (status || '').toLowerCase();
    if (s === 'provisioned' || s === 'linked' || s === 'active') return 'bg-success';
    if (s === 'created' || s === 'inactive') return 'bg-secondary';
    return 'bg-warning text-dark';
  }

  view(row: any) {
    this.router.navigate(['/app/devices/view'], { state: { recId: row.recId } });
  }

  // =========== Modal handlers for Update IP ===========

  openIpModal(row: any) {
    this.selectedDevice = row;
    this.ipForm.ethIp = row.ethIp || '';
    this.ipForm.ethGw = row.ethGw || '';
    this.ipForm.ethMask = row.ethMask || '';
    this.showIpModal = true;
    this.updatingIp = false;
  }

  closeIpModal() {
    if (this.updatingIp) return; // avoid closing during update
    this.showIpModal = false;
    this.selectedDevice = null;
    this.ipForm = { ethIp: '', ethGw: '', ethMask: '' };
  }

  private isValidIpv4(v: string): boolean {
    const raw = (v || '').trim();
    if (!raw) return false;
    const ipv4Regex = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
    return ipv4Regex.test(raw);
  }

  async confirmUpdateIp() {
    if (!this.selectedDevice) return;

    const ethIp = (this.ipForm.ethIp || '').trim();
    const ethGw = (this.ipForm.ethGw || '').trim();
    const ethMask = (this.ipForm.ethMask || '').trim();

    // Require IP, gateway/mask optional
    if (!ethIp) {
      this.alert.error('IP address is required.');
      return;
    }
    if (!this.isValidIpv4(ethIp)) {
      this.alert.error('Please enter a valid IPv4 address for IP.');
      return;
    }
    if (ethGw && !this.isValidIpv4(ethGw)) {
      this.alert.error('Please enter a valid IPv4 address for Gateway.');
      return;
    }
    if (ethMask && !this.isValidIpv4(ethMask)) {
      this.alert.error('Please enter a valid IPv4 address for Subnet Mask.');
      return;
    }

    const customerId = await this.getCustomerId();
    if (!customerId) {
      this.alert.error('No customer selected.');
      return;
    }

    this.updatingIp = true;
    this.api
      .fetchData(
        {
          deviceId: this.selectedDevice.deviceId,
          customerId,
          ethIp,
          ethGw: ethGw || null,
          ethMask: ethMask || null
        },
        'devices',
        'updateIp'
      )
      .subscribe({
        next: (res: any) => {
          this.alert.success(res?.message || 'Device network updated.');
          this.updatingIp = false;
          this.showIpModal = false;
          this.selectedDevice = null;
          this.ipForm = { ethIp: '', ethGw: '', ethMask: '' };
          this.loadPage();
        },
        error: (err: any) => {
          const msg = err?.error?.message || 'Failed to update device network.';
          this.alert.error(msg);
          this.updatingIp = false;
        }
      });
  }
}