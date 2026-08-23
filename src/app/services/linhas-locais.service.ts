import { Injectable } from '@angular/core';
import { LinhaSptrans } from './olhovivo/olhovivo.service';

type ColecaoLocal = 'recentes' | 'favoritas' | 'ativas';

@Injectable({ providedIn: 'root' })
export class LinhasLocaisService {
  private readonly prefixo = 'borabusao.linhas.';

  listar(colecao: ColecaoLocal): LinhaSptrans[] {
    try {
      const linhas = JSON.parse(localStorage.getItem(this.prefixo + colecao) ?? '[]') as LinhaSptrans[];
      return linhas.filter((linha) => Number.isInteger(linha.id));
    } catch {
      return [];
    }
  }

  contem(colecao: ColecaoLocal, codigoLinha: number): boolean {
    return this.listar(colecao).some((linha) => linha.id === codigoLinha);
  }

  adicionarRecente(linha: LinhaSptrans): void {
    const recentes = [linha, ...this.listar('recentes').filter((item) => item.id !== linha.id)].slice(0, 10);
    this.salvar('recentes', recentes);
  }

  alternar(colecao: Exclude<ColecaoLocal, 'recentes'>, linha: LinhaSptrans): boolean {
    const linhas = this.listar(colecao);
    const existe = linhas.some((item) => item.id === linha.id);
    this.salvar(colecao, existe ? linhas.filter((item) => item.id !== linha.id) : [linha, ...linhas]);
    return !existe;
  }

  private salvar(colecao: ColecaoLocal, linhas: LinhaSptrans[]): void {
    localStorage.setItem(this.prefixo + colecao, JSON.stringify(linhas));
  }
}
