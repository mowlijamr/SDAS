import { Component, OnInit, NgZone, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environments';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AlertService } from '../alert/alert.service';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  headers = new HttpHeaders().set('Content-Type', 'application/json');
  Uploading: Boolean = false;
  lastError: string | null = null;
  private formResetSubject = new Subject<void>();
  formReset$ = this.formResetSubject.asObservable();
  private loggedIn$ = new BehaviorSubject<boolean>(this.hasToken());
  isLoggedIn$ = this.loggedIn$.asObservable();
  constructor(
    private http: HttpClient,
    private router: Router,
    private ngZone: NgZone,
    private alert: AlertService
  ) {}

  async signIn(payload: any, module: string, endpoint: string) {
    this.Uploading = true;
    this.lastError = null;
    return this.http
      .post(`${environment.baseURL}/${module}/${endpoint}`, payload, {
        withCredentials: true,
      })
      .subscribe({
        next: async (res: any) => {
          const data = res?.data;
          if (!data) {
            this.lastError = 'Unexpected response.';
            this.alert.error(this.lastError);
            this.Uploading = false;
            return;
          }
          localStorage.setItem('token', res.token);
          localStorage.setItem('tenantid', data.user.customerId._id);
          localStorage.setItem(
            'customerName',
            data.user.customerId.companyName
          );
          localStorage.setItem('userid', data.user._id);
          localStorage.setItem('loggedusername', data.user.name || '');
          localStorage.setItem('email', data.user.email || '');
          localStorage.setItem('role', data.user.role || 'worker');
          this.lastError = null;
          this.ngZone.run(() => this.router.navigateByUrl('/app/dashboard'));
          this.alert.success('Login Successful!!');
          this.Uploading = false;
        },
        error: () => {
          this.lastError = 'Login Failed. Please enter correct Email/Password';
          this.alert.error(this.lastError);
          this.Uploading = false;
          this.triggerFormReset();
        },
      });
  }

  triggerFormReset() {
    this.formResetSubject.next();
  }

  register(payload: any, module: any, endpoint: any) {
    return this.http
      .post(`${environment.baseURL}/${module}/${endpoint}`, payload)
      .subscribe((response: any) => {
        if (response.data) {
          this.alert.success(
            `you are registered successfully with Trons.Please Login to Your account`
          );
          this.ngZone.run(() => this.router.navigateByUrl('/auth/success'));
        }
        this.Uploading = false;
      });
  }

  refreshToken(): Observable<any> {
    return this.http
      .post(
        `${environment.baseURL}/cust/user/refresh`,
        {},
        { withCredentials: true }
      )
      .pipe(
        tap((res: any) => {
          localStorage.setItem('token', res.token);
        })
      );
  }

  logout() {
    this.loggedIn$.next(false);
    this.http
      .post(
        `${environment.baseURL}/cust/user/logout`,
        {},
        { withCredentials: true }
      )
      .subscribe({
        next: (res) => {
          localStorage.removeItem('token');
          localStorage.removeItem('tenantid');
          localStorage.removeItem('customerName');
          localStorage.removeItem('userid');
          localStorage.removeItem('usertype');
          localStorage.removeItem('isAdmin');
          localStorage.removeItem('loggedusername');
          localStorage.clear();
          this.alert.success(`You are Loggedout Successfully!!`);
          this.router.navigate(['/auth/login']);
        },
        error: (err) => {
          localStorage.removeItem('token');
          localStorage.removeItem('token');
          localStorage.removeItem('tenantid');
          localStorage.removeItem('userid');
          localStorage.removeItem('usertype');
          localStorage.removeItem('isAdmin');
          localStorage.removeItem('loggedusername');
          localStorage.clear();
          this.router.navigate(['/auth/login']);
        },
      });
  }

  hasToken(): boolean {
    const t = localStorage.getItem('token');
    return !!t;
  }

  hasValidSession(): boolean {
    return this.hasToken();
  }

  setLoggedIn() {
    this.loggedIn$.next(true);
  }

  changePassword(payload: { currentPassword: string; newPassword: string }) {
  return this.http.post(
    `${environment.baseURL}/cust/user/change`,
    payload,
    { withCredentials: true }
  );
}
}
