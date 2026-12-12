import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { LotnumberComponent } from './lotnumber/lotnumber.component';

const routes: Routes = [
  {
    path: '',
    component: LotnumberComponent
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class LotnumberRoutingModule {}
