  import { Component, OnInit } from '@angular/core';
  import { Router } from '@angular/router';
  import { CustomerStore } from '../customer-view.store';

  type InvoiceStatusApi =
    | 'draft'
    | 'pending'
    | 'partially_paid'
    | 'paid'
    | 'overdue'
    | 'failed';

  @Component({
    selector: 'app-customer-billing',
    standalone: false,
    templateUrl: './customer-billing.component.html',
    styleUrl: './customer-billing.component.scss',
  })
  export class CustomerBillingComponent implements OnInit {
    constructor(public store: CustomerStore, private router: Router) {}

    // --- Table state (same pattern as Devices) ---
    loading = false;
    errorMessage: string | null = null;

    searchText = '';
    pageSize = 10;
    currentPage = 1;
    totalRecords = 0;
    totalPages = 0;
    paginationItems: any[] = [];

    ngOnInit(): void {
      this.loadPage();
    }

    createBill(id: any, company: any) {
      console.log(id , company)
      this.router.navigate(['/app/billing/create'], {
        state: {
          mode: 'create',
          customerId: id,
          customerName: company
        },
      });
    }

    // --- Search / Paging handlers (UI parity with Devices) ---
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
        const list = this.store.snapshot?.billing ?? [];
        this.totalRecords = list?.length;
        this.totalPages = Math.ceil(this.totalRecords / this.pageSize) || 1;
        this.paginationItems = Array.from(
          { length: this.totalPages },
          (_, i) => ({
            page: i + 1,
            isActive: i + 1 === this.currentPage,
          })
        );
      } catch {
        this.errorMessage = 'Failed to load billing history';
      } finally {
        this.loading = false;
      }
    }

    // --- UI helpers ---
    prettyStatus(s: InvoiceStatusApi): string {
      switch (s) {
        case 'partially_paid':
          return 'Partially Paid';
        case 'paid':
          return 'Paid';
        case 'pending':
          return 'Pending';
        case 'draft':
          return 'Draft';
        case 'overdue':
          return 'Overdue';
        case 'failed':
          return 'Failed';
        default:
          return s;
      }
    }

    statusBadge(s: InvoiceStatusApi) {
      // Return bootstrap-ish classes tuned to your palette
      switch (s) {
        case 'paid':
          return 'bg-success';
        case 'partially_paid':
          return 'bg-warning text-dark';
        case 'pending':
          return 'bg-secondary';
        case 'overdue':
          return 'bg-danger';
        case 'failed':
          return 'bg-danger';
        case 'draft':
          return 'bg-light text-dark';
        default:
          return 'bg-secondary';
      }
    }

    // --- Actions ---
    view(inv: any) {
      // Navigate to your invoice view page with id
      this.router.navigate(['/app/billing/view'], {
        state: { id: inv._id },
      });
    }

    download(inv: any) {
      // hook your download API here
      console.log('Download invoice', inv._id);
    }
  }
