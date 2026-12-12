import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { CommonService } from '../../sevices/commonapi/commonservice.service';
import { Router } from '@angular/router';

@Component({
  selector: 'app-forgetpassword',
  standalone: false,
  templateUrl: './forgetpassword.component.html',
  styleUrl: './forgetpassword.component.scss',
})
export class ForgetpasswordComponent implements OnInit {
  form!: FormGroup;
  loading = false;

  generatedCaptcha = '';
  captchaError = false;
  errorMessage = '';
  successMessage = '';

  constructor(
    private fb: FormBuilder,
    private api: CommonService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.form = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      captcha: ['', [Validators.required]],
    });

    this.generateCaptcha();
  }

  generateCaptcha(): void {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 6; i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    this.generatedCaptcha = out;
    this.form.patchValue({ captcha: '' }, { emitEvent: false });
    this.captchaError = false;
  }

  submit(): void {
    this.errorMessage = '';
    this.successMessage = '';
    this.captchaError = false;

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, captcha } = this.form.value;
    if (
      String(captcha).trim().toUpperCase() !==
      this.generatedCaptcha.toUpperCase()
    ) {
      this.captchaError = true;
      this.errorMessage =
        'Captcha verification failed. Please enter the text correctly.';
      this.generateCaptcha();
      return;
    }
    this.loading = true;
    const payload = {
      email: String(email || '').trim(),
    };

    this.api.fetchData(payload, 'cust', 'user/forget/request').subscribe({
      next: (res: any) => {
        this.loading = false;
        this.successMessage =
          res?.message ||
          'If this email is registered, an OTP has been sent to your inbox.';
        this.form.patchValue({ captcha: '' }, { emitEvent: false });
        this.generateCaptcha();
        this.router.navigate(['/auth/changepwd'], {
          queryParams: { email: payload.email },
        });
      },
      error: (err) => {
        this.loading = false;
        this.errorMessage =
          err?.error?.message ||
          'Failed to process your request. Please try again.';
        this.generateCaptcha();
      },
    });
  }

  onCaptchaInput(): void {
    if (this.captchaError || this.errorMessage) {
      this.captchaError = false;
      this.errorMessage = '';
    }
  }
}
