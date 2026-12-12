// import { Component, OnInit } from '@angular/core';
// import { Location } from '@angular/common';
// import { FormArray, FormBuilder, FormGroup, Validators } from '@angular/forms';
// import { Router } from '@angular/router';
// import { CommonapiService } from '../../services/commonapi/commonapi.service';
// import { AlertService } from '../../services/alert/alert.service';

// type Block = { name: string; code: number; startAddress: number; count: number };

// @Component({
//   selector: 'app-editmachine',
//   standalone: false,
//   templateUrl: './editmachine.component.html',
//   styleUrl: './editmachine.component.scss'
// })
// export class EditmachineComponent {

//   loading = true;
//   saving = false;
//   errorMessage: string | null = null;

//   customerId!: string;
//   machine!: any;

//   form!: FormGroup;
//   get functionBlocks(): FormArray { return this.form.get('functionBlocks') as FormArray; }

//   constructor(
//     private fb: FormBuilder,
//     private router: Router,
//     private location: Location,
//     private service: CommonapiService,
//     private alert : AlertService
//   ) {}

//   ngOnInit(): void {
//     const state = history.state || {};
//     this.customerId = state?.customerId;
//     this.machine = state?.machine;

//     if (!this.customerId || !this.machine?._id) {
//       this.errorMessage = 'Missing input for editing machine.';
//       this.loading = false;
//       return;
//     }

//     const comm = this.machine?.comm || {};
//     const fbs: Block[] = (comm.functionBlocks || []).map((b: any) => ({
//       name: b.name,
//       code: Number(b.code),
//       startAddress: Number(b.startAddress),
//       count: Number(b.count)
//     }));

//     this.form = this.fb.group({
//       name: [this.machine.name || '', [Validators.required, Validators.maxLength(80)]],
//       location: [this.machine.location || '', Validators.required],
//       description: [this.machine.description || ''],
//       maxCapacity: [this.machine.maxCapacity ?? null, [Validators.min(0)]],
//       unit: [this.machine.unit || 'kg', Validators.required],
//       deviceId: [this.machine.deviceId || '', Validators.required],
//       deviceRef: [this.machine.deviceRef || '', Validators.required],
//       protocol: [comm.protocol || 'modbus-tcp', Validators.required],
//       host: [comm.host || '', Validators.required],
//       port: [comm.port ?? 502, [Validators.required, Validators.min(1), Validators.max(65535)]],
//       functionBlocks: this.fb.array(fbs.map(b => this.blockGroup(b)))
//     });

//     this.loading = false;
//   }

//   blockGroup(b?: Block) {
//     return this.fb.group({
//       name: [b?.name || 'Holding register (0x03)', Validators.required],
//       code: [b?.code ?? 3, [Validators.required]],
//       startAddress: [b?.startAddress ?? 0, [Validators.required, Validators.min(0), Validators.max(65535)]],
//       count: [b?.count ?? 10, [Validators.required, Validators.min(1), Validators.max(125)]]
//     });
//   }

//   addBlock() { this.functionBlocks.push(this.blockGroup()); }
//   removeBlock(i: number) { this.functionBlocks.removeAt(i); }

//   cancel() { this.location.back(); }

//   save() {
//     if (this.form.invalid) {
//       this.form.markAllAsTouched();
//       return;
//     }

//     const v = this.form.value;
//     const payload = {
//       recId: this.machine._id,
//       name: (v.name || '').trim(),
//       location: v.location,
//       description: (v.description || '').trim(),
//       maxCapacity: v.maxCapacity ?? null,
//       unit: v.unit,
//       imagePath: this.machine.imagePath ?? null,
//       deviceId: v.deviceId,
//       deviceRef: v.deviceRef,
//       device_type: '1',
//       comm: {
//         protocol: v.protocol,
//         host: v.host,
//         port: Number(v.port),
//         functionBlocks: (v.functionBlocks || []).map((b: Block) => ({
//           name: b.name,
//           code: Number(b.code),
//           startAddress: Number(b.startAddress),
//           count: Number(b.count)
//         }))
//       }
//     };

//     this.saving = true;
//     const base = (window as any).environment?.baseURL || '';
//     this.service.fetchData(payload , 'machines','edit' ).subscribe({
//       next: (_res: any) => {
//         this.alert.success(_res.message)
//         this.router.navigate(['/app/customers/view/machines'], {
//           state: { id: this.customerId }
//         });
//       },
//       error: (err) => {
//         this.alert.error(err.message)
//         this.saving = false;
//         this.errorMessage = err?.error?.message || 'Failed to update machine.';
//       }
//     });
//   }
// }

import { Component, OnInit } from '@angular/core';
import { Location } from '@angular/common';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormGroup,
  Validators
} from '@angular/forms';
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
  selector: 'app-editmachine',
  standalone: false,
  templateUrl: './editmachine.component.html',
  styleUrl: './editmachine.component.scss'
})
export class EditmachineComponent implements OnInit {
  step: 1 | 2 = 1;
  loading = true;
  saving = false;
  errorMessage: string | null = null;
  customerId!: string;
  machine!: any;
  deviceOptions: DeviceOption[] = [];
  locationOptions: string[] = [];
  unitOptions: Unit[] = ['kg', 'ton'];
  imgPreview: string | null = null;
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

  private pendingDeviceId: string | null = null;

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private location: Location,
    private api: CommonapiService,
    private alert: AlertService
  ) {}

  ngOnInit(): void {
    const state = history.state || {};
    this.customerId = state?.customerId || state?.id;
    this.machine = state?.machine;
    if (!this.customerId || !this.machine?._id) {
      this.errorMessage = 'Missing input for editing machine.';
      this.loading = false;
      return;
    }
    this.pendingDeviceId = this.machine.deviceId || null;
    const comm = this.machine?.comm || {};
    this.form = this.fb.group({
      step1: this.fb.group({
        linkedDevice: [null as DeviceOption | null, Validators.required],
        name: [this.machine.name || '', [Validators.required, Validators.maxLength(80)]],
        location: [this.machine.location || '', Validators.required],
        description: [this.machine.description || ''],
        maxCapacity: [this.machine.maxCapacity ?? null, [Validators.min(0)]],
        unit: [this.machine.unit || 'kg', Validators.required],
        image: [null]
      }),
      step2: this.fb.group({
        host: [
          comm.host || '',
          [
            Validators.required,
            Validators.pattern(
              /^((\d{1,3}\.){3}\d{1,3}|([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,})$/
            )
          ]
        ],
        port: [comm.port ?? 502, [Validators.required, Validators.min(1), Validators.max(999999)]],
        functionCodeSelect: [''],
        functionBlocks: this.fb.array([])
      })
    });
    if (this.machine.imagePath) {
      this.imgPreview = this.machine.imagePath;
    }
    const blocks = Array.isArray(comm.functionBlocks) ? comm.functionBlocks : [];
    if (blocks.length) {
      blocks.forEach((fbDoc: any) => {
        this.functionBlocks.push(this.createFuncBlockFromDoc(fbDoc));
      });
    }
    this.loadOptions();
  }

  // ---------- Loaders ----------
  private loadOptions() {
    // Devices for this customer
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

          // Pre-select linked device
          if (this.pendingDeviceId) {
            const match = this.deviceOptions.find(d => d.deviceId === this.pendingDeviceId);
            if (match) {
              this.f1.patchValue({ linkedDevice: match });
            }
          }
        },
        error: () => this.alert.error('Failed to load devices')
      });

    // Locations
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

  // ---------- helpers ----------
  isInvalid(group: FormGroup, controlName: string) {
    const c = group.get(controlName);
    return !!c && (c.touched || c.dirty) && c.invalid;
  }

  invalidFieldAt(blockIdx: number, fieldIdx: number, controlName: string): boolean {
    const arr = this.getFields(blockIdx);
    const fg = arr.at(fieldIdx) as FormGroup;
    const c = fg.get(controlName);
    return !!c && (c.touched || c.dirty) && c.invalid;
  }

  // Function-code dropdown: hide already used codes
  get availableFuncOptions(): FuncPick[] {
    const usedCodes = new Set(
      this.functionBlocks.controls.map(
        (ctrl: AbstractControl) => (ctrl as FormGroup).get('code')?.value
      )
    );
    return this.funcOptions.filter(opt => !usedCodes.has(opt.value));
  }

  // Can add a function block?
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

  // Field options per block: hide already used ones in that block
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

  // Enable/disable Add Field Mapping button
  canAddField(blockIdx: number): boolean {
    const arr = this.getFields(blockIdx);
    if (arr.length >= this.fieldNameOptions.length) return false;

    const usedValues: string[] = [];
    for (const ctrl of arr.controls) {
      const val = (ctrl as FormGroup).get('fieldName')?.value;
      if (!val) return false; // each existing row must have a field
      usedValues.push(val);
    }
    const usedSet = new Set(usedValues);
    if (usedSet.size !== usedValues.length) return false; // duplicates present

    return usedSet.size < this.fieldNameOptions.length;
  }

  // Save button state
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

  // Navigation
  next() {
    if (this.f1.invalid) {
      this.f1.markAllAsTouched();
      return;
    }
    this.step = 2;
  }

  back() { this.step = 1; }
  cancel() { this.location.back(); }

  // Image handler
  onFile(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0] || null;
    this.f1.patchValue({ image: file });
    if (file) {
      const reader = new FileReader();
      reader.onload = () => (this.imgPreview = reader.result as string);
      reader.readAsDataURL(file);
    } else {
      this.imgPreview = this.machine.imagePath || null;
    }
  }

  // ---------- Function blocks & nested fields ----------
  private createFieldGroup(doc?: any): FormGroup {
    return this.fb.group({
      fieldName: [doc?.fieldName || '', Validators.required],
      startAddress: [
        doc?.startAddress ?? 0,
        [Validators.required, Validators.min(0), Validators.max(999999)]
      ],
      count: [
        doc?.count ?? 1,
        [Validators.required, Validators.min(1), Validators.max(125)]
      ],
      logic: [doc?.logic || '', Validators.required]
    });
  }

  private getFuncNameByCode(code: number | undefined): string {
    if (!code && code !== 0) return '';
    const found = this.funcOptions.find(f => f.value === Number(code));
    return found?.name || '';
  }

  private createFuncBlockFromDoc(fbDoc: any): FormGroup {
    const code = Number(fbDoc.code);
    const fieldsDoc = Array.isArray(fbDoc.fields) ? fbDoc.fields : [];

    const fieldsArray = this.fb.array(
      fieldsDoc.length
        ? fieldsDoc.map((f: any) => this.createFieldGroup(f))
        : [this.createFieldGroup()] // ensure at least one row
    );

    return this.fb.group({
      name: [fbDoc.name || this.getFuncNameByCode(code), Validators.required],
      code: [code, [Validators.required]],
      fields: fieldsArray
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

  // ---------- Submit ----------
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
      recId: this.machine._id,
      name: (s1.name || '').trim(),
      location: s1.location,
      description: (s1.description || '').trim(),
      maxCapacity: s1.maxCapacity ?? null,
      unit: s1.unit,
      imagePath: this.machine.imagePath ?? null,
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
    this.api.fetchData(payload, 'machines', 'edit').subscribe({
      next: (res: any) => {
        this.alert.success(res?.message || 'Machine updated');
        this.router.navigate(['/app/customers/view/machines'], {
          state: { id: this.customerId }
        });
      },
      error: (err) => {
        this.alert.error(err?.error?.message || 'Failed to update machine.');
        this.saving = false;
        this.errorMessage = err?.error?.message || 'Failed to update machine.';
      }
    });
  }
}
