import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ShellComponent } from './layout/shell/shell.component';
import { AuthGuard } from '../app/sevices/guard/auth.guard';
import { GuestGuard } from '../app/sevices/guard/guest.guard';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'auth/login' },
  { path: 'auth', canActivate: [GuestGuard], loadChildren: () => import('./auth/auth.module').then(m => m.AuthModule) },
  {
    path: 'app',
    canActivate: [AuthGuard],
    canActivateChild: [AuthGuard],
    component: ShellComponent,
    children: [
      { path: 'dashboard', loadChildren: () => import('./pages/dashboard/dashboard.module').then(m => m.DashboardModule) },
      { path: 'machines', loadChildren: () => import('./pages/machines/machines.module').then(m => m.MachinesModule) },
      { path: 'rtm', loadChildren: () => import('./pages/rtm/rtm.module').then(m => m.RtmModule) },
      { path: 'reports', loadChildren: () => import('./pages/reports/reports.module').then(m => m.ReportsModule) },
      { path: 'lotnumber', loadChildren: () => import('./pages/lotnumber/lotnumber.module').then(m => m.LotnumberModule) }
    ]
  },
  { path: '**', redirectTo: 'app/dashboard' }
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule {}
