import { TestBed } from '@angular/core/testing';

import { SmartroutingService } from './smartrouting.service';

describe('SmartroutingService', () => {
  let service: SmartroutingService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(SmartroutingService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
