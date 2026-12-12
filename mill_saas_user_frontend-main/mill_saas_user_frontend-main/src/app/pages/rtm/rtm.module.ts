import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ReactiveFormsModule } from '@angular/forms';
import { HttpClientModule } from '@angular/common/http';

import { RtmRoutingModule } from './rtm-routing.module';
import { RtmComponent } from './rtm/rtm.component';
import { Rtm1Component } from './rtm1/rtm1.component';

@NgModule({
  declarations: [RtmComponent, Rtm1Component],
  imports: [CommonModule, RtmRoutingModule, RouterModule, ReactiveFormsModule, HttpClientModule],
  exports: [RtmComponent, Rtm1Component]
})
export class RtmModule {}
