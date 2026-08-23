import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { LinhaSptrans } from '../../services/olhovivo/olhovivo.service';
import { InicioComponent } from './inicio.component';

describe('InicioComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InicioComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  it('should create the page', () => {
    const fixture = TestBed.createComponent(InicioComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render the map and search controls', () => {
    const fixture = TestBed.createComponent(InicioComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.map')).toBeTruthy();
    expect(compiled.querySelector('input[aria-label="Pesquisar linhas"]')).toBeTruthy();
  });

  it('should display sentido 1 from the main to the secondary terminal', () => {
    const component = TestBed.createComponent(InicioComponent).componentInstance;
    const linha = { sl: 1, tp: 'Terminal Principal', ts: 'Terminal Secundário' } as LinhaSptrans;

    expect(component.origemLinha(linha)).toBe('Terminal Principal');
    expect(component.destinoLinha(linha)).toBe('Terminal Secundário');
  });

  it('should display sentido 2 from the secondary to the main terminal', () => {
    const component = TestBed.createComponent(InicioComponent).componentInstance;
    const linha = { sl: 2, tp: 'Terminal Principal', ts: 'Terminal Secundário' } as LinhaSptrans;

    expect(component.origemLinha(linha)).toBe('Terminal Secundário');
    expect(component.destinoLinha(linha)).toBe('Terminal Principal');
  });
});
