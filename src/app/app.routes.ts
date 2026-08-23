import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./paginas/inicio/inicio.component')
      .then((modulo) => modulo.InicioComponent),
  },
  { path: '**', redirectTo: '' },
];
