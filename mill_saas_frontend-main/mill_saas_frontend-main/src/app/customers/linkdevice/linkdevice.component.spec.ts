import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LinkdeviceComponent } from './linkdevice.component';

describe('LinkdeviceComponent', () => {
  let component: LinkdeviceComponent;
  let fixture: ComponentFixture<LinkdeviceComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [LinkdeviceComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(LinkdeviceComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
