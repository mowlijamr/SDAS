import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Location } from '@angular/common';
import { ActivatedRoute } from '@angular/router';

type Units = 'Kilograms (kg)' | 'Grams (g)' | 'Pounds (lb)' | 'Metric Tons (t)';

interface CotaConfig {
  units: Units;
  decimals: number;              // 0..4
  stabilityWindowSec: number;    // 1..30
  zeroTracking: boolean;
  autoTare: boolean;
}

@Component({
  selector: 'app-cotaupdate',
  standalone: false,
  templateUrl: './cotaupdate.component.html',
  styleUrl: './cotaupdate.component.scss'
})
export class CotaupdateComponent implements OnInit {
  form!: FormGroup;
  loading = true;
  pushing = false;
  errorMessage: string | null = null;

  deviceId = '';                    // shown in header
  currentConfig!: CotaConfig;       // read-only panel

  unitOptions: Units[] = ['Kilograms (kg)', 'Grams (g)', 'Pounds (lb)', 'Metric Tons (t)'];
  decimalOptions = [0, 1, 2, 3, 4];

  constructor(private fb: FormBuilder, private location: Location, private route: ActivatedRoute) {}

  ngOnInit(): void {
    // get it from a route param or provide via parent
    this.deviceId = this.route.snapshot.paramMap.get('deviceId') || 'WS001';

    // Mock load (replace with API)
    setTimeout(() => {
      try {
        this.currentConfig = {
          units: 'Kilograms (kg)',
          decimals: 2,
          stabilityWindowSec: 3,
          zeroTracking: true,
          autoTare: false
        };

        this.form = this.fb.group({
          units: [this.currentConfig.units, Validators.required],
          decimals: [this.currentConfig.decimals, Validators.required],
          stabilityWindowSec: [this.currentConfig.stabilityWindowSec, [Validators.required, Validators.min(1), Validators.max(30)]],
          zeroTracking: [this.currentConfig.zeroTracking],
          autoTare: [this.currentConfig.autoTare]
        });
      } catch {
        this.errorMessage = 'Failed to load current configuration.';
      } finally {
        this.loading = false;
      }
    }, 200);
  }

  get f() { return this.form.controls; }

  // Diff helpers
  get changed(): boolean {
    if (!this.form || !this.currentConfig) return false;
    const v = this.form.getRawValue() as CotaConfig;
    return Object.keys(v).some(k => (v as any)[k] !== (this.currentConfig as any)[k]);
  }
  get changeSummary(): string[] {
    if (!this.changed) return [];
    const v = this.form.getRawValue() as CotaConfig;
    const out: string[] = [];
    if (v.units !== this.currentConfig.units) out.push(`Units: ${this.currentConfig.units} → ${v.units}`);
    if (v.decimals !== this.currentConfig.decimals) out.push(`Decimals: ${this.currentConfig.decimals} → ${v.decimals}`);
    if (v.stabilityWindowSec !== this.currentConfig.stabilityWindowSec) out.push(`Stability: ${this.currentConfig.stabilityWindowSec}s → ${v.stabilityWindowSec}s`);
    if (v.zeroTracking !== this.currentConfig.zeroTracking) out.push(`Zero Tracking: ${this.currentConfig.zeroTracking ? 'On' : 'Off'} → ${v.zeroTracking ? 'On' : 'Off'}`);
    if (v.autoTare !== this.currentConfig.autoTare) out.push(`Auto Tare: ${this.currentConfig.autoTare ? 'On' : 'Off'} → ${v.autoTare ? 'On' : 'Off'}`);
    return out;
  }

  trackByIndex(index: number): number { return index; }

  back() { this.location.back(); }

  revertToCurrent() { this.form.patchValue(this.currentConfig); }

  pushConfig() {
    if (this.form.invalid || !this.changed) return;
    this.pushing = true;
    const payload = this.form.getRawValue() as CotaConfig;
    console.log('Push COTA', this.deviceId, payload);
    setTimeout(() => { this.currentConfig = payload; this.pushing = false; }, 700);
  }
}
