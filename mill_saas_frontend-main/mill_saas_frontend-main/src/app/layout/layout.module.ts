import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ShellComponent } from './shell.component';
import { HeaderComponent } from './header/header.component';
import { SidebarComponent } from './sidebar/sidebar.component';
import { SharedModule } from '../shared/shared.module';

@NgModule({
  declarations: [ShellComponent, HeaderComponent, SidebarComponent],
  imports: [CommonModule, SharedModule, RouterModule],
  exports: [ShellComponent, HeaderComponent, SidebarComponent]
})
export class LayoutModule {}
