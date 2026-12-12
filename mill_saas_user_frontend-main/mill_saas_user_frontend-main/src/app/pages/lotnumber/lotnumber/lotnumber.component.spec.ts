import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LotnumberComponent } from './lotnumber.component';

describe('LotnumberComponent', () => {
  let component: LotnumberComponent;
  let fixture: ComponentFixture<LotnumberComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [LotnumberComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(LotnumberComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
