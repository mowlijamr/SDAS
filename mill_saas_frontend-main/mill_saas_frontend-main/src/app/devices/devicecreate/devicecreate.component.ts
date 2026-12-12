import { Component, OnInit } from '@angular/core';
import { FormBuilder, Validators, FormGroup, AbstractControl, ValidationErrors } from '@angular/forms';
import { Router } from '@angular/router';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';

type DeviceStatus = 'Provisioned' | 'Created';

export interface DeviceCreatePayload {
  serialNumber: string;
  modelNumber: string;
  softwareVersion: string;
  hardwareVersion?: string | null;
  eolfDate?: string | null;
  description?: string | null;
  status?: DeviceStatus;   // not sent (backend defaults to Created)
  bulkUpdate: boolean;
}

@Component({
  selector: 'app-devicecreate',
  standalone: false,
  templateUrl: './devicecreate.component.html',
  styleUrl: './devicecreate.component.scss'
})
export class DevicecreateComponent implements OnInit {
  saving = false;
  submitted = false;
  errorMessage: string = '';

  form!: FormGroup;

  // You said status is handled separately. We show it disabled (default Created) and don't send it to API.
  statusOptions: DeviceStatus[] = ['Provisioned', 'Created'];

  constructor(
    private fb: FormBuilder,
    private api: CommonapiService,
    private alert: AlertService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.form = this.fb.group({
      serialNumber: ['', [Validators.required, Validators.maxLength(64), this.noOnlySpaces]],
      modelNumber: ['', [Validators.required, Validators.maxLength(64)]],
      softwareVersion: ['', [Validators.required, Validators.pattern(/^v?\d+(\.\d+){0,2}$/i)]],
      hardwareVersion: ['', [Validators.maxLength(32)]],
      eolfDate: [null], // HTML <input type="date"> returns "YYYY-MM-DD"
      description: ['', [Validators.maxLength(500)]],
      status: [{ value: 'Created', disabled: true }, [Validators.required]],
      bulkUpdate: [false]
    });
  }

  // shorthand for template
  get f() { return this.form.controls; }

  hasError(ctrl: AbstractControl | null, name: string) {
    return !!ctrl && (ctrl.touched || this.submitted) && !!ctrl.errors?.[name];
  }

  // --- validators ---
  noOnlySpaces(control: AbstractControl): ValidationErrors | null {
    const v = (control.value ?? '').toString();
    if (v && v.trim().length === 0) return { whitespace: true };
    return null;
  }

  // --- helpers ---
  private toIsoOrNull(dateString: string | null | undefined): string | null {
    if (!dateString) return null;
    // Force UTC midnight to match your example payload
    return new Date(`${dateString}T00:00:00.000Z`).toISOString();
  }

  private normalizePayload(): DeviceCreatePayload {
    const raw = this.form.getRawValue(); // includes disabled 'status' (we will drop it)
    const payload: DeviceCreatePayload = {
      serialNumber: (raw.serialNumber || '').trim(),
      modelNumber: (raw.modelNumber || '').trim(),
      softwareVersion: (raw.softwareVersion || '').trim(),
      hardwareVersion: (raw.hardwareVersion || '').trim() || null,
      eolfDate: this.toIsoOrNull(raw.eolfDate),
      description: (raw.description || '').trim() || null,
      bulkUpdate: !!raw.bulkUpdate
    };

    // Ensure softwareVersion is prefixed with "v"
    if (payload.softwareVersion && !/^v/i.test(payload.softwareVersion)) {
      payload.softwareVersion = `v${payload.softwareVersion}`;
    }
    return payload;
  }

  // --- actions ---
  submit(): void {
    if (this.saving) return;
    this.submitted = true;
    this.errorMessage = '';

    if (this.form.invalid) {
      // focus first invalid control
      const invalid = document.querySelector('.ng-invalid[formcontrolname]') as HTMLElement | null;
      invalid?.focus();
      return;
    }

    const payload = this.normalizePayload();
    this.saving = true;

    this.api.fetchData(payload, 'devices', 'add').subscribe({
      next: () => {
        this.alert.success('Device created successfully.');
        this.router.navigate(['/app/devices']); // go back to list
      },
      error: (err: any) => {
        // backend can reply { message, errors[] } — prefer message if present
        this.errorMessage = err?.error?.message || 'Failed to create device. Please try again.';
        this.alert.error(this.errorMessage);
      },
      complete: () => {
        this.saving = false;
      }
    });
  }

  cancel(): void {
    if (this.saving) return;
    this.router.navigate(['/app/devices']);
  }
}