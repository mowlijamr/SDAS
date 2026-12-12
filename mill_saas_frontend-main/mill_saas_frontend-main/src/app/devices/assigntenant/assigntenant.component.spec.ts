import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AssigntenantComponent } from './assigntenant.component';

describe('AssigntenantComponent', () => {
  let component: AssigntenantComponent;
  let fixture: ComponentFixture<AssigntenantComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [AssigntenantComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(AssigntenantComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
