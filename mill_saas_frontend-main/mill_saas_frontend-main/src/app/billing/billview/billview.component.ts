import { Component, OnInit } from '@angular/core';
import { Location } from '@angular/common';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';

type InvoiceStatusVM = 'Pending' | 'Paid' | 'Failed' | 'Draft';
type PaymentMode = 'Cheque' | 'Online Payment' | 'Cash' | 'Bank Transfer';

interface InvoiceItemVM {
  description: string;
  quantity: number;
  unitPrice: number;
}
interface InvoiceTaxVM {
  name: string;
  rate: number;
}
interface InvoiceVM {
  _id: string;
  number: string;
  status: InvoiceStatusVM;
  periodStart: Date;
  periodEnd: Date;
  issueDate: Date;
  dueDate: Date;
  orderId: string;
  billTo: { company: string; contact: string; email: string; address: string };
  payment: {
    status: string;
    mode?: PaymentMode | null;
    reference?: string | null;
    date?: string | Date | null;
  };
  items: InvoiceItemVM[];
  taxes: InvoiceTaxVM[];
  total: number;
  paidAmount?: number;
  dueAmount?: number;
}

@Component({
  selector: 'app-billview',
  standalone: false,
  templateUrl: './billview.component.html',
  styleUrl: './billview.component.scss',
})
export class BillviewComponent implements OnInit {
  loading = true;
  errorMessage: string | null = null;

  invoice!: InvoiceVM;
  editdata: any;
  paymentForm!: FormGroup;
  savingPayment = false;
  paymentModes: PaymentMode[] = [
    'Cheque',
    'Online Payment',
    'Cash',
    'Bank Transfer',
  ];
  invoiceRecId!: string;
  savingConfirm = false;
  constructor(
    private location: Location,
    private fb: FormBuilder,
    private router: Router,
    private api: CommonapiService,
    private alert: AlertService,
    private route: ActivatedRoute,
  ) {}

  ngOnInit(): void {
    const nav =
      (this.router.getCurrentNavigation()?.extras.state as any) ??
      history.state ??
      {};
    const recId = nav?.id || nav?.recId || nav?.data._id;
    console.log('recId ', recId);
    this.invoiceRecId = recId;

    if (!recId) {
      this.errorMessage = 'Missing invoice id.';
      this.loading = false;
      return;
    }
    this.initForm();
    this.fetchInvoice(recId);
  }

  initForm() {
    this.paymentForm = this.fb.group({
      mode: ['Online Payment', Validators.required],
      date: [new Date().toISOString().substring(0, 10), Validators.required],
      amount: [null, [Validators.required, Validators.min(1)]],
      reference: ['', [Validators.required, Validators.maxLength(64)]],
      notes: [''],
    });
  }

  editInvoice(): void {
    this.router.navigate(['/app/billing/create'], {
      state: { mode: 'edit', id: this.editdata._id, data: this.editdata },
    });
  }

  private fetchInvoice(recId: string) {
    this.loading = true;
    this.errorMessage = null;
    const payload = {
      recId: recId,
    };

    this.api.fetchData(payload, 'cust', 'bill/view').subscribe({
      next: (res: any) => {
        const r = res?.data ?? res;
        this.editdata = res?.data;
        const toDate = (v: any, fallback?: Date) =>
          v || v === 0 ? new Date(v) : fallback ?? new Date();
        const billDate = toDate(r.billDate);
        const dueDate = new Date(billDate.getTime() + 30 * 24 * 60 * 60 * 1000);
        const taxes: InvoiceTaxVM[] = [];
        if (r.taxMode === 'CGST_SGST') {
          if (typeof r.cgstRate === 'number')
            taxes.push({ name: 'CGST', rate: r.cgstRate });
          if (typeof r.sgstRate === 'number')
            taxes.push({ name: 'SGST', rate: r.sgstRate });
        } else if (typeof r.taxRate === 'number') {
          taxes.push({ name: 'Tax', rate: r.taxRate });
        }
        const status: InvoiceStatusVM =
          r.status?.toLowerCase() === 'paid'
            ? 'Paid'
            : r.status?.toLowerCase() === 'failed'
            ? 'Failed'
            : r.status?.toLowerCase() === 'draft'
            ? 'Draft'
            : 'Pending';
        const items: InvoiceItemVM[] = (r.items ?? []).map((it: any) => ({
          description: [it.planName, it.description]
            .filter(Boolean)
            .join(' — '),
          quantity: +it.quantity || 0,
          unitPrice: +it.unitPrice || 0,
        }));
        const billToAddr = this.formatAddress(r.customerId?.billingAddress);
        const billTo = {
          company: r.customerId?.companyName ?? '—',
          contact: r.customerId?.contactPerson ?? '—',
          email: r.customerId?.email ?? '—',
          address: billToAddr,
        };

        this.invoice = {
          _id: r._id,
          number: r.invoiceNumber,
          status,
          periodStart: toDate(r.periodFrom),
          periodEnd: toDate(r.periodTo),
          issueDate: billDate,
          dueDate,
          orderId: r._id,
          billTo,
          payment: {
            status: r.amountPaid > 0 ? 'Partially Received' : 'Unpaid',
            mode: null,
            reference: null,
            date: null,
          },
          items,
          taxes,
          total: +r.totalAmount || 0,
          paidAmount: +r.amountPaid || 0,
          dueAmount: +r.amountDue || 0,
        };

        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        this.errorMessage = err?.message || 'Failed to load invoice.';
        this.alert.error(err.message);
      },
    });
  }

  formatAddress(addr: any): string {
    if (!addr) return '';

    const line1 = addr.address1 || '';
    const line2 = addr.address2 ? `${addr.address2}\n` : '';
    const cityStateZip = [addr.city, addr.state, addr.pincode]
      .filter(Boolean)
      .join(', ');
    const country = addr.country || '';

    return `${line1}${
      line2 ? '\n' + line2.trim() : ''
    }\n${cityStateZip}\n${country}`.trim();
  }

  get subTotal(): number {
    if (Array.isArray(this.invoice?.items)) {
      return this.invoice.items.reduce(
        (a, i) => a + i.quantity * i.unitPrice,
        0
      );
    }
    return 0;
  }

  get total(): number {
    const taxAmt = (this.invoice?.taxes || []).reduce(
      (acc, t) => acc + (this.subTotal * t.rate) / 100,
      0
    );
    const apiTotal = this.invoice?.total ?? 0;
    const computed = Math.round((this.subTotal + taxAmt) * 100) / 100;
    return apiTotal || computed;
  }

  get paidAmount(): number {
    return this.invoice?.paidAmount ?? 0;
  }
  get dueAmount(): number {
    if (this.invoice?.dueAmount != null) return this.invoice.dueAmount!;
    return Math.max(0, this.total - this.paidAmount);
  }

  get payPct(): number {
    const t = this.total || 0;
    return t ? Math.round((this.paidAmount / t) * 100) : 0;
  }

  get isOverdue(): boolean {
    if (!this.invoice) return false;
    const paid = this.invoice.status === 'Paid';
    const due = new Date(this.invoice.dueDate as any);
    return !paid && !isNaN(due.getTime()) && due < new Date();
  }

  statusBadgeClass(status: InvoiceStatusVM) {
    switch (status) {
      case 'Paid':
        return 'bg-paid';
      case 'Failed':
        return 'bg-failed';
      case 'Draft':
        return 'bg-secondary';
      default:
        return 'bg-pending';
    }
  }
  trackByIdx = (_: number, __: any) => _;

  goBack() {
    // this.location.back();
    const fromCreate = this.route.snapshot.queryParamMap.get('fromCreate');
    if (fromCreate) {
      this.router.navigate(['/app/billing']);
    } else {
      this.location.back();
    }
  }

  downloadInvoice() {
    console.log('Download invoice clicked');
  }

  savePayment() {
    if (this.paymentForm.invalid || !this.invoice) return;

    const { mode, date, amount, reference, notes } = this.paymentForm.value;
    const due = this.dueAmount;
    if (amount > due) {
      this.paymentForm.controls['amount'].setErrors({ exceedsDue: true });
      return;
    }
    const payload = {
      recId: this.invoiceRecId,
      mode: this.modeToApi(mode),
      amount: +amount,
      paymentDate: this.ymdToEpochMs(date),
      referenceNumber: reference,
      notes: notes || '',
    };
    this.savingPayment = true;
    this.api.fetchData(payload, 'cust', 'payment/log').subscribe({
      next: (_res: any) => {
        this.fetchInvoice(this.invoiceRecId);
        this.initForm();
        this.savingPayment = false;
      },
      error: (err) => {
        this.savingPayment = false;
        this.alert.error(err?.message || 'Failed to log payment');
      },
    });
  }

  private modeToApi(
    ui: string
  ): 'cheque' | 'online_payment' | 'cash' | 'bank_transfer' {
    switch ((ui || '').toLowerCase()) {
      case 'cheque':
        return 'cheque';
      case 'online payment':
        return 'online_payment';
      case 'cash':
        return 'cash';
      default:
        return 'bank_transfer';
    }
  }

  private ymdToEpochMs(ymd: string): number {
    const d = new Date(ymd + 'T00:00:00Z');
    return d.getTime();
  }

  confirmInvoice() {
    if (!this.invoiceRecId || this.savingConfirm) return;
    this.savingConfirm = true;

    const payload = { recId: this.invoiceRecId };

    this.api.fetchData(payload, 'cust', 'bill/confirm').subscribe({
      next: (res: any) => {
        this.fetchInvoice(this.invoiceRecId);
        this.savingConfirm = false;
        this.alert?.success?.(res?.message || 'Invoice confirmed');
      },
      error: (err) => {
        this.savingConfirm = false;
        this.alert?.error?.(err?.message || 'Failed to confirm invoice');
      },
    });
  }
}
