import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DevicecreateComponent } from './devicecreate.component';

describe('DevicecreateComponent', () => {
  let component: DevicecreateComponent;
  let fixture: ComponentFixture<DevicecreateComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [DevicecreateComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DevicecreateComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
