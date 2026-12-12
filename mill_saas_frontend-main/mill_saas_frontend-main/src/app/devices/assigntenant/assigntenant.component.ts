import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators, AbstractControl } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Location } from '@angular/common';

interface Tenant {
  id: string;
  name: string;
  code?: string;
  email?: string;
}

interface AssignTenantPayload {
  deviceId: string;
  tenantId: string;
  effectiveFrom?: string | null;
  notes?: string | null;
  notifyUsers: boolean;
}

@Component({
  selector: 'app-assigntenant',
  standalone: false,
  templateUrl: './assigntenant.component.html',
  styleUrl: './assigntenant.component.scss'
})
export class AssigntenantComponent implements OnInit {
  form!: FormGroup;

  // UI state
  loading = true;
  saving = false;
  errorMessage: string | null = null;

  // Header/Context
  deviceId = '—';

  // Current assignment (mock)
  currentTenant: Tenant | null = null;
  assignedSince: string | null = null; // ISO date

  // Tenants (mock dataset; replace with API)
  tenants: Tenant[] = [
    { id: 'tnt_acme', name: 'Acme Industries Ltd.', code: 'ACME', email: 'ops@acme.com' },
    { id: 'tnt_omni', name: 'Omni Foods Pvt. Ltd.', code: 'OMNI', email: 'tech@omni.com' },
    { id: 'tnt_nova', name: 'Nova Logistics', code: 'NOVA', email: 'it@nova.io' },
    { id: 'tnt_alt',  name: 'Altura Mills', code: 'ALT', email: 'contact@alturamills.in' }
  ];

  // Derived list for the select (filtered by searchTerm)
  filteredTenants: Tenant[] = [];

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private location: Location
  ) {}

  ngOnInit(): void {
    // Simulate fetch of device + tenant list
    setTimeout(() => {
      try {
        // from route if present
        this.deviceId = this.route.snapshot.paramMap.get('deviceId') || 'WS001';

        // Mock current assignment
        this.currentTenant = this.tenants[0];       // ACME
        this.assignedSince = '2024-06-10';

        // Build form
        this.form = this.fb.group({
          searchTerm: [''],                                      // not submitted; only filters the select
          tenantId: [this.currentTenant?.id ?? null, Validators.required],
          effectiveFrom: [null],                                 // optional date
          notes: ['', { updateOn: 'blur' }],
          notifyUsers: [true]
        });

        // Initial filter
        this.filteredTenants = this.tenants.slice();

        // React to searchTerm changes to filter tenants
        this.f['searchTerm'].valueChanges.subscribe((q: string) => {
          const needle = (q || '').toLowerCase().trim();
          if (!needle) {
            this.filteredTenants = this.tenants.slice();
          } else {
            this.filteredTenants = this.tenants.filter(t =>
              t.name.toLowerCase().includes(needle) ||
              (t.code || '').toLowerCase().includes(needle) ||
              (t.email || '').toLowerCase().includes(needle)
            );
          }
          // If the selected tenant is not in filtered list, keep it but show it in the top
          const selected = this.f['tenantId'].value;
          if (selected && !this.filteredTenants.some(t => t.id === selected)) {
            const selTenant = this.tenants.find(t => t.id === selected);
            if (selTenant) this.filteredTenants = [selTenant, ...this.filteredTenants];
          }
        });

      } catch {
        this.errorMessage = 'Failed to load tenant data.';
      } finally {
        this.loading = false;
      }
    }, 250);
  }

  get f(): { [key: string]: AbstractControl } {
    return this.form.controls;
  }

  back(): void {
    this.location.back();
  }

  submit(): void {
    if (!this.form || this.form.invalid) {
      // mark touched for validation messages
      this.f['tenantId'].markAsTouched();
      return;
    }

    // Prevent no-op assignment
    const selectedTenantId = this.f['tenantId'].value as string;
    if (this.currentTenant && selectedTenantId === this.currentTenant.id) {
      alert('This device is already assigned to the selected tenant.');
      return;
    }

    this.saving = true;

    const payload: AssignTenantPayload = {
      deviceId: this.deviceId,
      tenantId: selectedTenantId,
      effectiveFrom: this.f['effectiveFrom'].value || null,
      notes: this.f['notes'].value || null,
      notifyUsers: this.f['notifyUsers'].value
    };

    // TODO: replace with real API call
    console.log('Assign Tenant payload', payload);

    setTimeout(() => {
      this.saving = false;
      alert('Tenant assignment updated successfully.');
      // Optionally navigate back or update currentTenant locally
      // this.back();
    }, 800);
  }

  // Utility: display helper in template
  tenantLabel(t: Tenant): string {
    const parts = [t.name, t.code ? `(${t.code})` : ''].filter(Boolean);
    return parts.join(' ');
  }
}
