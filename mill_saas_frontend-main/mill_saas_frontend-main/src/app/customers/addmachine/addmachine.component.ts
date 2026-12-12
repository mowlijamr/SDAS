import { Component, OnInit } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, Validators, AbstractControl } from '@angular/forms';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';

type Unit = 'kg' | 'ton';
type FuncPick = { label: string; value: number; name: string };

type DeviceOption = {
  _id: string;
  deviceId: string;
  serialNumber?: string | null;
};

@Component({
  selector: 'app-addmachine',
  standalone: false,
  templateUrl: './addmachine.component.html',
  styleUrl: './addmachine.component.scss'
})
export class AddmachineComponent implements OnInit {
  step: 1 | 2 = 1;
  saving = false;
  loading = true;
  errorMessage: string | null = null;
  private customerId!: string;
  deviceOptions: DeviceOption[] = [];
  locationOptions: string[] = [];
  unitOptions: Unit[] = ['kg', 'ton'];
  funcOptions: FuncPick[] = [
    { label: '01: Coils (FC=1)', value: 1, name: 'Coils (0x01)' },
    { label: '02: Discrete Inputs (FC=2)', value: 2, name: 'Discrete Inputs (0x02)' },
    { label: '03: Multiple Holding Registers (FC=3)', value: 3, name: 'Holding register (0x03)' },
    { label: '04: Input Registers (FC=4)', value: 4, name: 'Input register (0x04)' }
  ];
  fieldNameOptions = [
    { label: 'Live Weight',        value: 'liveWeight' },
    { label: 'Accumulated Weight', value: 'accumulatedWeight' },
    { label: 'Set Value',          value: 'setValue' },
    { label: 'Lot Number',         value: 'lotNumber' }
  ];
  logicOptions = [
    { label: 'Addition',      value: 'addition' },
    { label: 'Concatenation', value: 'concatenation' },
    { label: 'Concat - Big Indian', value: 'concatenationSigned' }
  ];
  form!: FormGroup;
  get f1() { return this.form.get('step1') as FormGroup; }
  get f2() { return this.form.get('step2') as FormGroup; }
  get functionBlocks(): FormArray { return this.f2.get('functionBlocks') as FormArray; }
  imgPreview: string | null = null;

  constructor(
    private fb: FormBuilder,
    private location: Location,
    private router: Router,
    private api: CommonapiService,
    private alert: AlertService
  ) {}

  ngOnInit(): void {
    const state = history.state || {};
    this.customerId = state?.id;
    if (!this.customerId) {
      this.errorMessage = 'Missing customer context.';
      this.loading = false;
      return;
    }

    this.form = this.fb.group({
      step1: this.fb.group({
        linkedDevice: [null as DeviceOption | null, Validators.required],
        name: ['', [Validators.required, Validators.maxLength(80)]],
        location: ['', Validators.required],
        description: [''],
        maxCapacity: [null, [Validators.min(0)]],
        unit: ['kg' as Unit, Validators.required],
        image: [null]
      }),
      step2: this.fb.group({
        host: [
          '',
          [
            Validators.required,
            Validators.pattern(
              /^((\d{1,3}\.){3}\d{1,3}|([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,})$/
            )
          ]
        ],
        port: [502, [Validators.required, Validators.min(1), Validators.max(65535)]],
        frequency: [5, [Validators.required, Validators.min(1)]],
        functionCodeSelect: [''],
        functionBlocks: this.fb.array([])
      })
    });

    this.loadOptions();
  }

  private loadOptions() {
    this.api.fetchData({ customerId: this.customerId }, 'devices', 'customer/list')
      .subscribe({
        next: (res: any) => {
          const rows = (res?.data || []) as any[];
          this.deviceOptions = rows
            .map(it => ({
              _id: it?.deviceRef?._id,
              deviceId: it?.deviceRef?.deviceId,
              serialNumber: it?.deviceRef?.serialNumber ?? null
            }))
            .filter(d => d._id && d.deviceId);
        },
        error: () => this.alert.error('Failed to load devices')
      });
    this.api.fetchData({ customerId: this.customerId }, 'cust', 'loca/list')
      .subscribe({
        next: (res: any) => {
          const rows = (res?.data || []) as any[];
          this.locationOptions = rows.map((r: any) => r.locationName).filter(Boolean);
        },
        error: () => this.alert.error('Failed to load locations'),
        complete: () => (this.loading = false)
      });
  }

  isInvalid(group: FormGroup, controlName: string) {
    const c = group.get(controlName);
    return !!c && (c.touched || c.dirty) && c.invalid;
  }

  invalidAt(idx: number, field: string) {
    const fg = this.functionBlocks.at(idx) as FormGroup;
    const c = fg.get(field);
    return !!c && (c.touched || c.dirty) && c.invalid;
  }

  invalidFieldAt(blockIdx: number, fieldIdx: number, controlName: string): boolean {
    const arr = this.getFields(blockIdx);
    const fg = arr.at(fieldIdx) as FormGroup;
    const c = fg.get(controlName);
    return !!c && (c.touched || c.dirty) && c.invalid;
  }

  get availableFuncOptions(): FuncPick[] {
    const usedCodes = new Set(
      this.functionBlocks.controls.map(
        (ctrl: AbstractControl) => (ctrl as FormGroup).get('code')?.value
      )
    );
    return this.funcOptions.filter(opt => !usedCodes.has(opt.value));
  }

  get canAddFunction(): boolean {
    if (!this.f2) return false;
    const hostCtrl = this.f2.get('host');
    const portCtrl = this.f2.get('port');
    if (!hostCtrl || !portCtrl || hostCtrl.invalid || portCtrl.invalid) return false;

    const val = this.f2.get('functionCodeSelect')?.value;
    if (!val) return false;
    if (this.functionBlocks.length >= 4) return false;

    const usedCodes = this.functionBlocks.controls.map(
      (ctrl: AbstractControl) => (ctrl as FormGroup).get('code')?.value
    );
    if (usedCodes.includes(val)) return false;

    return true;
  }

  getFieldOptionsFor(blockIdx: number, fieldIdx: number) {
    const arr = this.getFields(blockIdx);
    const currentVal = (arr.at(fieldIdx) as FormGroup).get('fieldName')?.value;

    const usedInOtherRows = new Set(
      arr.controls
        .map((ctrl, idx) =>
          idx === fieldIdx ? null : (ctrl as FormGroup).get('fieldName')?.value
        )
        .filter(v => !!v)
    );

    return this.fieldNameOptions.filter(
      opt => opt.value === currentVal || !usedInOtherRows.has(opt.value)
    );
  }

  canAddField(blockIdx: number): boolean {
    const arr = this.getFields(blockIdx);
    if (arr.length >= this.fieldNameOptions.length) return false;

    const usedValues: string[] = [];
    for (const ctrl of arr.controls) {
      const val = (ctrl as FormGroup).get('fieldName')?.value;
      if (!val) return false;
      usedValues.push(val);
    }
    const usedSet = new Set(usedValues);
    if (usedSet.size !== usedValues.length) return false;

    return usedSet.size < this.fieldNameOptions.length;
  }

  get isFormValidForSave(): boolean {
    if (!this.f1 || !this.f2) return false;
    if (!this.f1.valid || !this.f2.valid) return false;
    if (this.functionBlocks.length === 0) return false;
    const blocksOk = this.functionBlocks.controls.every((ctrl: AbstractControl) => {
      const g = ctrl as FormGroup;
      const fieldsArr = g.get('fields') as FormArray;
      return fieldsArr && fieldsArr.length > 0 && fieldsArr.valid;
    });
    return blocksOk;
  }

  next() {
    if (this.f1.invalid) {
      this.f1.markAllAsTouched();
      return;
    }
    this.step = 2;
  }
  back() { this.step = 1; }
  cancel() { this.location.back(); }

  onFile(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0] || null;
    this.f1.patchValue({ image: file });
    if (file) {
      const reader = new FileReader();
      reader.onload = () => (this.imgPreview = reader.result as string);
      reader.readAsDataURL(file);
    } else {
      this.imgPreview = null;
    }
  }

  private createFieldGroup(): FormGroup {
    return this.fb.group({
      fieldName: ['', Validators.required],
      startAddress: [0, [Validators.required, Validators.min(0), Validators.max(999999)]],
      count: [1, [Validators.required, Validators.min(1), Validators.max(125)]],
      logic: ['', Validators.required]
    });
  }

  getFields(blockIndex: number): FormArray {
    return this.functionBlocks.at(blockIndex).get('fields') as FormArray;
  }

  addField(blockIndex: number): void {
    if (!this.canAddField(blockIndex)) return;
    this.getFields(blockIndex).push(this.createFieldGroup());
  }

  removeField(blockIndex: number, fieldIndex: number): void {
    const arr = this.getFields(blockIndex);
    if (arr.length > 1) {
      arr.removeAt(fieldIndex);
    }
  }

  addFuncFromSelect() {
    if (!this.canAddFunction) return;

    const val = this.f2.get('functionCodeSelect')!.value as number | '';
    if (!val) return;

    const pick = this.funcOptions.find(x => x.value === val);
    if (!pick) return;

    this.functionBlocks.push(
      this.fb.group({
        name: [pick.name],
        code: [pick.value],
        fields: this.fb.array([this.createFieldGroup()])
      })
    );

    this.f2.get('functionCodeSelect')!.setValue('');
  }

  removeFuncAt(i: number) {
    this.functionBlocks.removeAt(i);
  }

  save() {
    if (this.f1.invalid) { this.step = 1; this.f1.markAllAsTouched(); return; }
    if (this.f2.invalid) { this.step = 2; this.f2.markAllAsTouched(); return; }
    const s1 = this.f1.value as {
      linkedDevice: DeviceOption;
      name: string;
      location: string;
      description?: string;
      maxCapacity?: number | null;
      unit: Unit;
      image?: File | null;
    };
    const s2 = this.f2.value as {
      host: string;
      port: number;
    };
    const functionBlocksPayload = this.functionBlocks.controls.map((ctrl: AbstractControl) => {
      const g = ctrl as FormGroup;
      const fieldsArr = g.get('fields') as FormArray;
      return {
        name: g.get('name')?.value,
        code: Number(g.get('code')?.value),
        fields: fieldsArr.controls.map((fc: AbstractControl) => {
          const fg = fc as FormGroup;
          return {
            fieldName: fg.get('fieldName')?.value,
            startAddress: Number(fg.get('startAddress')?.value),
            count: Number(fg.get('count')?.value),
            logic: fg.get('logic')?.value
          };
        })
      };
    });
    const payload = {
      customerId: this.customerId,
      name: s1.name?.trim(),
      location: s1.location,
      description: (s1.description || '').trim(),
      maxCapacity: s1.maxCapacity ?? null,
      unit: s1.unit,
      imagePath: null,
      deviceId: s1.linkedDevice.deviceId,
      deviceRef: s1.linkedDevice._id,
      device_type: '1',
      comm: {
        protocol: 'modbus-tcp',
        host: s2.host,
        port: Number(s2.port),
        functionBlocks: functionBlocksPayload
      }
    };
    this.saving = true;
    this.api.fetchData(payload, 'machines', 'add').subscribe({
      next: () => {
        this.alert.success('Machine created');
        this.router.navigate(['/app/customers/view/overview'], {
          state: { id: this.customerId }
        });
      },
      error: (err: any) => {
        this.alert.error(err?.error?.message || 'Failed to create machine.');
        this.saving = false;
      },
      complete: () => (this.saving = false)
    });
  }
}
