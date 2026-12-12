import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';

import { ReportsRoutingModule } from './reports-routing.module';
import { ReportsComponent } from './reports/reports.component';
import { Reports1Component } from './reports1/reports1.component';
import { MachineReportComponent } from './machine-report.component';

@NgModule({
  declarations: [ReportsComponent, Reports1Component, MachineReportComponent],
  imports: [CommonModule, FormsModule, ReportsRoutingModule, RouterModule, ReactiveFormsModule]
})
export class ReportsModule {}
