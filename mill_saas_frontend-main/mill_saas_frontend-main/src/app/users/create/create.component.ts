import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';

type Role = 'admin' | 'manager' | 'executive';
type Status = 'Active' | 'Suspended';

interface CreatePayload {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  role: Role;
  status: 'active' | 'suspended';
}

interface UpdatePayload {
  recId: string;
  fullName: string;
  email: string;
  phone: string;
  role: Role;
  status: 'active' | 'suspended';
}

@Component({
  selector: 'app-create',
  standalone: false,
  templateUrl: './create.component.html',
  styleUrl: './create.component.scss',
})
export class CreateComponent {
  form!: FormGroup;
  isEdit = false;
  saving = false;
  errorMsg = '';
  private recId: string | null = null;
  private readonly createEndpoint = 'createAdmin';
  private readonly updateEndpoint = 'update';
  private readonly ns: string = 'admin';

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private api: CommonapiService,
    private alert: AlertService
  ) {}

  ngOnInit(): void {
    const nav = history.state || {};
    this.isEdit = nav.mode === 'edit';
    this.recId = nav.id ?? null;

    this.form = this.fb.group({
      fullName: [nav.preload?.fullName ?? '', Validators.required],
      email: [
        nav.preload?.email ?? '',
        [Validators.required, Validators.email],
      ],
      phone: [
        nav.preload?.phone ?? '',
        [Validators.required, Validators.pattern(/^[0-9]{10}$/)],
      ],
      password: [
        '',
        this.isEdit ? [] : [Validators.required, Validators.minLength(8)],
      ],
      confirmPassword: ['', this.isEdit ? [] : [Validators.required]],
      role: [nav.preload?.role ?? 'manager', Validators.required],
      status: [nav.preload?.status ?? 'Active', Validators.required],
    });

    if (this.isEdit) {
      this.form.get('email')!.disable();
      this.form.get('phone')!.disable();
      this.form.get('password')!.disable();
      this.form.get('confirmPassword')!.disable();
    }
  }

  private toApiStatus(s: Status): 'active' | 'suspended' {
    return s === 'Active' ? 'active' : 'suspended';
  }

  private passwordsMismatch(): boolean {
    if (this.isEdit) return false;
    const p = this.form.get('password')!.value ?? '';
    const cp = this.form.get('confirmPassword')!.value ?? '';
    return p !== cp;
  }

  submit(): void {
    console.log("method called ")
    this.errorMsg = '';
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMsg = 'Please fill all required fields correctly.';
      return;
    }
    if (this.passwordsMismatch()) {
      this.errorMsg = 'Passwords do not match';
      return;
    }
    this.saving = true;
    if (!this.isEdit) {
      const payload: CreatePayload = {
        fullName: this.form.get('fullName')!.value.trim(),
        email: this.form.get('email')!.value.trim(),
        phone: this.form.get('phone')!.value.trim(),
        password: this.form.get('password')!.value,
        role: this.form.get('role')!.value as Role,
        status: this.toApiStatus(this.form.get('status')!.value as Status),
      };
      this.api.fetchData(payload, this.ns, this.createEndpoint).subscribe({
        next: (res: any) => {
          this.saving = false;
          this.alert.success(res?.message ?? 'User created successfully');
          this.router.navigate(['/app/users']);
        },
        error: (err) => {
          this.saving = false;
          this.alert.error(err?.message ?? 'Failed to create user');
        },
      });
    } else {
      if (!this.recId) {
        this.saving = false;
        this.alert.error('Missing user ID for update.');
        return;
      }
      const payload: UpdatePayload = {
        recId: this.recId,
        fullName: this.form.get('fullName')!.value.trim(),
        email: (this.form.getRawValue().email || '').trim(),
        phone: (this.form.getRawValue().phone || '').trim(),
        role: this.form.get('role')!.value as Role,
        status: this.toApiStatus(this.form.get('status')!.value as Status),
      };

      this.api.fetchData(payload, this.ns, this.updateEndpoint).subscribe({
        next: (res: any) => {
          this.saving = false;
          this.alert.success(res?.message ?? 'User updated successfully');
          this.router.navigate(['/app/users']);
        },
        error: (err) => {
          this.saving = false;
          this.alert.error(err?.message ?? 'Failed to update user');
        },
      });
    }
  }

  cancel(): void {
    this.router.navigate(['/app/users']);
  }
}
