import { TestBed } from '@angular/core/testing';

import { GeodataAnalysisService } from './geodata-analysis.service';

describe('GeodataAnalysisService', () => {
  let service: GeodataAnalysisService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(GeodataAnalysisService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
