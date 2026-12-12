import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CustomerMachinesComponent } from './customer-machines.component';

describe('CustomerMachinesComponent', () => {
  let component: CustomerMachinesComponent;
  let fixture: ComponentFixture<CustomerMachinesComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [CustomerMachinesComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CustomerMachinesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
