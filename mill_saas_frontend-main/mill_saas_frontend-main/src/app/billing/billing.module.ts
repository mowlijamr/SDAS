import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

import { BillingRoutingModule } from './billing-routing.module';
import { ListComponent } from './list/list.component';
import { BillcreateComponent } from './billcreate/billcreate.component';
import { BillviewComponent } from './billview/billview.component';

@NgModule({
  declarations: [ListComponent, BillcreateComponent, BillviewComponent],
  imports: [CommonModule, FormsModule, BillingRoutingModule, RouterModule, ReactiveFormsModule]
})
export class BillingModule {}
