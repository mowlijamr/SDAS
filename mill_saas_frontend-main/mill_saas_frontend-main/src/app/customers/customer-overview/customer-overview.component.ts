import { Component } from '@angular/core';
import { CustomerStore } from '../customer-view.store';
import { Router } from '@angular/router';

@Component({
  selector: 'app-customer-overview',
  standalone: false,
  templateUrl: './customer-overview.component.html',
  styleUrl: './customer-overview.component.scss'
})
export class CustomerOverviewComponent {
  constructor(public store: CustomerStore, public router: Router) {}

  get customer$() {
    return this.store.customer$;
  }

  formatAddress(addr: any): string {
    if (!addr) return '';
    const line1 = addr.address1 || '';
    const line2 = addr.address2 ? `${addr.address2}\n` : '';
    const cityStateZip = [addr.city, addr.state, addr.pincode].filter(Boolean).join(', ');
    const country = addr.country || '';
    return `${line1}${line2 ? '\n' + line2.trim() : ''}\n${cityStateZip}\n${country}`.trim();
  }

  createBill(id: any, company: any) {
    console.log(id, company);
    this.router.navigate(['/app/billing/create'], {
      state: {
        mode: 'create',
        customerId: id,
        customerName: company
      }
    });
  }
}
