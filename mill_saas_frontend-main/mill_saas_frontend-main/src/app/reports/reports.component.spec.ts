import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { HTTP_INTERCEPTORS } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { RouterTestingModule } from '@angular/router/testing';
import { ReportsComponent } from './reports.component';
import { AuthinterceptorService } from '../services/interceptor/authinterceptor.service';
import { environment } from '../../environments/environments';

describe('ReportsComponent', () => {
  let fixture: ComponentFixture<ReportsComponent>;
  let component: ReportsComponent;
  let httpMock: HttpTestingController;
  const baseUrl = environment.baseURL;

  beforeEach(async () => {
    localStorage.setItem('token', 'test-admin-jwt');

    await TestBed.configureTestingModule({
      declarations: [ReportsComponent],
      imports: [FormsModule, RouterTestingModule],
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        {
          provide: HTTP_INTERCEPTORS,
          useClass: AuthinterceptorService,
          multi: true
        }
      ]
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReportsComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.removeItem('token');
  });

  function initWithCustomers(customers = [{ _id: '650000000000000000000001', companyName: 'SDAS Demo Customer' }]) {
    fixture.detectChanges();
    const req = httpMock.expectOne(`${baseUrl}/cust/list/all`);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('x-access-token')).toBe('test-admin-jwt');
    req.flush({ status: true, data: customers });
    fixture.detectChanges();
  }

  it('loads customer machines and stops loading spinner on success', () => {
    initWithCustomers();

    const select: HTMLSelectElement = fixture.nativeElement.querySelector('#reportCustomer');
    expect(select.options[1].textContent).toContain('SDAS Demo Customer');

    component.onCustomerChange('650000000000000000000001');
    fixture.detectChanges();
    expect(component.loadingMachines).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('Loading customer machines');

    const machineReq = httpMock.expectOne(
      `${baseUrl}/machines/reports/admin/machines?customerId=650000000000000000000001`
    );
    expect(machineReq.request.method).toBe('GET');
    expect(machineReq.request.headers.get('x-access-token')).toBe('test-admin-jwt');
    machineReq.flush({
      status: true,
      data: {
        customerName: 'SDAS Demo Customer',
        timeZone: 'Asia/Kolkata',
        role: 'admin',
        machines: [
          {
            machineId: 'MC00001',
            machineName: 'Roller Mill 1',
            location: 'Floor A',
            unit: 'kg',
            availableFrom: '2026-12-01T00:00:00.000Z',
            availableTo: '2026-12-02T00:00:00.000Z'
          }
        ]
      }
    });
    fixture.detectChanges();

    expect(component.loadingMachines).toBeFalse();
    expect(component.machines.length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Roller Mill 1');
  });

  it('shows empty-state message when selected customer has no machines', () => {
    initWithCustomers();

    component.onCustomerChange('650000000000000000000001');
    const machineReq = httpMock.expectOne(
      `${baseUrl}/machines/reports/admin/machines?customerId=650000000000000000000001`
    );
    machineReq.flush({
      status: true,
      data: {
        customerName: 'SDAS Demo Customer',
        timeZone: 'Asia/Kolkata',
        role: 'admin',
        machines: []
      }
    });
    fixture.detectChanges();

    expect(component.loadingMachines).toBeFalse();
    expect(component.message).toBe('No machines are registered to this customer.');
    expect(fixture.nativeElement.textContent).toContain('No machines are registered to this customer.');
  });

  it('stops spinner and displays error message when machine API fails', () => {
    initWithCustomers();

    component.onCustomerChange('650000000000000000000001');
    const machineReq = httpMock.expectOne(
      `${baseUrl}/machines/reports/admin/machines?customerId=650000000000000000000001`
    );
    machineReq.flush({ status: false, message: 'Customer was not found.' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(component.loadingMachines).toBeFalse();
    expect(component.error).toBe('Customer was not found.');
    expect(fixture.nativeElement.textContent).not.toContain('No machines are registered to this customer.');
  });

  it('reloads machines when switching customers and generates daily, monthly, custom reports and PDF', () => {
    initWithCustomers([
      { _id: '650000000000000000000001', companyName: 'SDAS Demo Customer' },
      { _id: '650000000000000000000002', companyName: 'Second Customer' }
    ]);

    component.onCustomerChange('650000000000000000000001');
    httpMock
      .expectOne(`${baseUrl}/machines/reports/admin/machines?customerId=650000000000000000000001`)
      .flush({
        status: true,
        data: {
          customerName: 'SDAS Demo Customer',
          timeZone: 'Asia/Kolkata',
          role: 'admin',
          machines: [
            { machineId: 'MC00001', machineName: 'Mill 1', location: null, unit: 'kg', availableFrom: null, availableTo: null }
          ]
        }
      });

    component.onCustomerChange('650000000000000000000002');
    httpMock
      .expectOne(`${baseUrl}/machines/reports/admin/machines?customerId=650000000000000000000002`)
      .flush({
        status: true,
        data: {
          customerName: 'Second Customer',
          timeZone: 'Asia/Kolkata',
          role: 'admin',
          machines: [
            { machineId: 'MC00002', machineName: 'Mill 2', location: 'Plant 2', unit: 'kg', availableFrom: null, availableTo: null }
          ]
        }
      });
    fixture.detectChanges();

    expect(component.machines.map((m) => m.machineId)).toEqual(['MC00002']);

    component.toggleMachine('MC00002', true);

    // Daily
    component.selectedPeriod = 'day';
    component.selectedDate = '2026-12-02';
    component.generateReport();
    const dailyReq = httpMock.expectOne((r) =>
      r.url === `${baseUrl}/machines/reports/admin/data` &&
      r.params.get('period') === 'day' &&
      r.params.get('machineId') === 'MC00002'
    );
    dailyReq.flush({
      status: true,
      data: {
        customerName: 'Second Customer',
        role: 'admin',
        timeZone: 'Asia/Kolkata',
        period: 'day',
        from: '2026-12-01T18:30:00.000Z',
        to: '2026-12-02T18:29:59.999Z',
        generatedAt: '2026-12-02T12:00:00.000Z',
        machines: []
      }
    });

    // Monthly
    component.selectedPeriod = 'month';
    component.selectedMonth = 12;
    component.selectedYear = 2026;
    component.generateReport();
    const monthlyReq = httpMock.expectOne((r) =>
      r.url === `${baseUrl}/machines/reports/admin/data` &&
      r.params.get('period') === 'month' &&
      r.params.get('month') === '12'
    );
    monthlyReq.flush({
      status: true,
      data: {
        customerName: 'Second Customer',
        role: 'admin',
        timeZone: 'Asia/Kolkata',
        period: 'month',
        from: '2026-11-30T18:30:00.000Z',
        to: '2026-12-31T18:29:59.999Z',
        generatedAt: '2026-12-02T12:00:00.000Z',
        machines: []
      }
    });

    // Custom
    component.selectedPeriod = 'custom';
    component.fromDate = '2026-12-01';
    component.fromTime = '08:00';
    component.toDate = '2026-12-02';
    component.toTime = '18:00';
    component.generateReport();
    const customReq = httpMock.expectOne((r) =>
      r.url === `${baseUrl}/machines/reports/admin/data` &&
      r.params.get('period') === 'custom' &&
      r.params.get('fromDate') === '2026-12-01'
    );
    customReq.flush({
      status: true,
      data: {
        customerName: 'Second Customer',
        role: 'admin',
        timeZone: 'Asia/Kolkata',
        period: 'custom',
        from: '2026-12-01T02:30:00.000Z',
        to: '2026-12-02T12:30:59.999Z',
        generatedAt: '2026-12-02T12:00:00.000Z',
        machines: []
      }
    });

    // PDF preview
    component.previewPdf();
    const pdfReq = httpMock.expectOne((r) =>
      r.url === `${baseUrl}/machines/reports/admin/pdf` &&
      r.params.get('period') === 'custom'
    );
    pdfReq.flush(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
    expect(component.loadingPdf).toBeFalse();
    expect(component.previewUrl).toBeTruthy();
  });

  it('stops spinner when 401 token refresh fails', () => {
    initWithCustomers();

    component.onCustomerChange('650000000000000000000001');
    const machineReq = httpMock.expectOne(
      `${baseUrl}/machines/reports/admin/machines?customerId=650000000000000000000001`
    );
    machineReq.flush({ status: false, message: 'Invalid Token' }, { status: 401, statusText: 'Unauthorized' });

    const refreshReq = httpMock.expectOne(`${baseUrl}/admin/refresh`);
    refreshReq.flush({ message: 'Missing refresh token' }, { status: 400, statusText: 'Bad Request' });

    const logoutReq = httpMock.expectOne(`${baseUrl}/admin/logout`);
    logoutReq.flush({ status: true });
    fixture.detectChanges();

    expect(component.loadingMachines).toBeFalse();
    expect(component.error).toBeTruthy();
  });
});
