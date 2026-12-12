import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth/auth.service';

@Component({
  selector: 'app-header',
  standalone: false,
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss'
})
export class HeaderComponent {
  username = localStorage.getItem('name');
  constructor(private router: Router, private service: AuthService) {}

  toggleSidebar() {
    const el = document.querySelector('app-sidebar') as HTMLElement;
    if (el) el.classList.toggle('show');
  }

  onLogout() {
    this.service.logout();
  }
}
