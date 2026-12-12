import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';

export interface AdminUser {
  _id: string;
  fullName: string;
  email: string;
  phone: string;
  role: 'admin' | 'manager' | 'executive';
  status: string;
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
  users: AdminUser[] = [];
  totalRecords = 0;
  totalPages = 1;
  paginationItems: Array<{ page: number | '...'; isActive?: boolean }> = [];
  userToDelete: AdminUser | null = null;
  deleting = false;

  constructor(
    private router: Router,
    private service: CommonapiService,
    private alert: AlertService
  ) {}

  ngOnInit() {
    this.fetchPage();
  }

  openDelete(user: AdminUser) {
    this.userToDelete = user;
  }

  private buildQuery(): string {
    const p = new URLSearchParams();
    p.set('page', String(this.currentPage));
    p.set('limit', String(this.pageSize));
    if (this.searchText.trim()) p.set('q', this.searchText.trim());
    return p.toString();
  }

  private fetchPage(): void {
    this.loading = true;
    const qs = this.buildQuery();
    this.service.fetchData({}, 'admin', `list?${qs}`).subscribe({
      next: (res: any) => {
        this.users = res?.data ?? [];
        this.totalRecords = res?.count ?? 0;
        this.totalPages = Math.max(
          1,
          Math.ceil(this.totalRecords / this.pageSize)
        );
        if (res.page && res.page !== this.currentPage)
          this.currentPage = res.page;
        if (res.pageSize && res.pageSize !== this.pageSize)
          this.pageSize = res.pageSize;
        this.buildPagination();
        if (res?.message) this.alert.success(res.message);
        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        this.alert.error(err?.message ?? 'Failed to load users');
      },
    });
  }

  private buildPagination() {
    const p = this.currentPage;
    const N = this.totalPages;
    const items: Array<{ page: number | '...'; isActive?: boolean }> = [];

    if (N <= 5) {
      for (let i = 1; i <= N; i++) items.push({ page: i, isActive: i === p });
    } else {
      items.push({ page: 1, isActive: p === 1 });
      if (p > 3) items.push({ page: '...' });
      for (let i = Math.max(2, p - 1); i <= Math.min(N - 1, p + 1); i++) {
        items.push({ page: i, isActive: i === p });
      }
      if (p < N - 2) items.push({ page: '...' });
      items.push({ page: N, isActive: p === N });
    }

    this.paginationItems = items;
  }

  // ---- UI handlers (each calls API) ----
  onSearch() {
    this.currentPage = 1;
    this.fetchPage();
  }

  onPageSizeChange(size: number) {
    this.pageSize = +size || 10;
    this.currentPage = 1;
    this.fetchPage();
  }

  onPageChange(page: number) {
    if (page === ('...' as any)) return;
    if (page < 1 || page > this.totalPages) return;
    if (page === this.currentPage) return;
    this.currentPage = page;
    this.fetchPage();
  }

  prevPage() {
    if (this.currentPage > 1) {
      this.currentPage--;
      this.fetchPage();
    }
  }

  nextPage() {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
      this.fetchPage();
    }
  }

  trackByRow = (_: number, r: AdminUser) => r._id || r.email;
  trackByPage = (_: number, it: { page: any }) => it.page;

  confirmDelete() {
    if (!this.userToDelete?._id || this.deleting) return;
    this.deleting = true;
    const endpoint = 'remove';
    const ns = 'admin';
    const body = { identity: this.userToDelete._id };
    console.log('body ', body);
    this.service.fetchData(body, ns, endpoint).subscribe({
      next: (res: any) => {
        this.deleting = false;
        const el = document.getElementById('deleteUserModal');
        const bs = (window as any).bootstrap;
        if (el && bs?.Modal) {
          const instance = bs.Modal.getInstance(el) || new bs.Modal(el);
          instance.hide();
        }
        this.alert.success(res?.message ?? 'User deleted');
        this.fetchPage?.();
        this.userToDelete = null;
      },
      error: (err) => {
        this.deleting = false;
        this.alert.error(err?.message ?? 'Failed to delete user');
      },
    });
  }

  addUser(): void {
    this.router.navigate(['/app/users/create'], { state: { mode: 'create' } });
  }

  editUser(row: AdminUser): void {
    this.router.navigate(['/app/users/create'], {
      state: { mode: 'edit', id: row._id, preload: row },
    });
  }
}
