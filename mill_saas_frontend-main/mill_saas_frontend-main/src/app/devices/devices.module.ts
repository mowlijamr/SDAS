import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

import { DevicesRoutingModule } from './devices-routing.module';
import { ListComponent } from './list/list.component';
import { DevicecreateComponent } from './devicecreate/devicecreate.component';
import { FotaupdateComponent } from './fotaupdate/fotaupdate.component';
import { CotaupdateComponent } from './cotaupdate/cotaupdate.component';
import { AssigntenantComponent } from './assigntenant/assigntenant.component';
import { DeviceviewComponent } from './deviceview/deviceview.component';

@NgModule({
  declarations: [ListComponent, DevicecreateComponent, FotaupdateComponent, CotaupdateComponent, AssigntenantComponent, DeviceviewComponent],
  imports: [CommonModule, FormsModule, DevicesRoutingModule, RouterModule, ReactiveFormsModule]
})
export class DevicesModule {}
