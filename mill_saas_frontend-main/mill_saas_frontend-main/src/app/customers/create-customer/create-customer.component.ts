import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';
export interface CustomerForm {
  companyName: string;
  contactPerson: string;
  email: string;
  phone: string;
  gstin?: string;
  pan?: string;
  registrationNo?: string;
  billingAddress: Address;
  shippingSameAsBilling: boolean;
  shippingAddress: Address;
}
export interface Address {
  address1: string;
  address2?: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
}
type Mode = 'create' | 'edit';
interface NavState {
  mode?: Mode;
  id?: string;
  preload?: Partial<CustomerForm> & { _id?: string; status?: 'Active' | 'Suspended' | 'Inactive' };
}
@Component({
  selector: 'app-create-customer',
  standalone: false,
  templateUrl: './create-customer.component.html',
  styleUrl: './create-customer.component.scss'
})
export class CreateCustomerComponent implements OnInit {
  form!: FormGroup<CustomerForm & any>;
  isEdit = false;
  saving = false;
  loading = false;
  errorMsg: string | null = null;
  mode: Mode = 'create';
  id: string | null = null;
  initialData: Partial<CustomerForm> | null = null;
  private readonly ns = 'cust';
  private readonly createEndpoint = 'create';
  private readonly updateEndpoint = 'update';
  private preloadStatus: string | undefined;

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private api: CommonapiService,
    private alert: AlertService
  ) {}

  ngOnInit(): void {
    const navState =
      (this.router.getCurrentNavigation()?.extras.state as NavState | undefined) ??
      (history.state as NavState | undefined) ??
      {};
    this.mode = navState.mode === 'edit' ? 'edit' : 'create';
    this.isEdit = this.mode === 'edit';
    this.id = this.isEdit ? (navState.id ?? navState.preload?._id ?? null) : null;
    this.initialData = navState.preload ?? null;
    this.preloadStatus = (navState.preload as any)?.status;
    this.buildForm(this.initialData);
    if (this.isEdit) {
      this.form.get('email')!.disable({ emitEvent: false });
      this.form.get('phone')!.disable({ emitEvent: false });
      if (!this.id) {
        this.errorMsg = 'Missing customer ID for edit.';
        setTimeout(() => this.router.navigate(['/app/customers']), 0);
        return;
      }
      this.fetchById(this.id);
    }

    this.form.get('shippingSameAsBilling')!.valueChanges.subscribe((same: boolean) => {
      const ship = this.form.get('shippingAddress')!;
      if (same) {
        ship.patchValue(this.form.get('billingAddress')!.value, { emitEvent: false });
        ship.disable({ emitEvent: false });
      } else {
        ship.enable({ emitEvent: false });
      }
    });
    if (this.form.value.shippingSameAsBilling) {
      this.form.get('shippingAddress')!.disable({ emitEvent: false });
    }
  }

  private buildForm(seed: Partial<CustomerForm> | null) {
    this.form = this.fb.group({
      companyName: [seed?.companyName ?? '', [Validators.required, Validators.maxLength(120)]],
      contactPerson: [seed?.contactPerson ?? '', [Validators.required, Validators.maxLength(80)]],
      email: [seed?.email ?? '', [Validators.required, Validators.email]],
      phone: [seed?.phone ?? '', [Validators.required, Validators.pattern(/^[0-9]{10}$/)]],
      gstin: [seed?.gstin ?? '', [Validators.pattern(/^[0-9A-Z]{15}$/)]],
      pan: [seed?.pan ?? '', [Validators.pattern(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/)]],
      registrationNo: [seed?.registrationNo ?? '', [Validators.maxLength(30)]],
      billingAddress: this.fb.group({
        address1: [seed?.billingAddress?.address1 ?? '', Validators.required],
        address2: [seed?.billingAddress?.address2 ?? ''],
        city:  [seed?.billingAddress?.city  ?? '', Validators.required],
        state: [seed?.billingAddress?.state ?? '', Validators.required],
        pincode:   [seed?.billingAddress?.pincode   ?? '', [Validators.required, Validators.pattern(/^[0-9]{5,6}$/)]],
        country: [seed?.billingAddress?.country ?? 'India', Validators.required],
      }),
      shippingSameAsBilling: [false],
      shippingAddress: this.fb.group({
        address1: ['', Validators.required],
        address2: [''],
        city:  ['', Validators.required],
        state: ['', Validators.required],
        pincode:   ['', [Validators.required, Validators.pattern(/^[0-9]{5,6}$/)]],
        country: ['India', Validators.required],
      }),
    }) as FormGroup<CustomerForm & any>;
  }

  private fetchById(id: string) {
    this.loading = true;
    this.errorMsg = null;
    setTimeout(() => {
      this.loading = false;
    }, 250);
  }

  get f() { return this.form.controls as any; }
  get b() { return (this.form.get('billingAddress') as FormGroup).controls as any; }
  get s() { return (this.form.get('shippingAddress') as FormGroup).controls as any; }

  private mapAddressToApi(addr: Address) {
    return {
      address1: addr.address1,
      address2: addr.address2 ?? '',
      city: addr.city,
      state: addr.state,
      pincode: addr.pincode,
      country: addr.country
    };
  }

  private buildCreatePayload(raw: CustomerForm) {
    return {
      companyName: raw.companyName,
      contactPerson: raw.contactPerson,
      email: raw.email,
      phone: raw.phone,
      gstin: raw.gstin || '',
      pan: raw.pan || '',
      registrationNumber: raw.registrationNo || '',
      billingAddress: this.mapAddressToApi(raw.billingAddress),
      shippingSameAsBilling: !!raw.shippingSameAsBilling,
      shippingAddress: this.mapAddressToApi(
        raw.shippingSameAsBilling ? raw.billingAddress : raw.shippingAddress
      ),
      status: 'Active'
    };
  }

  private buildUpdatePayload(raw: CustomerForm, recId: string) {
    return {
      recId,
      companyName: raw.companyName,
      contactPerson: raw.contactPerson,
      email: raw.email,
      phone: raw.phone,
      gstin: raw.gstin || '',
      pan: raw.pan || '',
      registrationNumber: raw.registrationNo || '',
      billingAddress: this.mapAddressToApi(raw.billingAddress),
      shippingSameAsBilling: !!raw.shippingSameAsBilling,
      shippingAddress: this.mapAddressToApi(
        raw.shippingSameAsBilling ? raw.billingAddress : raw.shippingAddress
      ),
      status: (this.preloadStatus as any) || 'Active'
    };
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving = true;
    this.errorMsg = null;
    const raw = this.form.getRawValue() as CustomerForm;
    if (!this.isEdit) {
      const payload = this.buildCreatePayload(raw);
      this.api.fetchData(payload, this.ns, this.createEndpoint).subscribe({
        next: (res: any) => {
          this.saving = false;
          this.alert.success(res?.message ?? 'Customer created successfully');
          this.router.navigate(['/app/customers']);
        },
        error: (err) => {
          this.saving = false;
          this.alert.error(err?.message ?? 'Failed to create customer');
        }
      });
    } else {
      if (!this.id) {
        this.saving = false;
        this.alert.error('Missing customer ID for update.');
        return;
      }
      const payload = this.buildUpdatePayload(raw, this.id);
      console.log("payload ", payload)
      this.api.fetchData(payload, this.ns, this.updateEndpoint).subscribe({
        next: (res: any) => {
          this.saving = false;
          this.alert.success(res?.message ?? 'Customer updated successfully');
          this.router.navigate(['/app/customers']);
        },
        error: (err) => {
          this.saving = false;
          this.alert.error(err?.message ?? 'Failed to update customer');
        }
      });
    }
  }

  cancel(): void {
    this.router.navigate(['/app/customers']);
  }
}