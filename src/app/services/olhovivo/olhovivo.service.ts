import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';

export interface LinhaSptrans {
  id: number;
  circular: boolean;
  letreiro: string;
  sentido: number;
  letreiroSecundario: number;
  terminalPrincipal: string;
  terminalSecundario: string;
  area: string;
}

export interface VeiculoSptrans {
  p: string;
  a: boolean;
  ta: string;
  py: number;
  px: number;
}

export interface PosicaoSptrans {
  hr: string;
  vs: VeiculoSptrans[];
}

export interface HorarioProgramado {
  horario: string;
  veiculoAcessivel: boolean;
}

export interface PartidasLinha {
  tipoDia: number;
  faixaHoraria: number;
  totalPartidas: number;
  horariosProgramados: HorarioProgramado[];
}

export interface DetalhesLinhaItinerarios {
  codigoLinha: string;
  codigo: string;
  nomeLinha: string;
  area: number;
  consorcio: string;
  empresa: string;
  letreiroIda: string;
  letreiroVolta: string;
  partidasIda: PartidasLinha[];
  partidasVolta: PartidasLinha[];
}

@Injectable({ providedIn: 'root' })
export class OlhovivoService {
  private readonly baseUrl = 'http://192.168.15.179:8080/api/sptrans';

  constructor(private readonly http: HttpClient) {}

  buscarLinhas(termo: string) {
    const params = new HttpParams().set('termo', termo.trim());
    return this.http.get<LinhaSptrans[]>(`${this.baseUrl}/linhas`, { params });
  }

  buscarPosicoes(codigoLinha: number) {
    return this.http.get<PosicaoSptrans>(`${this.baseUrl}/linhas/${codigoLinha}/posicoes`);
  }

  buscarDetalhesLinha(letreiro: string) {
    const params = new HttpParams().set('letreiro', letreiro);
    return this.http.get<DetalhesLinhaItinerarios>(`${this.baseUrl}/detalhes-linha`, { params });
  }
}
