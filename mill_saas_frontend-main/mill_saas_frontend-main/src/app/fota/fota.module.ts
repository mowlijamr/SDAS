import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

import { FotaRoutingModule } from './fota-routing.module';
import { FotaComponent } from './fota/fota.component';

@NgModule({
  declarations: [FotaComponent],
  imports: [CommonModule, FotaRoutingModule, FormsModule, RouterModule, ReactiveFormsModule]
})
export class FotaModule {}
