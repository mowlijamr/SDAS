import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { FotaComponent } from './fota/fota.component';

const routes: Routes = [{ path: '', component: FotaComponent }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class FotaRoutingModule {}
