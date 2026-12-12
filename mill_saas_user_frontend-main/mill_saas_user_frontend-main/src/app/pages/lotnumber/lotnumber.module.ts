import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

import { LotnumberRoutingModule } from './lotnumber-routing.module';
import { LotnumberComponent } from './lotnumber/lotnumber.component';

@NgModule({
  declarations: [LotnumberComponent],
  imports: [CommonModule, LotnumberRoutingModule, FormsModule, ReactiveFormsModule]
})
export class LotnumberModule {}
