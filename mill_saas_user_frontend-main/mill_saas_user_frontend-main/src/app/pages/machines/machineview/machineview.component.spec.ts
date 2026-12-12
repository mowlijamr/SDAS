import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MachineviewComponent } from './machineview.component';

describe('MachineviewComponent', () => {
  let component: MachineviewComponent;
  let fixture: ComponentFixture<MachineviewComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [MachineviewComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(MachineviewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
