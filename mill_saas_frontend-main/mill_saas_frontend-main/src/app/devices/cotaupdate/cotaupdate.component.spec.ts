import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CotaupdateComponent } from './cotaupdate.component';

describe('CotaupdateComponent', () => {
  let component: CotaupdateComponent;
  let fixture: ComponentFixture<CotaupdateComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [CotaupdateComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CotaupdateComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
