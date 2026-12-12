import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ListComponent } from './list/list.component';
import { BillcreateComponent } from './billcreate/billcreate.component';
import { BillviewComponent } from './billview/billview.component';

const routes: Routes = [{ path: '', component: ListComponent }, { path: 'create', component: BillcreateComponent }, { path: 'view', component: BillviewComponent }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class BillingRoutingModule {}
