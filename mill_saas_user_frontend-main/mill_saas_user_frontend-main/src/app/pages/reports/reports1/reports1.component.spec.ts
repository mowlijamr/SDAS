import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Reports1Component } from './reports1.component';

describe('Reports1Component', () => {
  let component: Reports1Component;
  let fixture: ComponentFixture<Reports1Component>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [Reports1Component]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Reports1Component);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
