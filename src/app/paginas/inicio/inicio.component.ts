import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  mynaArrowRight,
  mynaCalendar,
  mynaHeart,
  mynaLayersThree,
  mynaMinus,
  mynaMoon,
  mynaPlus,
  mynaRefreshAlt,
  mynaSearch,
  mynaSun,
  mynaX,
} from '@ng-icons/mynaui/outline';
import {
  mynaClockCircleSolid,
  mynaEyeSolid,
  mynaHeartSolid,
  mynaLocationSelectedSolid,
  mynaMapSolid,
  mynaNavigationSolid,
} from '@ng-icons/mynaui/solid';
import * as L from 'leaflet';
import { finalize, Subscription } from 'rxjs';
import { LinhasLocaisService } from '../../services/linhas-locais.service';
import { GtfsLocalService, ParadaGtfs, SentidoGtfs } from '../../services/gtfs-local.service';
import {
  DetalhesLinhaItinerarios,
  HorarioProgramado,
  LinhaSptrans,
  OlhovivoService,
  PartidasLinha,
} from '../../services/olhovivo/olhovivo.service';

type ListaAberta = 'busca' | 'recentes' | 'favoritas' | 'ativas' | null;
type ModoMapa = 'claro' | 'escuro';
type ProvedorMapa = 'osm' | 'carto' | 'topo';
type SentidoHorario = 'ida' | 'volta';
type DestaqueHorario = 'anterior' | 'proximo' | null;

interface ConfiguracaoProvedor {
  id: ProvedorMapa;
  nome: string;
  descricao: string;
  modos: ModoMapa[];
}

interface JanelaPartidasLinha {
  anterior?: string;
  proxima?: string;
  carregando: boolean;
}

interface ItinerarioRenderizado {
  camada: L.LayerGroup;
  camadaSetas: L.LayerGroup;
  camadaParadas: L.LayerGroup;
  linha: LinhaSptrans;
  coordenadas: Array<[number, number]>;
}

@Component({
  selector: 'app-inicio',
  imports: [FormsModule, NgIcon],
  providers: [provideIcons({
    mynaArrowRight, mynaCalendar, mynaClockCircleSolid, mynaEyeSolid, mynaHeart,
    mynaHeartSolid, mynaLayersThree, mynaLocationSelectedSolid, mynaMapSolid,
    mynaMinus, mynaMoon, mynaNavigationSolid, mynaPlus, mynaRefreshAlt,
    mynaSearch, mynaSun, mynaX,
  })],
  templateUrl: './inicio.component.html',
  styleUrl: './inicio.component.css',
})
export class InicioComponent implements AfterViewInit, OnDestroy {
  @ViewChild('mapa') private mapaElemento!: ElementRef<HTMLElement>;

  termoBusca = '';
  linhasExibidas: LinhaSptrans[] = [];
  listaAberta: ListaAberta = null;
  carregando = false;
  mensagem = '';
  painelMapaAberto = false;
  exibirPontosParada = true;
  detalhesLinha?: DetalhesLinhaItinerarios;
  carregandoHorarios = false;
  mensagemHorarios = '';
  tipoDiaSelecionado = 0;
  sentidoHorario: SentidoHorario = 'ida';
  modoMapa: ModoMapa = 'claro';
  provedorMapa: ProvedorMapa = 'carto';
  readonly provedoresMapa: ConfiguracaoProvedor[] = [
    { id: 'carto', nome: 'CARTO', descricao: 'Minimalista', modos: ['claro', 'escuro'] },
    { id: 'osm', nome: 'OpenStreetMap', descricao: 'Mapa urbano', modos: ['claro'] },
    { id: 'topo', nome: 'OpenTopoMap', descricao: 'Mapa topográfico', modos: ['claro'] },
  ];

  private mapa?: L.Map;
  private camadaBase?: L.TileLayer;
  private readonly camadaVeiculos = L.layerGroup();
  private readonly camadaItinerario = L.layerGroup();
  private readonly itinerariosPorLinha = new Map<number, ItinerarioRenderizado>();
  private readonly marcadoresVeiculos = new Map<number, Map<string, L.Marker>>();
  private readonly animacoesMarcadores = new Map<L.Marker, number>();
  private marcadorLocalizacao?: L.Marker;
  private readonly centroSaoPaulo: L.LatLngExpression = [-23.4862, -46.7237];
  private readonly chavePreferenciasMapa = 'borabusao.mapa.preferencias';
  private temporizadorAtualizacao?: ReturnType<typeof setInterval>;
  private requisicaoHorarios?: Subscription;
  private readonly requisicoesJanelas = new Subscription();
  private readonly janelasPorLinha = new Map<number, JanelaPartidasLinha>();
  private readonly detalhesPorLinha = new Map<number, DetalhesLinhaItinerarios>();

  constructor(
    private readonly olhovivo: OlhovivoService,
    private readonly gtfs: GtfsLocalService,
    public readonly locais: LinhasLocaisService,
  ) {}

  ngAfterViewInit(): void {
    this.carregarPreferenciasMapa();
    this.mapa = L.map(this.mapaElemento.nativeElement, {
      center: this.centroSaoPaulo,
      zoom: 15,
      zoomControl: false,
      attributionControl: true,
    });

    this.aplicarCamadaBase();
    this.mapa.on('locationfound', (evento: L.LocationEvent) => this.mostrarLocalizacao(evento));
    this.mapa.on('zoomend', () => this.atualizarVisibilidadeSetas());

    this.camadaVeiculos.addTo(this.mapa);
    this.camadaItinerario.addTo(this.mapa);
    this.configurarAtualizacaoAutomatica();
  }

  ngOnDestroy(): void {
    this.requisicaoHorarios?.unsubscribe();
    this.requisicoesJanelas.unsubscribe();
    this.limparTemporizadorAtualizacao();
    this.limparMarcadoresVeiculos();
    this.mapa?.remove();
  }

  buscar(): void {
    const termo = this.termoBusca.trim();
    if (!termo) return;

    this.carregando = true;
    this.mensagem = '';
    this.olhovivo.buscarLinhas(termo).pipe(finalize(() => this.carregando = false)).subscribe({
      next: (linhas) => {
        this.linhasExibidas = linhas;
        this.carregarJanelasLinhas(linhas);
        this.listaAberta = 'busca';
        this.mensagem = linhas.length ? '' : 'Nenhuma linha encontrada.';
      },
      error: () => {
        this.linhasExibidas = [];
        this.listaAberta = 'busca';
        this.mensagem = 'Não foi possível buscar as linhas agora.';
      },
    });
  }

  abrirLista(tipo: Exclude<ListaAberta, 'busca' | null>): void {
    this.listaAberta = tipo;
    this.linhasExibidas = this.locais.listar(tipo);
    this.carregarJanelasLinhas(this.linhasExibidas);
    this.mensagem = this.linhasExibidas.length ? '' : this.rotuloVazio(tipo);
  }

  fecharLista(): void {
    this.listaAberta = null;
    this.mensagem = '';
  }

  selecionarLinha(linha: LinhaSptrans): void {
    this.locais.adicionarRecente(linha);
    this.termoBusca = this.letreiroCompleto(linha);
  }

  alternarFavorita(evento: Event, linha: LinhaSptrans): void {
    evento.stopPropagation();
    this.locais.alternar('favoritas', linha);
    if (this.listaAberta === 'favoritas') this.abrirLista('favoritas');
  }

  exibirTempoReal(evento: Event, linha: LinhaSptrans): void {
    evento.stopPropagation();
    this.selecionarLinha(linha);
    if (!this.locais.contem('ativas', linha.id)) this.locais.alternar('ativas', linha);
    this.carregarItinerario(linha);
    this.carregarPosicoes(linha, true, false);
  }

  exibirItinerario(evento: Event, linha: LinhaSptrans): void {
    evento.stopPropagation();
    this.selecionarLinha(linha);
    this.carregarItinerario(linha);
  }

  exibirHorarios(evento: Event, linha: LinhaSptrans): void {
    evento.stopPropagation();
    this.requisicaoHorarios?.unsubscribe();
    this.selecionarLinha(linha);
    this.listaAberta = null;
    this.detalhesLinha = undefined;
    this.mensagemHorarios = '';
    this.carregandoHorarios = true;
    this.tipoDiaSelecionado = this.tipoDiaAtual();
    this.sentidoHorario = linha.sentido === 2 ? 'volta' : 'ida';

    this.requisicaoHorarios = this.olhovivo.buscarDetalhesLinha(this.letreiroCompleto(linha))
      .pipe(finalize(() => this.carregandoHorarios = false))
      .subscribe({
        next: (detalhes) => this.detalhesLinha = detalhes,
        error: () => this.mensagemHorarios = 'Não foi possível carregar os horários desta linha.',
      });
  }

  fecharHorarios(): void {
    this.requisicaoHorarios?.unsubscribe();
    this.requisicaoHorarios = undefined;
    this.detalhesLinha = undefined;
    this.carregandoHorarios = false;
    this.mensagemHorarios = '';
  }

  selecionarTipoDia(tipoDia: number): void {
    this.tipoDiaSelecionado = tipoDia;
  }

  selecionarSentidoHorario(sentido: SentidoHorario): void {
    this.sentidoHorario = sentido;
  }

  partidasSelecionadas(): PartidasLinha[] {
    const detalhes = this.detalhesLinha;
    if (!detalhes) return [];
    const partidas = this.sentidoHorario === 'ida' ? detalhes.partidasIda : detalhes.partidasVolta;
    return partidas.filter((partida) => partida.tipoDia === this.tipoDiaSelecionado && partida.horariosProgramados.length);
  }

  horariosSelecionados(): HorarioProgramado[] {
    return this.partidasSelecionadas().flatMap((partida) => partida.horariosProgramados);
  }

  nomeSentidoHorario(sentido: SentidoHorario): string {
    if (!this.detalhesLinha) return '';
    return sentido === 'ida' ? this.detalhesLinha.letreiroIda : this.detalhesLinha.letreiroVolta;
  }

  destaqueHorario(partida: HorarioProgramado): DestaqueHorario {
    const { anterior, proximo } = this.janelaAtual();

    if (partida === proximo) return 'proximo';
    if (partida === anterior) return 'anterior';
    return null;
  }

  possuiJanelaAtual(): boolean {
    const janela = this.janelaAtual();
    return janela.anterior !== undefined || janela.proximo !== undefined;
  }

  horarioJanela(tipo: Exclude<DestaqueHorario, null>): string {
    return this.janelaAtual()[tipo]?.horario ?? '—';
  }

  janelaLinha(linha: LinhaSptrans): JanelaPartidasLinha | undefined {
    const detalhes = this.detalhesPorLinha.get(linha.id);
    if (detalhes) return this.criarJanelaLinha(linha, detalhes);
    return this.janelasPorLinha.get(linha.id);
  }

  atualizarAtivas(): void {
    const ativas = this.locais.listar('ativas');
    ativas.forEach((linha) => this.carregarPosicoes(linha, false));
  }

  zoom(delta: number): void {
    if (!this.mapa) return;
    delta > 0 ? this.mapa.zoomIn() : this.mapa.zoomOut();
  }

  localizar(): void {
    this.mapa?.locate({ setView: true, maxZoom: 17, enableHighAccuracy: true });
  }

  alternarPainelMapa(): void {
    this.painelMapaAberto = !this.painelMapaAberto;
  }

  alternarPontosParada(): void {
    this.exibirPontosParada = !this.exibirPontosParada;
    this.itinerariosPorLinha.forEach(({ camada, camadaParadas }) => {
      const paradasVisiveis = camada.hasLayer(camadaParadas);
      if (this.exibirPontosParada && !paradasVisiveis) camadaParadas.addTo(camada);
      if (!this.exibirPontosParada && paradasVisiveis) camada.removeLayer(camadaParadas);
    });
  }

  selecionarModoMapa(modo: ModoMapa): void {
    this.modoMapa = modo;
    if (!this.provedorCompativel(this.provedorMapa, modo)) this.provedorMapa = 'carto';
    this.salvarEAplicarPreferenciasMapa();
  }

  selecionarProvedorMapa(provedor: ProvedorMapa): void {
    this.provedorMapa = provedor;
    if (!this.provedorCompativel(provedor, this.modoMapa)) this.modoMapa = 'claro';
    this.salvarEAplicarPreferenciasMapa();
  }

  provedorCompativel(provedor: ProvedorMapa, modo: ModoMapa): boolean {
    return this.provedoresMapa.find((item) => item.id === provedor)?.modos.includes(modo) ?? false;
  }

  renderizarItinerario(coordenadas: Array<[number, number]>, linha: LinhaSptrans): L.LayerGroup | undefined {
    if (!this.mapa || coordenadas.length < 2) return undefined;

    const itinerarioAnterior = this.itinerariosPorLinha.get(linha.id);
    if (itinerarioAnterior) this.camadaItinerario.removeLayer(itinerarioAnterior.camada);

    const camadaDaLinha = L.layerGroup().addTo(this.camadaItinerario);
    const camadaSetas = L.layerGroup();
    const camadaParadas = L.layerGroup();
    if (this.exibirPontosParada) camadaParadas.addTo(camadaDaLinha);
    this.itinerariosPorLinha.set(linha.id, { camada: camadaDaLinha, camadaSetas, camadaParadas, linha, coordenadas });
    const itinerario = L.polyline(coordenadas, {
      color: this.corLinha(linha),
      weight: 9,
      opacity: 1,
    })
      .addTo(camadaDaLinha);
    this.atualizarSetasItinerarios();
    this.atualizarVisibilidadeSetas();
    this.mapa.fitBounds(itinerario.getBounds(), { padding: [35, 35] });
    return camadaDaLinha;
  }

  corLinha(linha: LinhaSptrans): string {
    const area = Number(linha.area);
    return this.coresPorArea[area] ?? '#657070';
  }

  origemLinha(linha: LinhaSptrans): string {
    return linha.sentido === 2 ? linha.terminalSecundario : linha.terminalPrincipal;
  }

  destinoLinha(linha: LinhaSptrans): string {
    return linha.sentido === 2 ? linha.terminalPrincipal : linha.terminalSecundario;
  }

  letreiroCompleto(linha: LinhaSptrans): string {
    return `${linha.letreiro}-${linha.letreiroSecundario}`;
  }

  tituloLista(): string {
    return ({ busca: 'Resultados', recentes: 'Linhas recentes', favoritas: 'Linhas favoritas', ativas: 'Linhas ativas' } as const)[this.listaAberta ?? 'busca'];
  }

  private carregarItinerario(linha: LinhaSptrans): void {
    this.carregando = true;
    this.mensagem = '';
    this.gtfs.buscarLinha(this.letreiroCompleto(linha)).pipe(finalize(() => this.carregando = false)).subscribe({
      next: (linhaGtfs) => {
        const sentido = this.selecionarSentidoGtfs(linhaGtfs.sentidos, linha);
        const paradasValidas = sentido?.paradas.filter((parada) =>
          Number.isFinite(parada.latitude) && Number.isFinite(parada.longitude),
        ) ?? [];
        const trajeto = sentido?.trajeto.filter((coordenada) =>
          Number.isFinite(coordenada[0]) && Number.isFinite(coordenada[1]),
        ) ?? [];

        if (trajeto.length < 2) {
          this.mensagem = 'Não há trajeto GTFS disponível para esta linha e sentido.';
          return;
        }

        const camadaDaLinha = this.renderizarItinerario(trajeto, linha);
        if (camadaDaLinha) {
          const camadaParadas = this.itinerariosPorLinha.get(linha.id)?.camadaParadas;
          if (camadaParadas) this.adicionarParadasItinerario(paradasValidas, linha, camadaParadas);
        }
      },
      error: () => this.mensagem = 'Esta linha ainda não está disponível no GTFS local.',
    });
  }

  private selecionarSentidoGtfs(sentidos: SentidoGtfs[], linha: LinhaSptrans): SentidoGtfs | undefined {
    const destinoEsperado = this.normalizarTexto(this.destinoLinha(linha));
    return sentidos.find((sentido) => {
      const destinoGtfs = this.normalizarTexto(sentido.destino);
      return destinoEsperado.includes(destinoGtfs) || destinoGtfs.includes(destinoEsperado);
    }) ?? sentidos.find((sentido) => sentido.sentidoGtfs === (linha.sentido === 2 ? 0 : 1)) ?? sentidos[0];
  }

  private normalizarTexto(texto: string): string {
    return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  }

  private adicionarParadasItinerario(
    paradas: ParadaGtfs[],
    linha: LinhaSptrans,
    camadaParadas: L.LayerGroup,
  ): void {
    paradas.forEach((parada) => {
      L.marker([parada.latitude, parada.longitude], {
        icon: L.divIcon({
          className: 'bus-stop-marker-icon',
          html: `<span class="bus-stop-marker" style="--stop-color: ${this.corLinha(linha)}">P</span>`,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
          popupAnchor: [0, -10],
        }),
      })
        .bindPopup(`<strong>${parada.nome}</strong>${parada.endereco ? `<br>${parada.endereco}` : ''}`)
        .addTo(camadaParadas);
    });
  }

  private atualizarSetasItinerarios(): void {
    this.itinerariosPorLinha.forEach((itinerario) => {
      itinerario.camadaSetas.clearLayers();
      this.adicionarSetasItinerario(itinerario);
    });
  }

  private atualizarVisibilidadeSetas(): void {
    if (!this.mapa) return;
    const exibirSetas = this.mapa.getZoom() >= 15;

    this.itinerariosPorLinha.forEach(({ camada, camadaSetas }) => {
      const setasVisiveis = camada.hasLayer(camadaSetas);
      if (exibirSetas && !setasVisiveis) camadaSetas.addTo(camada);
      if (!exibirSetas && setasVisiveis) camada.removeLayer(camadaSetas);
    });
  }

  private adicionarSetasItinerario(itinerario: ItinerarioRenderizado): void {
    const { coordenadas, linha, camadaSetas } = itinerario;
    const intervaloExclusivo = Math.max(1, Math.ceil((coordenadas.length - 1) / 20));
    const intervaloCompartilhado = Math.max(1, Math.ceil((coordenadas.length - 1) / 5));
    const outrosSentidos = [...this.itinerariosPorLinha.values()].filter((outro) =>
      outro.linha.id !== linha.id
      && this.letreiroCompleto(outro.linha) === this.letreiroCompleto(linha)
      && outro.linha.sentido !== linha.sentido,
    );
    const pontosOutrosSentidos = new Set(
      outrosSentidos.flatMap((outro) => outro.coordenadas.map((coordenada) => this.chaveCoordenada(coordenada))),
    );
    const menorId = Math.min(linha.id, ...outrosSentidos.map((outro) => outro.linha.id));

    let tipoAnterior: boolean | undefined;
    let pontosDesdeSeta = Number.POSITIVE_INFINITY;

    for (let indice = 0; indice < coordenadas.length - 1; indice++) {
      const inicio = coordenadas[indice];
      const fim = coordenadas[indice + 1];
      const trechoBidirecional = pontosOutrosSentidos.has(this.chaveCoordenada(inicio));
      const intervaloAtual = trechoBidirecional ? intervaloCompartilhado : intervaloExclusivo;
      if (tipoAnterior !== trechoBidirecional) pontosDesdeSeta = intervaloAtual;
      tipoAnterior = trechoBidirecional;

      if (pontosDesdeSeta < intervaloAtual) {
        pontosDesdeSeta++;
        continue;
      }
      pontosDesdeSeta = 0;
      if (trechoBidirecional && linha.id !== menorId) continue;

      const posicao: L.LatLngExpression = [
        (inicio[0] + fim[0]) / 2,
        (inicio[1] + fim[1]) / 2,
      ];
      const angulo = Math.atan2(-(fim[0] - inicio[0]), fim[1] - inicio[1]) * 180 / Math.PI;
      const classe = trechoBidirecional ? 'route-direction route-direction--double' : 'route-direction';
      const conteudo = trechoBidirecional
        ? '<i class="route-chevron route-chevron--back"></i><i class="route-chevron"></i>'
        : '<i class="route-chevron"></i>';
      const tamanho: L.PointExpression = trechoBidirecional ? [22, 10] : [12, 10];

      L.marker(posicao, {
        interactive: false,
        icon: L.divIcon({
          className: 'route-arrow-icon',
          html: `<span class="${classe}" style="transform: rotate(${angulo}deg)">${conteudo}</span>`,
          iconSize: tamanho,
          iconAnchor: trechoBidirecional ? [11, 5] : [6, 5],
        }),
      }).addTo(camadaSetas);
    }
  }

  private chaveCoordenada(coordenada: [number, number]): string {
    return `${coordenada[0].toFixed(5)},${coordenada[1].toFixed(5)}`;
  }

  private carregarPosicoes(linha: LinhaSptrans, limpar = true, ajustarMapa = true): void {
    this.carregando = true;
    this.olhovivo.buscarPosicoes(linha.id).pipe(finalize(() => this.carregando = false)).subscribe({
      next: (posicao) => {
        if (limpar) this.limparMarcadoresVeiculos();
        const marcadoresDaLinha = this.marcadoresVeiculos.get(linha.id) ?? new Map<string, L.Marker>();
        this.marcadoresVeiculos.set(linha.id, marcadoresDaLinha);
        const veiculosRecebidos = new Set<string>();

        const marcadores = posicao.vs
          .filter((veiculo) => Number.isFinite(veiculo.py) && Number.isFinite(veiculo.px))
          .map((veiculo) => {
            veiculosRecebidos.add(veiculo.p);
            const posicaoVeiculo: L.LatLngExpression = [veiculo.py, veiculo.px];
            const popup = `<strong>${linha.letreiro}-${linha.letreiroSecundario}</strong><br>Veículo ${veiculo.p}<br>Atualizado às ${veiculo.ta}`;
            let marcador = marcadoresDaLinha.get(veiculo.p);

            if (marcador) {
              this.moverMarcadorSuavemente(marcador, [veiculo.py, veiculo.px]);
              marcador.setPopupContent(popup);
            } else {
              marcador = L.marker(posicaoVeiculo, {
                icon: L.divIcon({
                  className: 'bus-marker-icon',
                  html: `<span class="bus-marker" style="--bus-color: ${this.corLinha(linha)}"></span>`,
                  iconSize: [24, 26],
                  iconAnchor: [12, 13],
                }),
              }).bindPopup(popup).addTo(this.camadaVeiculos);
              marcadoresDaLinha.set(veiculo.p, marcador);
            }

            return marcador;
          });

        marcadoresDaLinha.forEach((marcador, veiculo) => {
          if (veiculosRecebidos.has(veiculo)) return;
          this.cancelarAnimacaoMarcador(marcador);
          this.camadaVeiculos.removeLayer(marcador);
          marcadoresDaLinha.delete(veiculo);
        });

        if (limpar && ajustarMapa && marcadores.length && this.mapa) {
          this.mapa.fitBounds(L.featureGroup(marcadores).getBounds(), { padding: [45, 45], maxZoom: 17 });
        }
      },
      error: () => this.mensagem = 'Não foi possível carregar as posições desta linha.',
    });
  }

  private mostrarLocalizacao(evento: L.LocationEvent): void {
    if (!this.mapa) return;

    if (this.marcadorLocalizacao) {
      this.marcadorLocalizacao.setLatLng(evento.latlng);
      return;
    }

    this.marcadorLocalizacao = L.marker(evento.latlng, {
      interactive: false,
      zIndexOffset: 1000,
      icon: L.divIcon({
        className: 'user-location-icon',
        html: '<span class="user-location-marker"><i></i></span>',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      }),
    }).addTo(this.mapa);
  }

  private tipoDiaAtual(): number {
    const dia = new Date().getDay();
    return dia === 0 ? 2 : dia === 6 ? 1 : 0;
  }

  private horarioEmMinutos(horario: string): number {
    const [hora, minuto] = horario.split(':').map(Number);
    return hora * 60 + minuto;
  }

  private janelaAtual(): { anterior?: HorarioProgramado; proximo?: HorarioProgramado } {
    if (this.tipoDiaSelecionado !== this.tipoDiaAtual()) return {};

    const agora = new Date();
    const minutosAgora = agora.getHours() * 60 + agora.getMinutes();
    const partidasOrdenadas = this.horariosSelecionados()
      .map((item) => ({ item, minutos: this.horarioEmMinutos(item.horario) }))
      .sort((a, b) => a.minutos - b.minutos);
    const partidasAnteriores = partidasOrdenadas.filter((item) => item.minutos <= minutosAgora);

    return {
      anterior: partidasAnteriores[partidasAnteriores.length - 1]?.item,
      proximo: partidasOrdenadas.find((item) => item.minutos > minutosAgora)?.item,
    };
  }

  private carregarJanelasLinhas(linhas: LinhaSptrans[]): void {
    const linhasPendentes = linhas.filter((linha) => !this.janelasPorLinha.has(linha.id));
    const grupos = new Map<string, LinhaSptrans[]>();
    linhasPendentes.forEach((linha) => {
      const letreiro = this.letreiroCompleto(linha);
      grupos.set(letreiro, [...(grupos.get(letreiro) ?? []), linha]);
    });

    grupos.forEach((linhasDoLetreiro, letreiro) => {
      linhasDoLetreiro.forEach((linha) => this.janelasPorLinha.set(linha.id, { carregando: true }));

      const requisicao = this.olhovivo.buscarDetalhesLinha(letreiro).subscribe({
        next: (detalhes) => linhasDoLetreiro.forEach((linha) => {
          this.detalhesPorLinha.set(linha.id, detalhes);
          this.janelasPorLinha.set(linha.id, this.criarJanelaLinha(linha, detalhes));
        }),
        error: () => linhasDoLetreiro.forEach((linha) => {
          this.janelasPorLinha.set(linha.id, { carregando: false });
        }),
      });
      this.requisicoesJanelas.add(requisicao);
    });
  }

  private criarJanelaLinha(linha: LinhaSptrans, detalhes: DetalhesLinhaItinerarios): JanelaPartidasLinha {
    const partidas = linha.sentido === 2 ? detalhes.partidasVolta : detalhes.partidasIda;
    const horarios = partidas
      .filter((partida) => partida.tipoDia === this.tipoDiaAtual())
      .flatMap((partida) => partida.horariosProgramados)
      .map((partida) => ({ partida, minutos: this.horarioEmMinutos(partida.horario) }))
      .sort((a, b) => a.minutos - b.minutos);
    const agora = new Date();
    const minutosAgora = agora.getHours() * 60 + agora.getMinutes();
    const anteriores = horarios.filter((item) => item.minutos <= minutosAgora);

    return {
      anterior: anteriores[anteriores.length - 1]?.partida.horario,
      proxima: horarios.find((item) => item.minutos > minutosAgora)?.partida.horario,
      carregando: false,
    };
  }

  private aplicarCamadaBase(): void {
    if (!this.mapa) return;
    if (this.camadaBase) this.mapa.removeLayer(this.camadaBase);

    const configuracao = this.configuracaoCamadaBase();
    const opcoes: L.TileLayerOptions = {
      maxZoom: configuracao.maxZoom,
      attribution: configuracao.attribution,
    };
    if (configuracao.subdomains) opcoes.subdomains = configuracao.subdomains;

    this.camadaBase = L.tileLayer(configuracao.url, opcoes).addTo(this.mapa);
    this.camadaBase.bringToBack();
  }

  private configuracaoCamadaBase(): {
    url: string;
    maxZoom: number;
    subdomains?: string;
    attribution: string;
  } {
    const atribuicaoOsm = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

    if (this.provedorMapa === 'osm') {
      return {
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        maxZoom: 19,
        attribution: atribuicaoOsm,
      };
    }

    if (this.provedorMapa === 'topo') {
      return {
        url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
        maxZoom: 17,
        subdomains: 'abc',
        attribution: `${atribuicaoOsm}, &copy; <a href="https://opentopomap.org">OpenTopoMap</a>`,
      };
    }

    const estiloCarto = this.modoMapa === 'escuro' ? 'dark_all' : 'light_all';
    return {
      url: `https://{s}.basemaps.cartocdn.com/${estiloCarto}/{z}/{x}/{y}{r}.png`,
      maxZoom: 20,
      subdomains: 'abcd',
      attribution: `${atribuicaoOsm}, &copy; <a href="https://carto.com/attributions">CARTO</a>`,
    };
  }

  private carregarPreferenciasMapa(): void {
    try {
      const preferencias = JSON.parse(localStorage.getItem(this.chavePreferenciasMapa) ?? '{}');
      const modo = preferencias.modo as ModoMapa;
      const provedor = preferencias.provedor as ProvedorMapa;
      if (modo === 'claro' || modo === 'escuro') this.modoMapa = modo;
      if (this.provedoresMapa.some((item) => item.id === provedor)) this.provedorMapa = provedor;
      if (!this.provedorCompativel(this.provedorMapa, this.modoMapa)) {
        this.modoMapa = 'claro';
        this.provedorMapa = 'carto';
      }
    } catch {
      this.modoMapa = 'claro';
      this.provedorMapa = 'carto';
    }
  }

  private salvarEAplicarPreferenciasMapa(): void {
    localStorage.setItem(this.chavePreferenciasMapa, JSON.stringify({
      modo: this.modoMapa,
      provedor: this.provedorMapa,
    }));
    this.aplicarCamadaBase();
  }

  private configurarAtualizacaoAutomatica(): void {
    this.limparTemporizadorAtualizacao();
    this.temporizadorAtualizacao = setInterval(() => this.atualizarAtivas(), 15_000);
  }

  private limparTemporizadorAtualizacao(): void {
    if (this.temporizadorAtualizacao) clearInterval(this.temporizadorAtualizacao);
    this.temporizadorAtualizacao = undefined;
  }

  private limparMarcadoresVeiculos(): void {
    this.marcadoresVeiculos.forEach((marcadores) => {
      marcadores.forEach((marcador) => this.cancelarAnimacaoMarcador(marcador));
    });
    this.camadaVeiculos.clearLayers();
    this.marcadoresVeiculos.clear();
  }

  private readonly coresPorArea: Record<number, string> = {
    1: '#78be20',
    2: '#003da5',
    3: '#ffd100',
    4: '#da291c',
    5: '#00843d',
    6: '#00a3e0',
    7: '#861f41',
    8: '#ed8b00',
  };

  private moverMarcadorSuavemente(marcador: L.Marker, destino: [number, number]): void {
    this.cancelarAnimacaoMarcador(marcador);
    const origem = marcador.getLatLng();
    const inicio = performance.now();
    const duracao = 1000;

    const animar = (agora: number) => {
      const progresso = Math.min((agora - inicio) / duracao, 1);
      const suavizado = progresso * progresso * (3 - 2 * progresso);
      marcador.setLatLng([
        origem.lat + (destino[0] - origem.lat) * suavizado,
        origem.lng + (destino[1] - origem.lng) * suavizado,
      ]);

      if (progresso < 1) {
        this.animacoesMarcadores.set(marcador, requestAnimationFrame(animar));
      } else {
        this.animacoesMarcadores.delete(marcador);
      }
    };

    this.animacoesMarcadores.set(marcador, requestAnimationFrame(animar));
  }

  private cancelarAnimacaoMarcador(marcador: L.Marker): void {
    const animacao = this.animacoesMarcadores.get(marcador);
    if (animacao !== undefined) cancelAnimationFrame(animacao);
    this.animacoesMarcadores.delete(marcador);
  }

  private rotuloVazio(tipo: Exclude<ListaAberta, 'busca' | null>): string {
    return tipo === 'recentes' ? 'Você ainda não pesquisou nenhuma linha.'
      : tipo === 'favoritas' ? 'Você ainda não favoritou nenhuma linha.'
      : 'Nenhuma linha está ativa no mapa.';
  }
}
