import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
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

const routes: Routes = [
  { path: '', component: ListComponent },
  {
    path: 'view',
    component: DetailsComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'overview' },
      { path: 'overview', component: CustomerOverviewComponent },
      { path: 'devices', component: CustomerDevicesComponent },
      { path: 'machines', component: CustomerMachinesComponent },
      { path: 'users', component: CustomerUsersComponent },
      { path: 'billing', component: CustomerBillingComponent },
      { path: 'locations', component: CustomerLocationsComponent }
    ]
  },
  { path: 'create', component: CreateCustomerComponent },
  { path: 'linkdevice', component: LinkdeviceComponent },
  { path: 'addmachine', component: AddmachineComponent },
  { path: 'editmachine', component: EditmachineComponent },
  { path: ':id/edit', component: CreateCustomerComponent }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class CustomersRoutingModule {}
