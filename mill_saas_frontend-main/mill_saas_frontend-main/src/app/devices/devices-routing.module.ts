import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ListComponent } from './list/list.component';
import { DevicecreateComponent } from './devicecreate/devicecreate.component';
import { FotaupdateComponent } from './fotaupdate/fotaupdate.component';
import { CotaupdateComponent } from './cotaupdate/cotaupdate.component';
import { AssigntenantComponent } from './assigntenant/assigntenant.component';
import { DeviceviewComponent } from './deviceview/deviceview.component';

const routes: Routes = [
  { path: '', component: ListComponent },
  { path: 'create', component: DevicecreateComponent },
  { path: 'view', component: DeviceviewComponent },
  { path: 'dofota', component: FotaupdateComponent },
  { path: 'docota', component: CotaupdateComponent },
  {
    path: 'assign',
    component: AssigntenantComponent
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class DevicesRoutingModule {}
