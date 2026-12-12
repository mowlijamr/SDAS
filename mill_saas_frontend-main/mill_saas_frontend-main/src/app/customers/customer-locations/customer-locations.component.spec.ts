import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CustomerLocationsComponent } from './customer-locations.component';

describe('CustomerLocationsComponent', () => {
  let component: CustomerLocationsComponent;
  let fixture: ComponentFixture<CustomerLocationsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [CustomerLocationsComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CustomerLocationsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
