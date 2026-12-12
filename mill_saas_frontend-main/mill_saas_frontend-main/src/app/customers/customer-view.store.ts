import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { Customer } from './customer.model';

@Injectable({ providedIn: 'root' })
export class CustomerStore {
  private _customer$ = new BehaviorSubject<Customer | null>(null);
  readonly customer$ = this._customer$.asObservable();

  set(customer: Customer) {
    this._customer$.next(customer);
  }
  get snapshot() {
    return this._customer$.value;
  }
}
