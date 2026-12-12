import { ComponentFixture, TestBed } from '@angular/core/testing';

import { BillcreateComponent } from './billcreate.component';

describe('BillcreateComponent', () => {
  let component: BillcreateComponent;
  let fixture: ComponentFixture<BillcreateComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [BillcreateComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(BillcreateComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
