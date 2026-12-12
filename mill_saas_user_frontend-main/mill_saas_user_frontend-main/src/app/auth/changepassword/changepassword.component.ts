import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators, AbstractControl } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonService } from '../../sevices/commonapi/commonservice.service';

@Component({
  selector: 'app-changepassword',
  standalone: false,
  templateUrl: './changepassword.component.html',
  styleUrl: './changepassword.component.scss'
})
export class ChangepasswordComponent implements OnInit {
  form!: FormGroup;
  loading = false;

  hidePassword = true;
  hideConfirm = true;

  serverError = '';
  successMessage = '';

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private router: Router,
    private api: CommonService
  ) {}

  ngOnInit(): void {
    const emailFromQuery = this.route.snapshot.queryParamMap.get('email') || '';

    this.form = this.fb.group(
      {
        email: [{ value: emailFromQuery, disabled: true }, [Validators.required, Validators.email]],
        otp: ['', [Validators.required]],
        password: ['', [Validators.required, Validators.minLength(8)]],
        confirmPassword: ['', [Validators.required]]
      },
      { validators: this.passwordMatchValidator }
    );
  }

  // custom validator
  passwordMatchValidator(group: AbstractControl) {
    const pwd = group.get('password')?.value;
    const confirm = group.get('confirmPassword')?.value;
    if (!pwd || !confirm) return null;
    return pwd === confirm ? null : { passwordMismatch: true };
  }

  togglePassword() {
    this.hidePassword = !this.hidePassword;
  }

  toggleConfirm() {
    this.hideConfirm = !this.hideConfirm;
  }

  submit(): void {
    this.serverError = '';
    this.successMessage = '';

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading = true;

    const raw = this.form.getRawValue(); // includes disabled email
    const payload = {
      email: String(raw.email || '').trim(),
      otp: String(raw.otp || '').trim(),
      newPassword: String(raw.password || '')
    };

    this.api.fetchData(payload, 'cust', 'user/forgot/reset').subscribe({
      next: (res: any) => {
        this.loading = false;
        this.successMessage =
          res?.message || 'Password reset successful. You can now log in.';

        // Optionally redirect to login after a short delay
        setTimeout(() => {
          this.router.navigate(['/auth/login']);
        }, 1500);
      },
      error: (err) => {
        this.loading = false;
        this.serverError =
          err?.error?.message || 'Failed to reset password. Please try again.';
      }
    });
  }
}
