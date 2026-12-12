import { Component, OnInit } from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  Validators,
  AbstractControl,
  ValidationErrors
} from '@angular/forms';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CustomerStore } from '../customer-view.store';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';

type DeviceListItem = {
  _id: string; // deviceRef
  deviceId: string; // RTMAT000xx
};

@Component({
  selector: 'app-linkdevice',
  standalone: false,
  templateUrl: './linkdevice.component.html',
  styleUrl: './linkdevice.component.scss',
})
export class LinkdeviceComponent implements OnInit {
  form!: FormGroup;

  loading = true;
  saving = false;
  errorMessage: string = '';
  deviceOptions: DeviceListItem[] = [];
  locationOptions: string[] = [];
  machineCounts = [1, 2, 3, 4, 5, 6, 7, 8];
  private customerId: string | null = null;
  private formSubmitted = false;

  constructor(
    private fb: FormBuilder,
    private locationSvc: Location,
    private router: Router,
    private store: CustomerStore,
    private api: CommonapiService,
    private alert: AlertService
  ) {}

  async ngOnInit(): Promise<void> {
    try {
      // find customerId from navigation state first, else store
      const navState: any = history.state || {};
      this.customerId = navState?.id || (await this.getCustomerIdFromStore());
      if (!this.customerId) {
        this.errorMessage = 'No customer selected.';
        this.loading = false;
        return;
      }

      this.form = this.fb.group({
        deviceId: ['', Validators.required],
        numMachines: [1, [Validators.required, Validators.min(1), Validators.max(8)]],
        frequency: [60, [Validators.required, Validators.min(1), this.integerValidator]],
        location: ['', Validators.required],
        hasStaticIp: [false],
        ethIp: [{ value: '', disabled: true }, [this.ipValidator]],
        ethGw: [{ value: '', disabled: true }, [this.ipValidator]],
        ethMask: [{ value: '', disabled: true }, [this.ipValidator]],
        notes: ['']
      });

      await Promise.all([this.loadDevices(), this.loadLocations()]);
    } catch {
      this.errorMessage = 'Failed to initialize form.';
    } finally {
      this.loading = false;
    }

    this.form.get('hasStaticIp')?.valueChanges.subscribe((checked: boolean) => {
      this.onStaticIpToggle(!!checked);
    });
  }

  // ------------ validators ------------
  private ipValidator(control: AbstractControl): ValidationErrors | null {
    const raw = (control.value || '').toString().trim();
    if (!raw) return null; // optional
    const ipv4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
    return ipv4.test(raw) ? null : { ip: true };
  }

  private integerValidator(control: AbstractControl): ValidationErrors | null {
    const v = control.value;
    if (v === null || v === undefined || v === '') return { required: true };
    if (!/^[1-9]\d*$/.test(String(v))) return { integer: true };
    return null;
  }

  // ------------ helpers ------------
  get f() {
    return this.form.controls;
  }

  isInvalid(name: string) {
    const c = this.form.get(name);
    return !!c && (c.touched || this.formSubmitted) && c.invalid;
  }

  get selectedDeviceRef(): string | null {
    const sel = this.form?.get('deviceId')?.value as string;
    const row = this.deviceOptions.find((d) => d.deviceId === sel);
    return row?._id || null;
  }

  private async getCustomerIdFromStore(): Promise<string | null> {
    const c: any = await firstValueFrom(this.store.customer$);
    return c?._id || c?.id || null;
  }

  private async loadDevices(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.api.fetchData({}, 'devices', 'list/unprovisioned').subscribe({
        next: (res: any) => {
          const arr: any[] = res?.data || [];
          this.deviceOptions = arr.map((d: any) => ({
            _id: d._id,
            deviceId: d.deviceId
          }));
          resolve();
        },
        error: () => {
          this.alert.error('Failed to load devices.');
          this.deviceOptions = [];
          resolve();
        }
      });
    });
  }

  private async loadLocations(): Promise<void> {
    if (!this.customerId) return;
    await new Promise<void>((resolve) => {
      this.api
        .fetchData({ customerId: this.customerId }, 'cust', 'loca/list')
        .subscribe({
          next: (res: any) => {
            const items: any[] = res?.data || res || [];
            this.locationOptions = items
              .map((x: any) => x.locationName)
              .filter(Boolean);
            resolve();
          },
          error: () => {
            this.alert.error('Failed to load locations.');
            this.locationOptions = [];
            resolve();
          }
        });
    });
  }

  // ------- actions -------
  back() {
    this.locationSvc.back();
  }

  submit() {
    if (this.saving) return;
    this.formSubmitted = true;
    this.errorMessage = '';

    if (this.form.invalid || !this.customerId) {
      Object.values(this.form.controls).forEach((c) => c.markAsTouched());
      return;
    }

    const chosenDeviceId: string = this.f['deviceId'].value;
    const chosen = this.deviceOptions.find((d) => d.deviceId === chosenDeviceId);
    if (!chosen?._id) {
      this.alert.error('Invalid device selection.');
      return;
    }

    const hasStaticIp = !!this.f['hasStaticIp'].value;
    const rawIp = (this.f['ethIp'].value || '').trim();
    const rawGw = (this.f['ethGw'].value || '').trim();
    const rawMask = (this.f['ethMask'].value || '').trim();

    const payload = {
      deviceId: chosen.deviceId,
      deviceRef: chosen._id,
      customerId: this.customerId,
      numMachines: Number(this.f['numMachines'].value),
      frequency: Number(this.f['frequency'].value),
      location: this.f['location'].value,

      // 🔽 send null for missing values if toggle off / empty
      ethIp: hasStaticIp && rawIp ? rawIp : null,
      ethGw: hasStaticIp && rawGw ? rawGw : null,
      ethMask: hasStaticIp && rawMask ? rawMask : null,

      notes: (this.f['notes'].value || '').trim() || undefined
    };

    this.saving = true;
    this.api.fetchData(payload, 'devices', 'mapwithcustomer').subscribe({
      next: () => {
        this.alert.success('Device linked successfully.');
        this.router.navigate(['/app/customers/view/overview'], {
          state: { id: this.customerId }
        });
      },
      error: (err: any) => {
        this.errorMessage = err?.error?.message || 'Failed to link device.';
        this.alert.error(this.errorMessage);
        this.saving = false;
      },
      complete: () => {
        this.saving = false;
      }
    });
  }

  onStaticIpToggle(checked: boolean): void {
    const ipCtrl = this.form.get('ethIp');
    const gwCtrl = this.form.get('ethGw');
    const maskCtrl = this.form.get('ethMask');
    if (!ipCtrl || !gwCtrl || !maskCtrl) return;

    if (checked) {
      ipCtrl.enable({ emitEvent: false });
      gwCtrl.enable({ emitEvent: false });
      maskCtrl.enable({ emitEvent: false });
    } else {
      [ipCtrl, gwCtrl, maskCtrl].forEach((ctrl) => {
        ctrl.disable({ emitEvent: false });
        ctrl.setValue('', { emitEvent: false });
        ctrl.markAsPristine();
        ctrl.setErrors(null);
      });
    }
  }
}