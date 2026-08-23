import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { OlhovivoService } from './olhovivo.service';

describe('OlhovivoService', () => {
  let service: OlhovivoService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(OlhovivoService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
