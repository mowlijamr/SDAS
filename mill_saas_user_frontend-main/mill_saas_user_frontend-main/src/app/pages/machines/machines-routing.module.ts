import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { MachinelistComponent } from './machinelist/machinelist.component';
import { MachineviewComponent } from './machineview/machineview.component';

const routes: Routes = [{ path: '', component: MachinelistComponent }, { path: 'view/:id', component: MachineviewComponent }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class MachinesRoutingModule {}
