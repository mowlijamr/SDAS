import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { firstValueFrom, Subscription } from 'rxjs';
import { CustomerStore } from '../customer-view.store';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';
import { Modal } from 'bootstrap';

type ApiLocation = { _id: string; customerId: string; locationName: string; isdeleted?: boolean };
type ViewLocation = { _id: string; locationName: string };

@Component({
  selector: 'app-customer-locations',
  standalone: false,
  templateUrl: './customer-locations.component.html',
  styleUrl: './customer-locations.component.scss'
})
export class CustomerLocationsComponent implements OnInit {
  constructor(
    public store: CustomerStore,
    private api: CommonapiService,
    private alert: AlertService
  ) {}

  @ViewChild('addLocationModalRef') addLocationModalRef!: ElementRef<HTMLDivElement>;

  private addModal: Modal | null = null;
  private modalHiddenListener?: () => void;

  // ui state
  loading = false;
  savingAdd = false;
  errorMessage: string | null = null;

  // paging/search
  searchText = '';
  pageSize = 10;
  currentPage = 1;
  totalRecords = 0;
  totalPages = 0;
  paginationItems: any[] = [];

  // form model
  newLocation: { locationName?: string } = {};

  // cache for client-side paging
  private allLocations: ViewLocation[] = [];
  pagedLocations: ViewLocation[] = [];

  ngOnInit(): void {
    this.loadPage();
  }

  // ---------- Modal open/close (safe) ----------
  openAdd() {
    // Debounce multiple clicks: if already open, just focus the input
    if (this.addModal) {
      try { (this.addLocationModalRef.nativeElement.querySelector('input') as HTMLInputElement)?.focus(); } catch {}
      return;
    }

    // Ensure stale backdrops are gone before opening new one
    this.forceModalCleanup();

    this.addModal = new Modal(this.addLocationModalRef.nativeElement, {
      backdrop: true,
      keyboard: true,
      focus: true
    });

    // When hidden, clean up refs so next click can re-open cleanly
    const handler = () => {
      this.addModal = null;
      this.forceModalCleanup();
      // remove listener
      this.addLocationModalRef.nativeElement.removeEventListener('hidden.bs.modal', handler);
    };
    this.addLocationModalRef.nativeElement.addEventListener('hidden.bs.modal', handler);
    this.modalHiddenListener = handler;

    // reset form model each time
    this.onAddInit();

    this.addModal.show();
    // focus first input after show
    setTimeout(() => {
      try { (this.addLocationModalRef.nativeElement.querySelector('input') as HTMLInputElement)?.focus(); } catch {}
    }, 50);
  }

  private blurActive() {
    try { (document.activeElement as HTMLElement)?.blur?.(); } catch {}
  }

  closeAddModal() {
    this.blurActive(); // avoid aria-hidden warning on focused descendants
    if (this.addModal) {
      this.addModal.hide();
    } else {
      // safety cleanup if something went wrong
      this.forceModalCleanup();
    }
  }

  private forceModalCleanup() {
    document.body.classList.remove('modal-open');
    Array.from(document.querySelectorAll('.modal-backdrop')).forEach(b => b.parentElement?.removeChild(b));
    (this.addLocationModalRef?.nativeElement)?.setAttribute('aria-hidden', 'true');
  }

  // ---------- helpers ----------
  private async getCustomerId(): Promise<string | null> {
    const c: any = await firstValueFrom(this.store.customer$);
    return c?._id || c?.id || null;
  }

  private apiToView(loc: ApiLocation): ViewLocation {
    return { _id: loc._id, locationName: loc.locationName };
  }

  // ---------- search & paging ----------
  onSearch() { this.currentPage = 1; this.refreshClientPaging(); }
  onPageSizeChange(size: number) { this.pageSize = size; this.currentPage = 1; this.refreshClientPaging(); }
  onPageChange(page: number) { this.currentPage = page; this.refreshClientPaging(); }
  trackByPage(i: number, it: any) { return it.page; }

  // ---------- data loader ----------
  async loadPage() {
    this.loading = true;
    this.errorMessage = null;

    try {
      const customerId = await this.getCustomerId();
      if (!customerId) { this.errorMessage = 'No customer selected'; this.loading = false; return; }

      this.api.fetchData({ customerId }, 'cust', 'loca/list').subscribe({
        next: async (res: any) => {
          const rows: ApiLocation[] = (res?.data || res || []) as ApiLocation[];
          const viewRows = rows.map(r => this.apiToView(r));
          await this.patchCustomerStoreLocations(viewRows);
          this.allLocations = viewRows;

          this.totalRecords = viewRows.length;
          this.totalPages = Math.ceil(this.totalRecords / this.pageSize) || 1;
          this.paginationItems = Array.from({ length: this.totalPages }, (_, i) => ({
            page: i + 1,
            isActive: i + 1 === this.currentPage
          }));
        },
        error: () => {
          this.errorMessage = 'Failed to load locations';
          this.alert.error('Failed to load locations.');
        },
        complete: () => { this.loading = false; }
      });
    } catch {
      this.errorMessage = 'Failed to load locations';
      this.loading = false;
    }
  }

  private async patchCustomerStoreLocations(viewRows: ViewLocation[]) {
    const cur: any = await firstValueFrom(this.store.customer$);
    if ((this.store as any).set) {
      (this.store as any).set({ ...cur, locations: viewRows });
    } else if ((this.store as any).patch) {
      (this.store as any).patch({ locations: viewRows });
    } else {
      (this.store as any).snapshot = { ...(this.store as any).snapshot, locations: viewRows };
    }
  }

  private refreshClientPaging() {
    const q = (this.searchText || '').trim().toLowerCase();
    const filtered = q
      ? this.allLocations.filter(l => (l.locationName || '').toLowerCase().includes(q))
      : this.allLocations;

    this.totalRecords = filtered.length;
    this.totalPages = Math.max(1, Math.ceil(this.totalRecords / this.pageSize));
    this.currentPage = Math.min(this.currentPage, this.totalPages);
    const start = (this.currentPage - 1) * this.pageSize;
    this.pagedLocations = filtered.slice(start, start + this.pageSize);

    this.paginationItems = Array.from({ length: this.totalPages }, (_, i) => ({
      page: i + 1,
      isActive: i + 1 === this.currentPage
    }));
  }

  // ---------- ADD ----------
  onAddInit() { this.newLocation = {}; }

  onAddLocationSubmit(form: any) {
    if (!form?.valid) {
      Object.values(form.controls || {}).forEach((c: any) => c?.markAsTouched?.());
      return;
    }

    this.savingAdd = true;
    this.getCustomerId().then(customerId => {
      if (!customerId) { this.alert.error('No customer context'); this.savingAdd = false; return; }

      const payload = {
        customerId,
        name: (this.newLocation.locationName || '').trim()
      };

      this.api.fetchData(payload, 'cust', 'loca/create').subscribe({
        next: async (res: any) => {
          // optimistic add
          const created: ApiLocation | undefined = res?.data;
          if (created) {
            const newRow = this.apiToView(created);
            const merged = [newRow, ...this.allLocations];
            this.allLocations = merged;
            await this.patchCustomerStoreLocations(merged);
          }
          this.alert.success('Location added');
          this.closeAddModal();
          form.resetForm();
          this.loadPage(); // confirm with server
        },
        error: (err: any) => this.alert.error(err?.error?.message || 'Failed to add location.'),
        complete: () => (this.savingAdd = false),
      });
    });
  }

  // ---------- DELETE ----------
  onDelete(loc: any) {
    const recId = (loc?._id || loc?.id || '').toString();
    if (!recId) { this.alert.error('Missing location id'); return; }

    this.api.fetchData({ recId }, 'cust', 'loca/delete').subscribe({
      next: async () => {
        this.alert.success('Location deleted');
        const filtered = this.allLocations.filter(l => l._id !== recId);
        this.allLocations = filtered;
        await this.patchCustomerStoreLocations(filtered);
        this.loadPage();
      },
      error: (err: any) => this.alert.error(err?.error?.message || 'Failed to delete location.')
    });
  }
}