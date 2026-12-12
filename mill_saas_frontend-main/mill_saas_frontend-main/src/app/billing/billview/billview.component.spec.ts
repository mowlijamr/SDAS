import { ComponentFixture, TestBed } from '@angular/core/testing';

import { BillviewComponent } from './billview.component';

describe('BillviewComponent', () => {
  let component: BillviewComponent;
  let fixture: ComponentFixture<BillviewComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [BillviewComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(BillviewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
