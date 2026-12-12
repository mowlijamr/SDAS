import { ComponentFixture, TestBed } from '@angular/core/testing';

import { RtmComponent } from './rtm.component';

describe('RtmComponent', () => {
  let component: RtmComponent;
  let fixture: ComponentFixture<RtmComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [RtmComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(RtmComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
