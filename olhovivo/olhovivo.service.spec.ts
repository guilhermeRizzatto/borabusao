import { TestBed } from '@angular/core/testing';

import { OlhovivoService } from './olhovivo.service';

describe('OlhovivoService', () => {
  let service: OlhovivoService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(OlhovivoService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
