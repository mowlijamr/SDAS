import { Component, OnInit } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonapiService } from '../../services/commonapi/commonapi.service';

type DeviceStatusApi = 'Provisioned' | 'Created' | 'Online' | 'Offline'; // server uses Provisioned/Created; UI pill handles both

interface IoTData {
  thingName?: string;
  endpoint?: string;
  policyName?: string;
  certificateId?: string;
  certificateArn?: string;
  keyStore?: {
    certPemPath?: string;
    privateKeyPath?: string;
    rootCaPath?: string;
  };
  topics?: {
    telemetryPub?: string;
    cmdSub?: string;
  };
}

interface DeviceApi {
  _id: string;
  deviceId: string;
  serialNumber: string;
  modelNumber: string;
  softwareVersion: string;
  hardwareVersion?: string;
  description?: string;
  status: DeviceStatusApi;
  iotdata?: IoTData;
  createdAt: string;
  updatedAt: string;
}

interface LinkApi {
  _id: string;
  deviceId: string;
  customerId: string;
  numMachines: number;
  frequency: number;
  location: string;
  status: string;
  linkedAt: number | null;
  unlinkedAt: number | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface MachineApi {
  _id: string;
  name: string;
  location?: string;
  description?: string;
  maxCapacity?: number;
  unit?: string;
  imagePath?: string | null;
  deviceRef?: {companyName : string};
  deviceId?: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

@Component({
  selector: 'app-deviceview',
  standalone: false,
  templateUrl: './deviceview.component.html',
  styleUrl: './deviceview.component.scss'
})
export class DeviceviewComponent implements OnInit {
  loading = true;
  errorMessage: string | null = null;

  recId!: string;             // device _id used by API
  device: DeviceApi | null = null;
  link: any | null = null;
  machines: MachineApi[] = [];

  constructor(
    private location: Location,
    private route: ActivatedRoute,
    private router: Router,
    private api: CommonapiService
  ) {}

  ngOnInit(): void {
    const state: any = history.state || {};
    this.recId =
      this.route.snapshot.paramMap.get('id') ||
      state.recId ||
      state.id ||
      state.data?._id ||
      this.route.snapshot.queryParamMap.get('recId') ||
      '';
    if (!this.recId) {
      this.errorMessage = 'Missing device identifier.';
      this.loading = false;
      return;
    }
    this.fetch();
  }

  fetch(): void {
    this.loading = true;
    this.errorMessage = null;
    this.api.fetchData({ recId: this.recId }, 'devices', 'view').subscribe({
      next: (res: any) => {
        if (!res?.status) {
          this.errorMessage = res?.message || 'Failed to load device.';
          return;
        }
        const { device, link, machines } = res.data || {};
        this.device = device || null;
        this.link = link || null;
        this.machines = Array.isArray(machines) ? machines : [];
        console.log("this.machines ",this.machines)
      },
      error: (err: any) => {
        this.errorMessage = err?.error?.message || 'Failed to load device.';
      },
      complete: () => (this.loading = false)
    });
  }

  reload(): void {
    if (!this.recId) return;
    this.fetch();
  }

  // UI helpers
  statusPillClass(s?: string | null) {
    if (!s) return 'pill offline';
    const val = s.toLowerCase();
    // treat "provisioned" as healthy (green), "created" as pending (amber), "online/offline" as obvious
    if (val === 'online' || val === 'provisioned') return 'pill online';
    if (val === 'created') return 'pill pending';
    return 'pill offline';
  }

  // Actions
  back() { this.location.back(); }
  editDevice() { /* navigate to edit if needed */ }
  openCota()  { this.router.navigate(['/app/devices/docota'], { state: { recId: this.recId, device: this.device } }); }
  openFota()  { this.router.navigate(['/app/devices/dofota'], { state: { recId: this.recId, device: this.device } }); }
  assignTenant() { this.router.navigate(['/app/devices/assign'], { state: { recId: this.recId, device: this.device } }); }

  trackById = (_: number, m: MachineApi) => m._id;
}