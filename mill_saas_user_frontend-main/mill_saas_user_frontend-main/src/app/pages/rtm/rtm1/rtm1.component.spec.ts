import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Rtm1Component } from './rtm1.component';

describe('Rtm1Component', () => {
  let component: Rtm1Component;
  let fixture: ComponentFixture<Rtm1Component>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [Rtm1Component]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Rtm1Component);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
