import { Component, OnInit } from '@angular/core';
import { CustomerStore } from '../customer-view.store';
import { Customer } from '../customer.model';
import { Router } from '@angular/router';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';

@Component({
  selector: 'app-details',
  standalone: false,
  templateUrl: './details.component.html',
  styleUrl: './details.component.scss',
})
export class DetailsComponent implements OnInit {
  custmerData: any;
  loading: boolean = false;
  constructor(
    public store: CustomerStore,
    private router: Router,
    private service: CommonapiService,
    private alert: AlertService
  ) {}

  ngOnInit(): void {
    const navState =
      (this.router.getCurrentNavigation()?.extras.state as any) ||
      history.state;
    const id = navState?.id;
    console.log('id ', id);
    if (!id) {
      this.alert.error('In sufficient Data');
      this.router.navigate(['/app/customers']);
    }
    this.loadCustomer(id);
  }

  loadCustomer(id: string) {
    this.loading = true;
    this.service.fetchData({ identity: id }, 'cust', 'view').subscribe({
      next: (res: any) => {
        this.custmerData = res.data;
        console.log('customer data ', this.custmerData);
        const storeData = {
          id : this.custmerData._id,
          company: {
            contactPerson: this.custmerData.contactPerson,
            email: this.custmerData.email,
            phone: this.custmerData.phone,
            gstin: this.custmerData.gstin,
            pan: this.custmerData.pan,
            registrationNumber: this.custmerData.registrationNumber,
            billingAddress: this.custmerData.billingAddress,
            shippingAddress: this.custmerData.shippingAddress,
            companyName: this.custmerData.companyName,
            status: this.custmerData.status,
          },
          billing: this.custmerData.billing,
          devices: this.custmerData.devices,
          machines: this.custmerData.machines,
          users: this.custmerData.users,
          locations : this.custmerData.locations
        }
        this.store.set(storeData);
        this.loading = false;
        this.alert.success('Data loaded successfully !!!');
      },
      error: (err) => {
        this.alert.error('Some error occured');
        this.loading = false;
      },
    });
  }

  linkDevice(): void {
    this.router.navigate(['/app/customers/linkdevice'],{
      state: {
        id: this.custmerData._id,
        preload: this.custmerData,
      },
    });
  }

  addMachine(): void {
    this.router.navigate(['/app/customers/addmachine'],{
      state: {
        id: this.custmerData._id,
        preload: this.custmerData,
      },
    });
  }

  editCustomer(): void {
    this.router.navigate(['/app/customers/create'], {
      state: {
        mode: 'edit',
        id: this.custmerData._id,
        preload: this.custmerData,
      },
    });
  }
}
