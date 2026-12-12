import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

import { RtmComponent } from './rtm/rtm.component';
import { Rtm1Component } from './rtm1/rtm1.component';

const routes: Routes = [{ path: '', component: RtmComponent }, { path: 'rtm1', component: Rtm1Component }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class RtmRoutingModule {}
