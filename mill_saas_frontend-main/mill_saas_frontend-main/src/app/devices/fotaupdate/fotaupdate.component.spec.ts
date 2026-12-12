import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FotaupdateComponent } from './fotaupdate.component';

describe('FotaupdateComponent', () => {
  let component: FotaupdateComponent;
  let fixture: ComponentFixture<FotaupdateComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [FotaupdateComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(FotaupdateComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
