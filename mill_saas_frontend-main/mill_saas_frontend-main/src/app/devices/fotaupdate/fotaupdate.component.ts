import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Location } from '@angular/common';

interface FotaPayload {
  currentVersion: string;
  targetVersion: string;
  scheduleNow: boolean;
  rollbackOnFailure: boolean;
}

@Component({
  selector: 'app-fotaupdate',
  standalone: false,
  templateUrl: './fotaupdate.component.html',
  styleUrl: './fotaupdate.component.scss'
})
export class FotaupdateComponent implements OnInit {
  form!: FormGroup;

  // UI state
  loading = true;
  saving = false;
  errorMessage: string | null = null;

  // Header
  deviceId = '—';

  // Mock versions list (sorted newest first)
  availableVersions = ['v2.2.0', 'v2.1.5', 'v2.1.4'];

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private location: Location
  ) {}

  ngOnInit(): void {
    // Simulate loading device + available versions (replace with API calls)
    setTimeout(() => {
      try {
        // from route if present
        this.deviceId = this.route.snapshot.paramMap.get('deviceId') || 'WS001';

        const currentVersion = 'v2.1.3'; // from device info API
        const defaultTarget = this.availableVersions[0] || currentVersion;

        // Build form
        this.form = this.fb.group({
          currentVersion: [{ value: currentVersion, disabled: true }, Validators.required],
          targetVersion: [defaultTarget, Validators.required],
          scheduleNow: [true],
          rollbackOnFailure: [true]
        });
      } catch (e) {
        this.errorMessage = 'Failed to load firmware information.';
      } finally {
        this.loading = false;
      }
    }, 250);
  }

  get f() {
    return this.form.controls;
  }

  back() {
    this.location.back();
  }

  submit() {
    if (!this.form || this.form.invalid) return;

    // Guard: prevent scheduling same version
    const curr = this.f['currentVersion'].value as string;
    const target = this.f['targetVersion'].value as string;
    if (curr === target) {
      alert('Target version is the same as the current version.');
      return;
    }

    this.saving = true;

    const payload: FotaPayload = {
      currentVersion: curr, // disabled control -> take directly from control
      targetVersion: target,
      scheduleNow: this.f['scheduleNow'].value,
      rollbackOnFailure: this.f['rollbackOnFailure'].value
    };

    // TODO: replace with API call (use this.deviceId + payload)
    console.log('FOTA payload', { deviceId: this.deviceId, ...payload });

    setTimeout(() => {
      this.saving = false;
      alert('Firmware update scheduled successfully.');
      // Optionally navigate back
      // this.back();
    }, 800);
  }
}

