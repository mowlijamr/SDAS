import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CustomerDevicesComponent } from './customer-devices.component';

describe('CustomerDevicesComponent', () => {
  let component: CustomerDevicesComponent;
  let fixture: ComponentFixture<CustomerDevicesComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [CustomerDevicesComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CustomerDevicesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
