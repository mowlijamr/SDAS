import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { RouterTestingModule } from '@angular/router/testing';
import { of } from 'rxjs';
import { ReportsComponent } from './reports.component';
import { DEMO_REPORT_MACHINES, ReportService } from '../reports.service';

describe('ReportsComponent', () => {
  let component: ReportsComponent;
  let fixture: ComponentFixture<ReportsComponent>;
  let reportService: jasmine.SpyObj<ReportService>;

  beforeEach(async () => {
    reportService = jasmine.createSpyObj<ReportService>('ReportService', ['fetchReportMachines']);
    await TestBed.configureTestingModule({
      imports: [CommonModule, RouterTestingModule],
      declarations: [ReportsComponent],
      providers: [{ provide: ReportService, useValue: reportService }]
    })
    .compileComponents();

    fixture = TestBed.createComponent(ReportsComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    reportService.fetchReportMachines.and.returnValue(of({
      status: true,
      data: { customerName: 'Customer', timeZone: 'Asia/Kolkata', role: 'admin', machines: [] }
    }));
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('shows clearly labeled demo machines only when the backend returns no machines', () => {
    reportService.fetchReportMachines.and.returnValue(of({
      status: true,
      data: { customerName: 'Customer', timeZone: 'Asia/Kolkata', role: 'admin', machines: [] }
    }));
    fixture.detectChanges();

    expect(component.showingDemoMachines).toBeTrue();
    expect(component.machines).toEqual(DEMO_REPORT_MACHINES);
    expect(fixture.nativeElement.textContent).toContain('Demo machines for UI testing only.');
  });

  it('uses backend machines instead of demo entries when available', () => {
    const machine = {
      machineId: 'MC10001',
      machineName: 'Actual machine',
      location: 'Factory A',
      unit: 'kg',
      availableFrom: null,
      availableTo: null
    };
    reportService.fetchReportMachines.and.returnValue(of({
      status: true,
      data: { customerName: 'Customer', timeZone: 'Asia/Kolkata', role: 'worker', machines: [machine] }
    }));
    fixture.detectChanges();

    expect(component.showingDemoMachines).toBeFalse();
    expect(component.machines).toEqual([machine]);
    expect(fixture.nativeElement.textContent).toContain('Factory A');
    expect(fixture.nativeElement.textContent).not.toContain('DEMO ONLY');
  });
});
