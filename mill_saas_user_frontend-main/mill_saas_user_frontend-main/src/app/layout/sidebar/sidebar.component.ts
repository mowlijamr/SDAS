import { Component } from '@angular/core';
import { AuthService } from '../../sevices/auth/auth.service';

interface NavItem {
  label: string;
  icon: string; // Font Awesome class
  link: string;
  exact?: boolean;
}

@Component({
  selector: 'app-sidebar',
  standalone: false,
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss'
})
export class SidebarComponent {
  constructor(private service: AuthService) {}

  brand = {
    title: 'SDAS'
  };

  nav: NavItem[] = [
    { label: 'Dashboard', icon: 'fa-table-cells-large', link: '/app/dashboard', exact: true },
    { label: 'Machines', icon: 'fa-scale-balanced', link: '/app/machines' },
    { label: 'RTM', icon: 'fa-display', link: '/app/rtm' },
    { label: 'Reports', icon: 'fa-chart-bar', link: '/app/reports' },
    { label: 'Lot Numbers', icon: 'fa-hashtag', link: '/app/lotnumber' }
  ];

  signOut() {
    this.service.logout();
  }
}
