import { Component, OnInit } from '@angular/core';
import {
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  Validators,
  AbstractControl,
  ValidationErrors,
} from '@angular/forms';
import { Router } from '@angular/router';
import { Location } from '@angular/common';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';

type TaxType = 'IGST' | 'CGST_SGST';
type Mode = 'create' | 'edit';

interface LineItem {
  planName: string;
  description: string;
  quantity: number;
  unitPrice: number;
}
interface CustomerOption {
  id: string;
  name: string;
}

@Component({
  selector: 'app-billcreate',
  standalone: false,
  templateUrl: './billcreate.component.html',
  styleUrl: './billcreate.component.scss',
})
export class BillcreateComponent implements OnInit {
  form!: FormGroup;
  isEdit = false;
  status: 'Draft' | 'Finalized' | 'Paid' = 'Draft';

  loading = false;
  saving = false;
  errorMsg: string | null = null;

  mode: Mode = 'create';
  id: string | null = null;

  customers: CustomerOption[] = [];
  customerQueryCtrl = new FormControl<string>('', { nonNullable: true });
  customerLocked = false;
  lockedCustomerName = '';
  filteredCustomers: CustomerOption[] = [];
  showCustomerDropdown = false;
  highlightedIndex = -1;

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private api: CommonapiService,
    private alert: AlertService,
     private location: Location,
  ) {}

  ngOnInit(): void {
    const nav = (this.router.getCurrentNavigation()?.extras.state ??
      history.state) as {
      mode?: Mode;
      id?: string;
      data?: any; // optional preload for edit
      customerId?: string; // when launched from Customer View
      customerName?: string;
    };

    this.isEdit = nav?.mode === 'edit';
    this.mode = this.isEdit ? 'edit' : 'create';
    this.id = this.isEdit ? nav?.id ?? null : null;

    const preload = nav?.data ?? null;
    if (preload?.status) this.status = preload.status;

    // Build form
    this.form = this.fb.group(
      {
        customerId: [preload?.customerId || null, Validators.required],
        billDate: [preload?.billDate || '', Validators.required],
        periodFrom: [preload?.periodFrom || '', Validators.required],
        periodTo: [preload?.periodTo || '', Validators.required],
        taxType: [
          preload?.taxType || ('CGST_SGST' as TaxType),
          Validators.required,
        ],
        items: this.fb.array([]),
      },
      { validators: this.periodRangeValidator() }
    );

    // Prefill line items
    if (preload?.items?.length) {
      preload.items.forEach((i: Partial<LineItem>) => this.addItem(i));
    } else {
      this.addItem();
    }

    // Customer lock (from Customer View) OR always lock in edit mode
    if (nav?.customerId || this.isEdit) {
      this.customerLocked = true;
      this.lockedCustomerName =
        nav?.customerName ?? preload?.customerName ?? 'Selected Customer';
      if (nav?.customerId)
        this.form.get('customerId')!.setValue(nav.customerId);
    } else {
      // Load customers for autocomplete
      this.fetchCustomers();
      this.customerQueryCtrl.valueChanges.subscribe((name) => {
        this.filterCustomers(name);
        const match = this.customers.find(
          (c) => c.name.toLowerCase() === (name || '').toLowerCase()
        );
        this.form.get('customerId')!.setValue(match ? match.id : null);
      });
    }

    // In edit mode, if you want to fetch the invoice fresh
    if (this.isEdit && this.id) {
      this.fetchInvoiceById(this.id);
    }

    // Lock the whole form if not Draft (server can return status)
    if (this.isEdit && this.status !== 'Draft') {
      this.form.disable({ emitEvent: false });
    }
  }

  /** Fetch invoice by id (edit mode) and patch the form */
  private fetchInvoiceById(id: string) {
    this.loading = true;
    this.api.fetchData({ recId: id }, 'cust', 'bill/view').subscribe({
      next: (res: any) => {
        const inv = res?.data;
        // Patch: map API->form (expects yyyy-MM-dd for date inputs)
        const toDateInput = (epoch: number | string) => {
          if (!epoch) return '';
          const d = new Date(+epoch);
          if (isNaN(d.getTime())) return '';
          return d.toISOString().substring(0, 10);
        };

        // compute lock label
        const label =
          inv?.customerId?.companyName ||
          inv?.customerId?.name ||
          this.lockedCustomerName ||
          'Selected Customer';

        this.customerLocked = true;
        this.lockedCustomerName = label;

        // clear and set items
        this.items.clear();
        const items = Array.isArray(inv?.items) ? inv.items : [];
        if (items.length) {
          items.forEach((it: any) =>
            this.addItem({
              planName: it.planName,
              description: it.description,
              quantity: it.quantity,
              unitPrice: it.unitPrice,
            })
          );
        } else {
          this.addItem();
        }

        this.form.patchValue(
          {
            customerId: inv?.customerId?._id ?? inv?.customerId ?? null,
            billDate: toDateInput(inv?.billDate),
            periodFrom: toDateInput(inv?.periodFrom),
            periodTo: toDateInput(inv?.periodTo),
            taxType: inv?.taxMode === 'IGST' ? 'IGST' : 'CGST_SGST',
          },
          { emitEvent: false }
        );

        // Update status to decide if form should be disabled
        const s = (inv?.status || '').toString().toLowerCase();
        if (s && s !== 'draft') {
          this.status = 'Finalized';
          this.form.disable({ emitEvent: false });
        } else {
          this.status = 'Draft';
        }

        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.alert.error('Failed to load invoice.');
      },
    });
  }

  private fetchCustomers() {
    this.api.fetchData({}, 'cust', 'list').subscribe({
      next: (res: any) => {
        const arr = Array.isArray(res?.data) ? res.data : [];
        this.customers = arr.map((x: any) => ({
          id: x._id,
          name: x.companyName,
        }));
        this.filterCustomers(this.customerQueryCtrl.value);
      },
      error: () => this.alert.error('Failed to load customers'),
    });
  }

  periodRangeValidator() {
    return (group: AbstractControl): ValidationErrors | null => {
      const from = group.get('periodFrom')?.value;
      const to = group.get('periodTo')?.value;
      if (from && to && new Date(from) > new Date(to)) {
        return { invalidPeriod: true };
      }
      return null;
    };
  }

  // ---- items
  get items(): FormArray {
    return this.form.get('items') as FormArray;
  }
  private itemGroup(seed?: Partial<LineItem>) {
    return this.fb.group({
      planName: [
        seed?.planName || '',
        [Validators.required, Validators.maxLength(60)],
      ],
      description: [
        seed?.description || '',
        [Validators.required, Validators.maxLength(200)],
      ],
      quantity: [seed?.quantity ?? 1, [Validators.required, Validators.min(1)]],
      unitPrice: [
        seed?.unitPrice ?? 0,
        [Validators.required, Validators.min(0)],
      ],
    });
  }
  addItem(seed?: Partial<LineItem>) {
    this.items.push(this.itemGroup(seed));
  }
  removeItem(i: number) {
    this.items.removeAt(i);
  }

  // ---- calcs
  get subtotal(): number {
    return this.items.controls.reduce((sum, ctrl) => {
      const q = Number(ctrl.get('quantity')!.value) || 0;
      const p = Number(ctrl.get('unitPrice')!.value) || 0;
      return sum + q * p;
    }, 0);
  }
  get taxRatePercent(): number {
    const t = this.form.get('taxType')!.value as TaxType;
    return t === 'IGST' ? 18 : 18;
  }
  get taxAmount(): number {
    return +(this.subtotal * (this.taxRatePercent / 100)).toFixed(2);
  }
  get total(): number {
    return +(this.subtotal + this.taxAmount).toFixed(2);
  }

  // ---- submit
  submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMsg = 'Please complete required fields.';
      return;
    }
    if (this.isEdit && this.status !== 'Draft') {
      this.errorMsg = 'Only Draft invoices can be edited.';
      return;
    }
    this.saving = true;
    this.errorMsg = null;
    const v = this.form.getRawValue();
    const toEpoch = (d: string) => new Date(d + 'T00:00:00').getTime();
    const payload: any = {
      customerId: v.customerId,
      billDate: toEpoch(v.billDate),
      periodFrom: toEpoch(v.periodFrom),
      periodTo: toEpoch(v.periodTo),
      items: (v.items || []).map((it: any) => ({
        planName: it.planName,
        description: it.description,
        quantity: +it.quantity,
        unitPrice: +it.unitPrice,
      })),
      taxMode: v.taxType as TaxType,
      subTotal: this.subtotal,
      taxAmount: this.taxAmount,
      totalAmount: this.total,
    };
    if (v.taxType === 'CGST_SGST') {
      payload.cgstRate = 9;
      payload.sgstRate = 9;
    } else {
      payload.igstRate = 18;
    }

    // CREATE vs UPDATE
    const endpoint = this.isEdit ? 'bill/edit' : 'bill/create';
    if (this.isEdit && this.id) payload.recId = this.id;

    this.api.fetchData(payload, 'cust', endpoint).subscribe({
      next: (res: any) => {
        this.saving = false;
        this.alert.success(
          res?.message || (this.isEdit ? 'Invoice updated' : 'Invoice created')
        );
        this.router.navigate(['/app/billing/view'],{state: { data: res.data },queryParams: { fromCreate: true }});
      },
      error: (err) => {
        this.saving = false;
        this.errorMsg =
          err?.error?.message ||
          (this.isEdit
            ? 'Failed to update invoice'
            : 'Failed to create invoice');
        this.alert.error(err.message);
      },
    });
  }

  cancel() {
    // this.router.navigate(['/app/billing']);
    this.location.back();
  }

  trackItem = (_: number, g: any) => g;

  get f() {
    return this.form.controls as any;
  }
  private filterCustomers(query: string) {
    const q = (query || '').toLowerCase().trim();
    const base = this.customers || [];
    this.filteredCustomers = q
      ? base.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 10)
      : base.slice(0, 10);
    // keep highlight in range
    if (this.highlightedIndex >= this.filteredCustomers.length)
      this.highlightedIndex = -1;
  }

  openDropdown() {
    this.showCustomerDropdown = true;
    this.filterCustomers(this.customerQueryCtrl.value);
  }

  closeDropdownSoon() {
    // let click (mousedown) fire before blur collapses the dropdown
    setTimeout(() => (this.showCustomerDropdown = false), 120);
  }

  selectCustomer(c: CustomerOption) {
    this.customerQueryCtrl.setValue(c.name, { emitEvent: false });
    this.form.get('customerId')!.setValue(c.id);
    this.form.get('customerId')!.markAsTouched();
    this.showCustomerDropdown = false;
    this.highlightedIndex = -1;
  }

  onCustomerKeydown(ev: KeyboardEvent) {
    if (!this.showCustomerDropdown) this.openDropdown();

    const max = this.filteredCustomers.length - 1;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      this.highlightedIndex =
        this.highlightedIndex < max ? this.highlightedIndex + 1 : 0;
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      this.highlightedIndex =
        this.highlightedIndex > 0 ? this.highlightedIndex - 1 : max;
    } else if (ev.key === 'Enter') {
      if (
        this.highlightedIndex >= 0 &&
        this.filteredCustomers[this.highlightedIndex]
      ) {
        ev.preventDefault();
        this.selectCustomer(this.filteredCustomers[this.highlightedIndex]);
      }
    } else if (ev.key === 'Escape') {
      this.showCustomerDropdown = false;
    } else {
      // other typing keys: re-filter on next tick
      setTimeout(() => this.filterCustomers(this.customerQueryCtrl.value));
    }
  }
}
