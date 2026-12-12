import { Component, OnInit, NgZone, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environments';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AlertService } from '../alert/alert.service';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  headers = new HttpHeaders().set('Content-Type', 'application/json');
  Uploading: Boolean = false;
  private formResetSubject = new Subject<void>();
  formReset$ = this.formResetSubject.asObservable();
  private loggedIn$ = new BehaviorSubject<boolean>(this.hasToken());
  isLoggedIn$ = this.loggedIn$.asObservable();

  constructor(private http: HttpClient, private router: Router, private ngZone: NgZone, private alert: AlertService) {}

  signIn(payload: any, module: any, endpoint: any) {
    return this.http
      .post(`${environment.baseURL}/${module}/${endpoint}`, payload, {
        withCredentials: true
      })
      .subscribe({
        next: (response: any) => {
          if (response.data) {
            localStorage.setItem('token', response.token);
            localStorage.setItem('userid', response.data.id);
            localStorage.setItem('role', response.data.role);
            localStorage.setItem('email', response.data.email);
            localStorage.setItem('name', response.data.fullName);
            this.alert.success(`Login Successful!!`);
            this.ngZone.run(() => this.router.navigateByUrl('/app/dashboard'));
            this.Uploading = false;
          }
        },
        error: err => {
          this.alert.error(`Login Failed. Please Enter correct Email/Password`);
        }
      });
  }

  triggerFormReset() {
    this.formResetSubject.next();
  }

  refreshToken(): Observable<any> {
    return this.http.post(`${environment.baseURL}/admin/refresh`, {}, { withCredentials: true }).pipe(
      tap((res: any) => {
        if (!res?.token) {
          throw new Error('Refresh response did not include an access token.');
        }
        localStorage.setItem('token', res.token);
      })
    );
  }

  private clearSession(): void {
    localStorage.removeItem('token');
    localStorage.removeItem('userid');
    localStorage.removeItem('role');
    localStorage.removeItem('email');
    localStorage.removeItem('name');
  }

  logout() {
    this.loggedIn$.next(false);
    const hadToken = this.hasToken();
    this.clearSession();
    if (!hadToken) {
      this.router.navigate(['/auth/login']);
      return;
    }
    this.http.post(`${environment.baseURL}/admin/logout`, {}, { withCredentials: true }).subscribe({
      next: () => {
        this.alert.success(`You are Loggedout Successfully!!`);
        this.router.navigate(['/auth/login']);
      },
      error: () => {
        this.router.navigate(['/auth/login']);
      }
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
}
