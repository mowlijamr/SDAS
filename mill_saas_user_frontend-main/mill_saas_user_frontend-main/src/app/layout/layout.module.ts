import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ReactiveFormsModule } from '@angular/forms';

import { SharedModule } from '../shared/shared.module';
import { HeaderComponent } from './header/header.component';
import { SidebarComponent } from './sidebar/sidebar.component';
import { FooterComponent } from './footer/footer.component';
import { ShellComponent } from './shell/shell.component';

@NgModule({
  declarations: [HeaderComponent, SidebarComponent, FooterComponent, ShellComponent],
  imports: [CommonModule, SharedModule, RouterModule, ReactiveFormsModule],
  exports: [ShellComponent]
})
export class LayoutModule {}
