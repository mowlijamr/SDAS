import { Component, OnDestroy, OnInit } from '@angular/core';
import {
  FormBuilder,
  FormControl,
  FormGroup,
  Validators,
} from '@angular/forms';
import { Subject, debounceTime, takeUntil } from 'rxjs';
import { CommonService } from '../../../sevices/commonapi/commonservice.service';

declare const window: any;

type LotStatus = 'Active' | 'Inactive';

interface LotRow {
  _id: string;
  customerId: string;
  lotNumber: string;
  status: LotStatus;
  activatedAt?: string | Date | null;
  inactivatedAt?: string | Date | null;
  yield?: number | null;
}

@Component({
  selector: 'app-lotnumber',
  standalone: false,
  templateUrl: './lotnumber.component.html',
  styleUrl: './lotnumber.component.scss',
})
export class LotnumberComponent implements OnInit, OnDestroy {
  searchCtrl = new FormControl<string>('', { nonNullable: true });
  statusFilterCtrl = new FormControl<string>('', { nonNullable: true });
  yieldCtrl = new FormControl<number | null>(null, [Validators.min(0)]);
  loading = true;
  saving = false;

  errorMsg: string | null = null;
  successMsg: string | null = null;

  // modal specific error (keep page alert clean)
  modalError: string | null = null;

  rows: LotRow[] = [];
  view: LotRow[] = [];

  editingId: string | null = null;
  formTouched = false;

  form!: FormGroup;

  private destroy$ = new Subject<void>();
  private lotModal: any = null;
  private yieldModal: any = null;
  private readonly MODULE = 'lot';
  private readonly API = {
    list: 'list',
    create: 'create',
    update: 'update',
    status: 'status',
    delete: 'delete',
    updateYield: 'addyield',
  };
selectedLot: LotRow | null = null;

  constructor(private fb: FormBuilder, private service: CommonService) {
    this.form = this.fb.group({
      lotNumber: ['', [Validators.required]],
      status: ['Active' as LotStatus, [Validators.required]],
    });
  }

  get f() {
    return this.form.controls as any;
  }

  ngOnInit(): void {
    const el = document.getElementById('lotModal');
    if (el)
      this.lotModal = new window.bootstrap.Modal(el, { backdrop: 'static' });
    const yEl = document.getElementById('yieldModal');
    if (yEl)
      this.yieldModal = new window.bootstrap.Modal(yEl, { backdrop: 'static' });
    this.reload();

    this.searchCtrl.valueChanges
      .pipe(debounceTime(200), takeUntil(this.destroy$))
      .subscribe(() => this.applyFilter());

    this.statusFilterCtrl.valueChanges
      .pipe(debounceTime(50), takeUntil(this.destroy$))
      .subscribe(() => this.applyFilter());
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  trackById = (_: number, r: LotRow) => r._id;

  private getCustomerId(): string {
    return (
      localStorage.getItem('customerId') ||
      localStorage.getItem('tenantid') ||
      ''
    );
  }

  reload(): void {
    this.loading = true;
    this.errorMsg = null;

    const customerId = this.getCustomerId();
    if (!customerId) {
      this.loading = false;
      this.errorMsg = 'Missing customerId';
      this.rows = [];
      this.view = [];
      return;
    }

    this.service
      .fetchData({ customerId }, this.MODULE, this.API.list)
      .subscribe({
        next: (resp: any) => {
          const data = resp?.data;
          this.rows = Array.isArray(data?.rows)
            ? data.rows
            : Array.isArray(data)
            ? data
            : [];
          this.applyFilter();
          this.loading = false;
        },
        error: (err) => {
          this.errorMsg = this.pickErrMsg(err) || 'Failed to load lot numbers';
          this.rows = [];
          this.view = [];
          this.loading = false;
        },
      });
  }

  private applyFilter(): void {
    const q = (this.searchCtrl.value || '').trim().toUpperCase();
    const st = (this.statusFilterCtrl.value || '').trim();
    let list = [...this.rows];
    if (st === 'Active' || st === 'Inactive')
      list = list.filter((r) => r.status === st);
    if (q)
      list = list.filter((r) => (r.lotNumber || '').toUpperCase().includes(q));
    this.view = list;
  }

  // ---------- modal open/close ----------
  openCreate(): void {
    this.editingId = null;
    this.modalError = null;
    this.formTouched = false;
    this.form.reset({ lotNumber: '', status: 'Active' });
    this.showModal();
  }

  openEdit(r: LotRow): void {
    this.editingId = r._id;
    this.modalError = null;
    this.formTouched = false;
    this.form.patchValue({
      lotNumber: r.lotNumber || '',
      status: r.status || 'Active',
    });
    this.forceUppercase();
    this.showModal();
  }

  private showModal(): void {
    if (!this.lotModal) {
      const el = document.getElementById('lotModal');
      if (el)
        this.lotModal = new window.bootstrap.Modal(el, { backdrop: 'static' });
    }
    this.lotModal?.show();
  }

  private hideModal(): void {
    this.lotModal?.hide();
  }

  onModalClosed(): void {
    this.modalError = null;
    this.formTouched = false;
    this.saving = false;
  }

  forceUppercase(): void {
    const v = String(this.f.lotNumber.value || '');
    const u = v.toUpperCase();
    if (v !== u) this.f.lotNumber.setValue(u, { emitEvent: false });
  }

  // ---------- save (from modal) ----------
  saveFromModal(): void {
    this.formTouched = true;
    this.modalError = null;
    this.successMsg = null;
    this.errorMsg = null;
    const customerId = this.getCustomerId();
    if (!customerId) {
      this.modalError = 'Missing customerId';
      return;
    }
    if (this.form.invalid) return;
    this.saving = true;
    const payload: any = {
      customerId,
      lotNumber: String(this.f.lotNumber.value || '')
        .trim()
        .toUpperCase(),
      status: this.f.status.value,
    };
    const isEdit = !!this.editingId;
    const req$ = isEdit
      ? this.service.fetchData(
          { id: this.editingId, ...payload },
          this.MODULE,
          this.API.update
        )
      : this.service.fetchData(payload, this.MODULE, this.API.create);
    req$.subscribe({
      next: (resp: any) => {
        this.saving = false;
        if (resp?.status === false) {
          this.modalError = resp?.message || 'Failed';
          if (this.isDuplicateError(this.modalError || '', resp)) {
            this.modalError = 'Lot number already exists for this customer';
          }
          return;
        }

        this.successMsg = isEdit ? 'Lot updated' : 'Lot created';
        this.hideModal();
        this.reload();
      },
      error: (err) => {
        this.saving = false;
        const msg = this.pickErrMsg(err);
        this.modalError = this.isDuplicateError(msg, err)
          ? 'Lot number already exists for this customer'
          : msg || 'Failed to save lot number';
      },
    });
  }

  toggleStatus(r: LotRow): void {
    this.successMsg = null;
    this.errorMsg = null;

    const nextStatus: LotStatus = r.status === 'Active' ? 'Inactive' : 'Active';

    this.service
      .fetchData(
        { id: r._id, status: nextStatus },
        this.MODULE,
        this.API.status
      )
      .subscribe({
        next: (resp: any) => {
          if (resp?.status === false) {
            this.errorMsg = resp?.message || 'Failed to update status';
            return;
          }
          this.successMsg = `Marked as ${nextStatus}`;
          this.reload();
        },
        error: (err) =>
          (this.errorMsg = this.pickErrMsg(err) || 'Failed to update status'),
      });
  }

  remove(r: LotRow): void {
    this.successMsg = null;
    this.errorMsg = null;

    if (!confirm(`Delete lot "${r.lotNumber}"?`)) return;

    this.service
      .fetchData({ id: r._id }, this.MODULE, this.API.delete)
      .subscribe({
        next: (resp: any) => {
          if (resp?.status === false) {
            this.errorMsg = resp?.message || 'Failed to delete';
            return;
          }
          this.successMsg = 'Lot deleted';
          this.reload();
        },
        error: (err) =>
          (this.errorMsg = this.pickErrMsg(err) || 'Failed to delete'),
      });
  }

  fmtDate(v: any): string {
    if (!v) return '';
    const t = typeof v === 'string' ? Date.parse(v) : new Date(v).getTime();
    if (!Number.isFinite(t)) return '';
    return new Date(t).toLocaleString();
  }

  private pickErrMsg(err: any): string {
    return (
      err?.error?.message ||
      err?.error?.msg ||
      err?.message ||
      err?.statusText ||
      ''
    );
  }

  private isDuplicateError(msg: string, err: any): boolean {
    const m = (msg || '').toLowerCase();
    if (m.includes('already exists') || m.includes('duplicate')) return true;
    if (err?.error?.code === 11000 || err?.code === 11000) return true;
    return false;
  }

  openYieldUpdate(r: LotRow): void {
    this.editingId = r._id;
    this.selectedLot = r;
    this.modalError = null;
    this.yieldCtrl.reset();
    const val = (r.yield !== undefined && r.yield !== null) ? r.yield : null;
    this.yieldCtrl.setValue(val);

    if (!this.yieldModal) {
      const el = document.getElementById('yieldModal');
      if (el)
        this.yieldModal = new window.bootstrap.Modal(el, {
          backdrop: 'static',
        });
    }
    this.yieldModal?.show();
  }

  onYieldModalClosed(): void {
    this.modalError = null;
    this.yieldCtrl.reset();
    this.saving = false;
    this.editingId = null;
    this.selectedLot = null;
  }

  submitYield(): void {
    this.modalError = null;
    this.successMsg = null;
    this.errorMsg = null;
    if (!this.editingId) return;
    const val = this.yieldCtrl.value;
    if (val === null || val === undefined || val.toString().trim() === '') {
      this.modalError = 'Please enter a valid yield value';
      return;
    }
    if (this.yieldCtrl.invalid) {
      this.modalError = 'Yield cannot be negative';
      return;
    }
    this.saving = true;
    const payload = {
      id: this.editingId,
      yield: this.yieldCtrl.value,
    };
    this.service
      .fetchData(payload, this.MODULE, this.API.updateYield)
      .subscribe({
        next: (resp: any) => {
          this.saving = false;
          if (resp?.status === false) {
            this.modalError = resp?.message || 'Failed to update yield';
            return;
          }
          this.successMsg = 'Yield updated successfully';
          this.yieldCtrl.reset();
          this.yieldModal?.hide();
          this.reload();
        },
        error: (err) => {
          this.saving = false;
          this.modalError = this.pickErrMsg(err) || 'Failed to update yield';
        },
      });
  }
}
