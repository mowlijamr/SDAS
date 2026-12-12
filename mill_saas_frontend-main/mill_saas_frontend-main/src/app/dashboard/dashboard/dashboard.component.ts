import { Component } from '@angular/core';
import { CommonapiService } from '../../services/commonapi/commonapi.service';
import { AlertService } from '../../services/alert/alert.service';

type Stat = { label: string; value: string | number; icon?: string };
type Customer = { companyName: string; email: string; devicesCount: number; status: 'Active' | 'Suspended' };
type Device = { id: string; customerName: string; location: string; online: boolean; status: 'Created' | 'Provisioned' };

@Component({
  selector: 'app-dashboard',
  standalone: false,
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss'
})
export class DashboardComponent {
  stats: Stat[] = [{ label: 'Total Customers', value: 0, icon: 'fa-users' }, { label: 'Devices Online', value: '0', icon: 'fa-microchip' }, { label: 'Pending Invoices for Payments', value: 0, icon: 'fa-file-invoice' }, { label: 'Monthly Revenue', value: '0', icon: 'fa-sack-dollar' }];

  recentCustomers: Customer[] = [];

  recentDevices: Device[] = [  ];

  constructor(public service: CommonapiService, public alert: AlertService) {}
  ngOnInit() {
    this.getInfo();
  }

  getInfo() {
    this.service.fetchData({}, 'admin', 'dashboardinfo').subscribe({
      next: (res: any) => {
        this.stats[0].value = res.totalCustomers || 0;
        this.stats[1].value = res.devicesOnline  || 0;
        this.stats[2].value = res.pendingInvoices || 0;
        this.stats[3].value = res.monthlyRevenue || 0;
        this.recentCustomers = res.recentCustomers
        this.recentDevices = res.recentDevices


      },
      error: err => {
          this.alert.error(err?.message );
      }
    });
  }
}
