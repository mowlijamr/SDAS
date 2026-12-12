import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CustomerStore } from '../customer-view.store';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';
import { Modal } from 'bootstrap';

type ApiUser = {
  _id: string;
  customerId: string;
  name: string;
  email: string;
  phone: string;
  status: 'active' | 'inactive' | 'suspended';
};

type ViewUser = {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  status: 'Active' | 'Suspended' | 'Inactive';
};

@Component({
  selector: 'app-customer-users',
  standalone: false,
  templateUrl: './customer-users.component.html',
  styleUrl: './customer-users.component.scss',
})
export class CustomerUsersComponent implements OnInit {
  constructor(
    public store: CustomerStore,
    private api: CommonapiService,
    private alert: AlertService
  ) {}

  @ViewChild('addUserModalRef') addUserModalRef!: ElementRef<HTMLDivElement>;
  @ViewChild('editUserModalRef') editUserModalRef!: ElementRef<HTMLDivElement>;

  loading = false;
  savingAdd = false;
  savingEdit = false;
  errorMessage: string | null = null;

  searchText = '';
  pageSize = 10;
  currentPage = 1;
  totalRecords = 0;
  totalPages = 0;
  paginationItems: any[] = [];

  newUser: { name?: string; email?: string; phone?: string } = {};
  editUser: { _id?: string; name?: string; email?: string; phone?: string } = {};

  private allUsers: ViewUser[] = [];
  pagedUsers: ViewUser[] = [];

  ngOnInit(): void {
    this.loadPage();
  }

  private async getCustomerId(): Promise<string | null> {
    const c: any = await firstValueFrom(this.store.customer$);
    return c?._id || c?.id || null;
  }

  private apiToView(u: ApiUser): ViewUser {
    return {
      _id: u._id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      status: u.status === 'active' ? 'Active' : u.status === 'suspended' ? 'Suspended' : 'Inactive',
    };
  }

  statusClass(status: string) {
    return status === 'Active' ? 'bg-success' : status === 'Suspended' ? 'bg-warning' : 'bg-secondary';
  }

  onSearch() { this.currentPage = 1; this.refreshClientPaging(); }
  onPageSizeChange(size: number) { this.pageSize = size; this.currentPage = 1; this.refreshClientPaging(); }
  onPageChange(page: number) { this.currentPage = page; this.refreshClientPaging(); }
  trackByPage(index: number, item: any) { return item.page; }

  async loadPage() {
    this.loading = true;
    this.errorMessage = null;

    try {
      const customerId = await this.getCustomerId();
      if (!customerId) { this.errorMessage = 'No customer selected'; this.loading = false; return; }

      this.api.fetchData({ customerId }, 'cust', 'user/list').subscribe({
        next: async (res: any) => {
          const rows: ApiUser[] = (res?.data || res || []) as ApiUser[];
          const viewRows = rows.map(r => this.apiToView(r));
          if ((this.store as any).set) {
            const cur: any = await firstValueFrom(this.store.customer$);
            (this.store as any).set({ ...cur, users: viewRows });
          } else if ((this.store as any).patch) {
            (this.store as any).patch({ users: viewRows });
          } else {
            (this.store as any).snapshot = { ...(this.store as any).snapshot, users: viewRows };
          }
          this.allUsers = viewRows;
          this.totalRecords = viewRows.length;
          this.totalPages = Math.ceil(this.totalRecords / this.pageSize) || 1;
          this.paginationItems = Array.from({ length: this.totalPages }, (_, i) => ({
            page: i + 1,
            isActive: i + 1 === this.currentPage,
          }));
        },
        error: () => {
          this.errorMessage = 'Failed to load users';
          this.alert.error('Failed to load users.');
        },
        complete: () => { this.loading = false; }
      });
    } catch {
      this.errorMessage = 'Failed to load users';
      this.loading = false;
    }
  }

  private refreshClientPaging() {
    const q = (this.searchText || '').trim().toLowerCase();
    const filtered = q
      ? this.allUsers.filter(u =>
          (u.name || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q)
        )
      : this.allUsers;
    this.totalRecords = filtered.length;
    this.totalPages = Math.max(1, Math.ceil(this.totalRecords / this.pageSize));
    this.currentPage = Math.min(this.currentPage, this.totalPages);
    const start = (this.currentPage - 1) * this.pageSize;
    this.pagedUsers = filtered.slice(start, start + this.pageSize);
    this.paginationItems = Array.from({ length: this.totalPages }, (_, i) => ({
      page: i + 1,
      isActive: i + 1 === this.currentPage,
    }));
  }

  // ADD
  onAddInit() { this.newUser = {}; }

  onAddUserSubmit(form: any) {
    if (!form?.valid) {
      // mark controls so errors show immediately
      Object.values(form.controls || {}).forEach((c: any) => c?.markAsTouched?.());
      return;
    }

    this.savingAdd = true;
    this.getCustomerId().then(customerId => {
      if (!customerId) { this.alert.error('No customer context'); this.savingAdd = false; return; }

      const payload = {
        customerId,
        name: (this.newUser.name || '').trim(),
        email: (this.newUser.email || '').trim(),
        phone: (this.newUser.phone || '').trim(),
        password: 'Welcome@123',
      };

      this.api.fetchData(payload, 'cust', 'user/add').subscribe({
        next: () => {
          this.alert.success('User created');
          this.loadPage();
          this.closeAddModal();
          form.resetForm();
        },
        error: (err: any) => this.alert.error(err?.error?.message || 'Failed to create user.'),
        complete: () => (this.savingAdd = false),
      });
    });
  }

  // private closeAddModal() {
  //   const el = this.addUserModalRef?.nativeElement;
  //   if (!el) return;
  //   const inst = Modal.getInstance(el) || new Modal(el);
  //   inst.hide();
  // }

  // EDIT
  onEditInit(u: any) {
    this.editUser = {
      _id: (u?._id || u?.id || u?.recId || '').toString(),
      name: u?.name || '',
      email: u?.email || '',
      phone: u?.phone || '',
    };
  }

  onEditUserSubmit(form: any) {
    if (!form?.valid) {
      Object.values(form.controls || {}).forEach((c: any) => c?.markAsTouched?.());
      return;
    }
    if (!this.editUser?._id) { this.alert.error('Missing user id'); return; }

    this.savingEdit = true;
    const payload: any = {
      recId: this.editUser._id,
      name: (this.editUser.name || '').trim(),
      email: (this.editUser.email || '').trim(),
      phone: (this.editUser.phone || '').trim(),
    };

    this.api.fetchData(payload, 'cust', 'user/update').subscribe({
      next: () => {
        this.alert.success('User updated');
        this.loadPage();
        this.closeEditModal();
        form.resetForm();
      },
      error: (err: any) => this.alert.error(err?.error?.message || 'Failed to update user.'),
      complete: () => (this.savingEdit = false),
    });
  }

  onToggleStatus(u: any) {
    const recId = (u?._id || u?.id || u?.recId || '').toString();
    if (!recId) { this.alert.error('Missing user id'); return; }

    const isActive = (u?.status || '').toLowerCase() === 'active';
    const action = isActive ? 'suspend' : 'activate';

    this.api.fetchData({ recId, action }, 'cust', 'user/suspend').subscribe({
      next: () => {
        this.alert.success(`User ${action}ed`);
        this.loadPage();
      },
      error: (err: any) => this.alert.error(err?.error?.message || `Failed to ${action} user.`),
    });
  }

  onDelete(u: any) {
    const recId = (u?._id || u?.id || u?.recId || '').toString();
    if (!recId) { this.alert.error('Missing user id'); return; }
    this.api.fetchData({ recId }, 'cust', 'user/delete').subscribe({
      next: () => {
        this.alert.success('User deleted');
        this.loadPage();
      },
      error: (err: any) => this.alert.error(err?.error?.message || 'Failed to delete user.'),
    });
  }

onPhoneDigits(mode: 'add' | 'edit', raw: string) {
  const cleaned = (raw || '').replace(/\D/g, '').slice(0, 15);
  if (mode === 'add') this.newUser.phone = cleaned;
  else this.editUser.phone = cleaned;
}

  
  private closeAddModal() {
  this.closeModalByRef(this.addUserModalRef);
}
private closeEditModal() {
  this.closeModalByRef(this.editUserModalRef);
}

private closeModalByRef(ref: ElementRef<HTMLDivElement> | undefined) {
  const el = ref?.nativeElement;
  if (!el) return;
  const inst = Modal.getInstance(el) || new Modal(el);
  el.addEventListener('hidden.bs.modal', () => this.forceModalCleanup(), { once: true });
  inst.hide();
}

private forceModalCleanup() {
  document.body.classList.remove('modal-open');
  Array.from(document.querySelectorAll('.modal-backdrop')).forEach(b => b.parentElement?.removeChild(b));
}

}
