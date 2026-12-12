import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

import { CustomersRoutingModule } from './customers-routing.module';
import { ListComponent } from './list/list.component';
import { DetailsComponent } from './details/details.component';
import { CreateCustomerComponent } from './create-customer/create-customer.component';
import { CustomerOverviewComponent } from './customer-overview/customer-overview.component';
import { CustomerDevicesComponent } from './customer-devices/customer-devices.component';
import { CustomerMachinesComponent } from './customer-machines/customer-machines.component';
import { CustomerUsersComponent } from './customer-users/customer-users.component';
import { CustomerBillingComponent } from './customer-billing/customer-billing.component';
import { LinkdeviceComponent } from './linkdevice/linkdevice.component';
import { AddmachineComponent } from './addmachine/addmachine.component';
import { CustomerLocationsComponent } from './customer-locations/customer-locations.component';
import { EditmachineComponent } from './editmachine/editmachine.component';

@NgModule({
  declarations: [ListComponent, DetailsComponent, CreateCustomerComponent, CustomerOverviewComponent, CustomerDevicesComponent, CustomerMachinesComponent, CustomerUsersComponent, CustomerBillingComponent, LinkdeviceComponent, AddmachineComponent, CustomerLocationsComponent, EditmachineComponent],
  imports: [CommonModule, CustomersRoutingModule, FormsModule, ReactiveFormsModule, RouterModule]
})
export class CustomersModule {}
