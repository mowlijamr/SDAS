import { Component, EventEmitter, Output } from '@angular/core';
import { NonNullableFormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../sevices/auth/auth.service';

@Component({
  selector: 'app-header',
  standalone: false,
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
})
export class HeaderComponent {
  @Output() search = new EventEmitter<string>();

  form!: FormGroup;
  changePasswordForm!: FormGroup;

  showChangePasswordModal = false;
  cpLoading = false;
  cpError = '';
  cpSuccess = '';
  passwordMismatch = false;

  user = {
    name: localStorage.getItem('loggedusername'),
    email: localStorage.getItem('email'),
    avatar: null as string | null,
  };

  constructor(
    private fb: NonNullableFormBuilder,
    private router: Router,
    private auth: AuthService
  ) {
    this.form = this.fb.group({
      query: this.fb.control(''),
    });
    this.changePasswordForm = this.fb.group({
      currentPassword: this.fb.control('', [
        Validators.required,
        Validators.minLength(8),
      ]),
      newPassword: this.fb.control('', [
        Validators.required,
        Validators.minLength(8),
      ]),
      confirmNewPassword: this.fb.control('', [
        Validators.required,
        Validators.minLength(8),
      ]),
    });
  }

  onSubmit() {
    const value = (this.form.get('query')?.value ?? '').trim();
    this.search.emit(value);
  }

  openChangePasswordModal() {
    console.log('openChangePasswordModal called');
    this.cpError = '';
    this.cpSuccess = '';
    this.passwordMismatch = false;
    this.changePasswordForm.reset();
    console.log('modal?', this.showChangePasswordModal); // before changing
    this.showChangePasswordModal = true;
    console.log('modal?', this.showChangePasswordModal);
  }

  closeChangePasswordModal() {
    if (this.cpLoading) return;
    this.showChangePasswordModal = false;
  }

  submitChangePassword() {
    this.cpError = '';
    this.cpSuccess = '';
    this.passwordMismatch = false;
    if (this.changePasswordForm.invalid) {
      this.changePasswordForm.markAllAsTouched();
      return;
    }
    const { currentPassword, newPassword, confirmNewPassword } =
      this.changePasswordForm.value;
    if (newPassword !== confirmNewPassword) {
      this.passwordMismatch = true;
      this.cpError = 'New password and confirm password do not match.';
      return;
    }
    this.cpLoading = true;
    this.auth.changePassword({ currentPassword, newPassword }).subscribe({
      next: () => {
        this.cpLoading = false;
        this.cpSuccess = 'Password changed successfully.';
        setTimeout(() => {
          this.showChangePasswordModal = false;
        }, 800);
      },
      error: (err) => {
        this.cpLoading = false;
        this.cpError =
          err?.error?.message ||
          'Unable to change password. Please check your current password and try again.';
      },
    });
  }

  logout() {
    this.auth.logout();
  }
}
