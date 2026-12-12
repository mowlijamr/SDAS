import { Component, OnInit, AfterViewInit, OnDestroy, ViewChild, ElementRef } from '@angular/core';
import { FormBuilder, FormGroup, Validators, AbstractControl, FormControl } from '@angular/forms';
import { HttpClient, HttpEvent, HttpEventType } from '@angular/common/http';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';
import { environment } from '../../../environments/environments';
import { Modal } from 'bootstrap';

type FirmwareRow = {
  _id: string;
  modelNumber: string;
  version: string;
  fileName: string;
  fileUrl: string;
  contentType?: string;
  createdAt?: string | number;
};

type Customer = { _id: string; companyName: string };

@Component({
  selector: 'app-fota',
  standalone: false,
  templateUrl: './fota.component.html',
  styleUrl: './fota.component.scss',
})
export class FotaComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('uploadModalRef', { static: false }) uploadModalRef?: ElementRef<HTMLElement>;

  uploadForm!: FormGroup;

  get f(): { [key: string]: AbstractControl } { return this.uploadForm.controls; }
  get modelNumberCtrl(): FormControl { return this.uploadForm.get('modelNumber') as FormControl; }
  get versionCtrl(): FormControl { return this.uploadForm.get('version') as FormControl; }

  file: File | null = null;
  fileError = '';
  uploading = false;
  uploadPct = 0;

  loadingList = false;
  rows: FirmwareRow[] = [];
  viewRows: FirmwareRow[] = [];
  q = '';

  pageSize = 10;
  currentPage = 1;
  totalRecords = 0;
  totalPages = 1;
  pages: Array<number | '…'> = [];

  customers: Customer[] = [];
  publishTarget: Record<string, string | null> = {};
  pushingId: string | null = null;

  // modal internals
  private uploadModal?: Modal;
  private onHiddenRef?: () => void;

  constructor(
    private fb: FormBuilder,
    private http: HttpClient,
    private api: CommonapiService,
    private alert: AlertService
  ) {
    this.uploadForm = this.fb.group({
      modelNumber: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(64)]],
      version: ['', [Validators.required, Validators.pattern(/^v?\d+(\.\d+){0,2}$/i)]],
      notes: ['']
    });
  }

  ngOnInit(): void { this.reloadAll(); }

  ngAfterViewInit(): void {
    const el = this.uploadModalRef?.nativeElement;
    if (el) {
      this.uploadModal = Modal.getOrCreateInstance(el, { backdrop: true, keyboard: true });
      // When actually hidden, clean artifacts
      this.onHiddenRef = () => this.cleanupModalArtifacts();
      el.addEventListener('hidden.bs.modal', this.onHiddenRef as any);
    }
  }

  ngOnDestroy(): void {
    const el = this.uploadModalRef?.nativeElement;
    if (el && this.onHiddenRef) el.removeEventListener('hidden.bs.modal', this.onHiddenRef as any);
    this.cleanupModalArtifacts();
  }

  /** ---- Modal controls ---- */
  openUploadModal(): void {
    this.fileError = '';
    this.uploadForm.markAsPristine();
    this.uploadForm.updateValueAndValidity({ emitEvent: false });
    this.uploadModal?.show();
  }

  hideUploadModal(): void {
    try { this.uploadModal?.hide(); }
    finally { setTimeout(() => this.cleanupModalArtifacts(), 0); }
  }

  onCancel(): void {
    if (!this.uploading) {
      this.hideUploadModal();
    }
  }

  private cleanupModalArtifacts(): void {
    // remove any leftover backdrops / body locks
    document.querySelectorAll('.modal-backdrop').forEach(b => b.remove());
    document.body.classList.remove('modal-open');
    document.body.style.removeProperty('paddingRight');
    document.body.style.removeProperty('overflow');
  }

  /** ---- File pick ---- */
  onFilePick(ev: Event) {
    this.fileError = '';
    const input = ev.target as HTMLInputElement;
    const picked = input?.files?.[0] || null;
    if (!picked) { this.file = null; return; }

    const okExt = ['bin', 'img', 'zip', 'tar', 'gz', 'tgz'];
    const ext = picked.name.split('.').pop()?.toLowerCase() || '';
    if (!okExt.includes(ext)) { this.fileError = 'Unsupported file type.'; this.file = null; return; }
    if (picked.size > 100 * 1024 * 1024) { this.fileError = 'File too large (max 100MB).'; this.file = null; return; }
    this.file = picked;
  }

  /** ---- Upload ---- */
  async onUpload() {
    if (this.uploadForm.invalid || !this.file) {
      this.uploadForm.markAllAsTouched();
      if (!this.file) this.fileError = 'Please choose a file.';
      return;
    }

    const modelNumber = String(this.uploadForm.get('modelNumber')?.value || '').trim();
    const version = String(this.uploadForm.get('version')?.value || '').trim();
    const notes = String(this.uploadForm.get('notes')?.value || '').trim();

    const form = new FormData();
    form.append('modelNumber', modelNumber);
    form.append('version', version);
    form.append('notes', notes);
    form.append('file', this.file as Blob, this.file!.name);

    const url = `${environment.baseURL}/machines/fota/firmware/upload`;

    try {
      this.uploading = true;
      this.uploadPct = 0;

      await new Promise<void>((resolve, reject) => {
        this.http.post(url, form, { withCredentials: true, reportProgress: true, observe: 'events' })
          .subscribe({
            next: (evt: HttpEvent<any>) => {
              if (evt.type === HttpEventType.UploadProgress) {
                const pct = Math.floor((evt.loaded / (evt.total || this.file!.size)) * 100);
                this.uploadPct = Math.max(0, Math.min(100, pct));
              } else if (evt.type === HttpEventType.Response) {
                if (!evt.body?.status) return reject(new Error(evt.body?.message || 'Upload failed'));
                resolve();
              }
            },
            error: (e) => reject(e)
          });
      });

      this.alert.success('Firmware uploaded successfully.');
      this.hideUploadModal();
      this.uploadForm.reset({ modelNumber: '', version: '', notes: '' });
      this.file = null;
      this.uploadPct = 0;
      await this.loadFirmwareList();
    } catch (err: any) {
      this.alert.error(err?.message || 'Upload failed.');
    } finally {
      this.uploading = false;
    }
  }

  /** ---- List + Search + Paging ---- */
  async loadFirmwareList(): Promise<void> {
    this.loadingList = true;
    try {
      const res: any = await this.api.fetchData({}, 'machines', 'fota/firmware/list').toPromise();
      const arr = Array.isArray(res?.data) ? res.data : [];
      this.rows = arr.map((r: any) => ({
        _id: r._id,
        modelNumber: r.modelNumber,
        version: r.version,
        fileName: r.fileName || r.s3Key?.split('/').pop() || '',
        fileUrl: r.fileUrl || r.publicUrl || '',
        contentType: r.contentType || '',
        createdAt: r.createdAt
      }));
      this.applySearch();
    } catch {
      this.rows = [];
      this.applySearch();
    } finally {
      this.loadingList = false;
    }
  }

  applySearch(): void {
    const text = (this.q || '').trim().toLowerCase();
    const filtered = text
      ? this.rows.filter(r => `${r.modelNumber} ${r.version} ${r.fileName}`.toLowerCase().includes(text))
      : this.rows.slice();

    this.totalRecords = filtered.length;
    this.totalPages = Math.max(1, Math.ceil(this.totalRecords / this.pageSize));
    this.currentPage = Math.min(this.currentPage, this.totalPages);
    const start = (this.currentPage - 1) * this.pageSize;
    this.viewRows = filtered.slice(start, start + this.pageSize);
    this.pages = this.buildPages(this.currentPage, this.totalPages);
  }

  onPageChange(p: number) { if (p < 1 || p > this.totalPages) return; this.currentPage = p; this.applySearch(); }
  onPageSizeChange(size: number) { this.pageSize = +size; this.currentPage = 1; this.applySearch(); }
  buildPages(p: number, total: number): Array<number | '…'> {
    const out: Array<number | '…'> = [];
    if (total <= 6) { for (let i = 1; i <= total; i++) out.push(i); return out; }
    out.push(1); if (p > 3) out.push('…');
    for (let i = Math.max(2, p - 1); i <= Math.min(total - 1, p + 1); i++) out.push(i);
    if (p < total - 2) out.push('…'); out.push(total); return out;
  }

  /** ---- Customers + Publish ---- */
  async loadCustomers() {
    try {
      const res: any = await this.api.fetchData({}, 'cust', 'list').toPromise();
      const arr = Array.isArray(res?.data) ? res.data : [];
      this.customers = arr.map((c: any) => ({ _id: c._id, companyName: c.companyName || '(Unnamed)' }));
    } catch { this.customers = []; }
  }

  async publishAllForCustomer(row: FirmwareRow) {
    const customerId = this.publishTarget[row._id];
    if (!customerId) return;

    try {
      this.pushingId = row._id;
      const body = { customerId, modelNumber: row.modelNumber, version: row.version };
      const res: any = await this.api.fetchData(body, 'machines', 'fota/push').toPromise();
      if (!res?.status) throw new Error(res?.message || 'Publish failed');
      this.alert.success('FOTA pushed to all devices of selected customer.');
    } catch (err: any) {
      this.alert.error(err?.message || 'Failed to push FOTA.');
    } finally {
      this.pushingId = null;
    }
  }

  /** ---- Utils ---- */
  reloadAll(): void { this.loadCustomers(); this.loadFirmwareList(); }
  toDateTime(v?: string | number): string {
    if (v == null) return '';
    const n = typeof v === 'string' ? Date.parse(v) : Number(v);
    if (!Number.isFinite(n)) return '';
    return new Date(n).toLocaleString();
  }
  trackByRow = (_: number, r: FirmwareRow) => r._id;
  trackByPage = (_: number, v: number | '…') => v;
}