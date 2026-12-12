import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

import { MachinesRoutingModule } from './machines-routing.module';
import { MachinelistComponent } from './machinelist/machinelist.component';
import { MachineviewComponent } from './machineview/machineview.component';

@NgModule({
  declarations: [MachinelistComponent, MachineviewComponent],
  imports: [CommonModule, MachinesRoutingModule, ReactiveFormsModule, FormsModule]
})
export class MachinesModule {}
