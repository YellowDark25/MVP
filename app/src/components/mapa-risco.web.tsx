import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import L from 'leaflet';
import type { GeoJSON as CamadaGeoJSON, Layer, LayerGroup, Map as MapaLeaflet, PathOptions, TileLayer } from 'leaflet';

import { ATRIBUICAO_SATELITE, URL_NOMES, URL_SATELITE } from '@/components/tiles-satelite';
import { SeloRadar } from '@/components/selo-radar';
import { ThemedText } from '@/components/themed-text';
import { useRadarChuva } from '@/hooks/use-radar-chuva';
import { type ClimaPonto, textoIntensidade, textoMarcoTimeline } from '@/services/clima';
import { buscarCondicaoPonto, textoProximas6h } from '@/services/condicao-ponto';
import {
  ATRIBUICAO_NUVENS,
  filtrarNuvens,
  INTERVALO_NUVENS_MS,
  NUVENS_ZOOM_NATIVO_MAX,
  URL_NUVENS,
} from '@/services/nuvens-satelite';
import { ATRIBUICAO_RADAR, OPACIDADE_RADAR, RADAR_ZOOM_NATIVO_MAX } from '@/services/radar-chuva';
import { infoTipo, tempoDesde, textoRelato, type Relato } from '@/services/relatos';
import { textoNivel, type Municipio, type Nivel } from '@/services/risco';
import 'leaflet/dist/leaflet.css';

/** Brasil inteiro. Chuva ao vivo pelo radar do RainViewer; municípios só para clique/tooltip. */
const CENTRO_BRASIL = { lat: -14.2, lon: -51.9 };
const ZOOM_BRASIL = 4;
const ZOOM_PIN = 14;
const LIMITE_BRASIL = L.latLngBounds([-33.9, -74.1], [5.3, -34.7]);
const ATRIBUICAO = `${ATRIBUICAO_SATELITE} · limites: IBGE`;
const ORDEM_NIVEL: Record<string, number> = { baixo: 0, atencao: 1, alerta: 2 };

/** [polígonos][anéis][pontos][lon, lat], como gravado em backend/data/contornos.json. */
type Contornos = Record<string, number[][][][]>;

type FocoMapa = { cod: number; lat: number; lon: number; zoom?: number } | null;

type Props = {
  municipios: Municipio[];
  onAbrir: (cod: number) => void;
  espacoTopo: number;
  foco?: FocoMapa;
  climaPorCodigo?: ReadonlyMap<number, ClimaPonto>;
  onMunicipiosVisiveisChange?: (municipios: Municipio[]) => void;
  /** Relatos da população (últimas 24 h). */
  relatos?: Relato[];
};

let contornosCache: Contornos | null = null;
/** Quadros de radar cujas imagens já carregaram no mapa (para trocar sem piscar). */
const carregadas = new Set<string>();
let jaEnquadrou = false;
/** O pin do cadastro manda na câmera; o enquadramento do Brasil não pode desfazê-lo. */
let travarEnquadramento = false;

/** Mapa web com Leaflet. No celular, mapa-risco.tsx usa o mapa nativo. */
export function MapaRisco({
  municipios,
  onAbrir,
  espacoTopo,
  foco = null,
  climaPorCodigo,
  onMunicipiosVisiveisChange,
  relatos,
}: Props) {
  const hostRef = useRef<HTMLElement | null>(null);
  const mapaRef = useRef<MapaLeaflet | null>(null);
  const camadaRef = useRef<LayerGroup | null>(null);
  /** Uma camada por quadro de radar (url → camada). */
  const radarRef = useRef<Map<string, TileLayer>>(new Map());
  const radarVisivelRef = useRef<string | null>(null);
  const radar = useRadarChuva();
  const abrirRef = useRef(onAbrir);
  const municipiosRef = useRef(municipios);
  const visiveisRef = useRef(onMunicipiosVisiveisChange);
  const [pronto, setPronto] = useState(false);
  const [mostrarNuvens, setMostrarNuvens] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  abrirRef.current = onAbrir;
  municipiosRef.current = municipios;
  visiveisRef.current = onMunicipiosVisiveisChange;

  useEffect(() => {
    const host = elementoDoHost(hostRef.current);
    if (!host) return;
    let mapa: MapaLeaflet;
    try {
      mapa = montarMapa(host);
    } catch (causa) {
      setErro(mensagemDeErro(causa));
      return;
    }
    mapaRef.current = mapa;
    const camadasRadar = radarRef.current;
    setPronto(true);
    return () => {
      camadasRadar.clear();
      radarVisivelRef.current = null;
      carregadas.clear();
      camadaRef.current = null;
      mapa.remove();
      mapaRef.current = null;
    };
  }, []);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa) return;
    camadaRef.current?.remove();
    camadaRef.current = desenharDivisoes(mapa, municipios, (cod) => abrirRef.current(cod), espacoTopo, climaPorCodigo);
  }, [municipios, pronto, espacoTopo, climaPorCodigo]);

  // Radar de chuva. Uma camada por quadro: tocando, todas carregam escondidas (opacidade 0) e só a do
  // quadro atual aparece, então a animação não pisca. Parado, fica só a do quadro mais recente.
  // Uma camada nova só aparece depois de carregar; até lá a anterior continua na tela.
  const urlRadar = radar.quadro?.urlTemplate;
  const urlsRadar = radar.quadros.map((q) => q.urlTemplate).join('|');
  const { tocando } = radar;
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa || !urlRadar) return;
    const camadas = radarRef.current;
    const validas = new Set(urlsRadar.split('|'));

    const obter = (url: string) => {
      let camada = camadas.get(url);
      if (!camada) {
        camada = L.tileLayer(url, {
          pane: 'chuva',
          opacity: 0,
          maxNativeZoom: RADAR_ZOOM_NATIVO_MAX,
          maxZoom: 19,
          attribution: ATRIBUICAO_RADAR,
          className: 'radar-chuva',
        });
        camada.once('load', () => carregadas.add(url));
        camada.addTo(mapa);
        camadas.set(url, camada);
      }
      return camada;
    };

    if (tocando) for (const url of validas) obter(url);

    const mostrar = () => {
      for (const [url, camada] of camadas) camada.setOpacity(url === urlRadar ? OPACIDADE_RADAR : 0);
      radarVisivelRef.current = urlRadar;
      // Parado: descarta as camadas que não aparecem mais (inclusive quadros que saíram da janela de 2 h).
      for (const [url, camada] of camadas) {
        if (url === urlRadar || (tocando && validas.has(url))) continue;
        mapa.removeLayer(camada);
        camadas.delete(url);
        carregadas.delete(url);
      }
    };

    const atual = obter(urlRadar);
    const visivel = radarVisivelRef.current;
    if (carregadas.has(urlRadar) || !visivel || !camadas.has(visivel)) {
      mostrar();
      return;
    }
    let feito = false;
    const quandoCarregar = () => {
      if (feito) return;
      feito = true;
      carregadas.add(urlRadar);
      mostrar();
    };
    atual.once('load', quandoCarregar);
    const timer = window.setTimeout(quandoCarregar, tocando ? 1500 : 8000);
    return () => {
      window.clearTimeout(timer);
      atual.off('load', quandoCarregar);
    };
  }, [urlRadar, urlsRadar, tocando, pronto]);

  // Relatos da população: um ícone por relato, com o tipo e há quanto tempo foi enviado.
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa || !relatos?.length) return;
    const grupo = L.layerGroup();
    for (const r of relatos) {
      const t = infoTipo(r.tipo);
      const icone = L.divIcon({
        className: 'relato-pin',
        html: `<div style="width:28px;height:28px;border-radius:14px;background:${t.cor};border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font-size:15px;line-height:1">${t.emoji}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      L.marker([r.lat, r.lon], { icon: icone, pane: 'relatos', keyboard: false })
        .bindPopup(
          `<b>${textoRelato(r)}</b><br><span style="color:#64748b">Relato da população · ${tempoDesde(r.criado_em)}</span>`,
        )
        .addTo(grupo);
    }
    grupo.addTo(mapa);
    return () => {
      mapa.removeLayer(grupo);
    };
  }, [pronto, relatos]);

  // Nuvens de tempestade por satélite (GOES): cobre onde o radar não alcança.
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa || !mostrarNuvens) return;
    const camada = criarCamadaNuvens();
    camada.addTo(mapa);
    const id = window.setInterval(() => camada.redraw(), INTERVALO_NUVENS_MS);
    return () => {
      window.clearInterval(id);
      mapa.removeLayer(camada);
    };
  }, [pronto, mostrarNuvens]);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !foco || !mapa) return;
    travarEnquadramento = true;
    jaEnquadrou = true;
    const zoom = foco.zoom ?? 8;
    const ir = () => {
      mapa.invalidateSize();
      if (mapa.getSize().y < 200) return;
      if (zoom >= ZOOM_PIN) {
        mapa.setView([foco.lat, foco.lon], zoom, { animate: false });
        const topo = Math.min(espacoTopo, Math.round(mapa.getSize().y * 0.42));
        mapa.panBy([0, -topo / 2], { animate: false });
        return;
      }
      mapa.flyTo([foco.lat, foco.lon], zoom);
    };
    let timer = 0;
    mapa.whenReady(() => {
      ir();
      timer = window.setTimeout(ir, 80);
    });
    return () => window.clearTimeout(timer);
  }, [pronto, foco?.cod, foco?.lat, foco?.lon, foco?.zoom, espacoTopo]);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa || !visiveisRef.current) return;
    const reportar = () => {
      const limites = mapa.getBounds();
      const lista = municipiosRef.current.filter((m) => limites.contains([m.lat, m.lon]));
      visiveisRef.current?.(lista);
    };
    reportar();
    mapa.on('moveend', reportar);
    mapa.on('zoomend', reportar);
    return () => {
      mapa.off('moveend', reportar);
      mapa.off('zoomend', reportar);
    };
  }, [pronto, municipios]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <View
        ref={(no) => {
          hostRef.current = elementoDoHost(no);
        }}
        style={StyleSheet.absoluteFill}
      />
      <SeloRadar radar={radar} nuvens={{ ativo: mostrarNuvens, alternar: () => setMostrarNuvens((v) => !v) }} />
      {erro ? (
        <ThemedText type="small" style={styles.erro}>
          {erro}
        </ThemedText>
      ) : null}
    </View>
  );
}

function montarMapa(host: HTMLElement): MapaLeaflet {
  const mapa = L.map(host, { zoomControl: true, preferCanvas: true }).setView(
    [CENTRO_BRASIL.lat, CENTRO_BRASIL.lon],
    ZOOM_BRASIL,
  );
  L.tileLayer(URL_SATELITE, { attribution: ATRIBUICAO, maxZoom: 19 }).addTo(mapa);
  mapa.createPane('chuva');
  const chuva = mapa.getPane('chuva');
  if (chuva) {
    // Acima do satélite/overlay e dos polígonos; abaixo só dos rótulos de cidade.
    chuva.style.zIndex = '430';
    chuva.style.pointerEvents = 'none';
  }
  mapa.createPane('nuvens');
  const nuvens = mapa.getPane('nuvens');
  if (nuvens) {
    // Abaixo do radar: onde há radar, a chuva medida fica por cima.
    nuvens.style.zIndex = '425';
    nuvens.style.pointerEvents = 'none';
    // Desfoque na camada inteira: some com os "degraus" dos pixels do satélite, sem emenda entre tiles.
    nuvens.style.filter = 'blur(4px)';
  }
  mapa.createPane('estados');
  const estados = mapa.getPane('estados');
  if (estados) {
    estados.style.zIndex = '420';
    // Só desenho: o clique tem que chegar nos municípios, que ficam por baixo.
    estados.style.pointerEvents = 'none';
  }
  mapa.createPane('nomes');
  const nomes = mapa.getPane('nomes');
  if (nomes) {
    nomes.style.zIndex = '450';
    nomes.style.pointerEvents = 'none';
  }
  L.tileLayer(URL_NOMES, { pane: 'nomes', maxZoom: 19 }).addTo(mapa);
  mapa.createPane('relatos');
  const relatos = mapa.getPane('relatos');
  // Acima dos nomes e do radar, abaixo dos popups.
  if (relatos) relatos.style.zIndex = '640';
  garantirEstiloRadar();
  requestAnimationFrame(() => mapa.invalidateSize());
  return mapa;
}

function desenharDivisoes(
  mapa: MapaLeaflet,
  municipios: Municipio[],
  abrir: (cod: number) => void,
  espacoTopo: number,
  climaPorCodigo?: ReadonlyMap<number, ClimaPonto>,
): LayerGroup {
  const porCodigo = new Map(municipios.map((municipio) => [String(municipio.cod_ibge), municipio]));
  const municipiosCamada = L.geoJSON(montarColecao(porCodigo, lerContornos()) as never, {
    style: () => estiloMunicipioInterativo(),
    onEachFeature: (feature, layer) => ligarCidade(feature, layer, porCodigo, abrir, climaPorCodigo),
  });
  const grupo = L.layerGroup([municipiosCamada, desenharEstados()]);
  grupo.addTo(mapa);
  enquadrarBrasil(mapa, espacoTopo);
  return grupo;
}

/** Divisas dos estados: traço fino e translúcido com uma sombra escura por baixo (estilo cartográfico). */
function desenharEstados(): LayerGroup {
  const linha = (style: PathOptions): CamadaGeoJSON =>
    L.geoJSON(lerEstados() as never, { pane: 'estados', interactive: false, style: { fillOpacity: 0, ...style } });
  return L.layerGroup([
    linha({ color: '#000000', weight: 3, opacity: 0.28 }),
    linha({ color: '#ffffff', weight: 1, opacity: 0.6 }),
  ]);
}

function montarColecao(porCodigo: Map<string, Municipio>, contornos: Contornos) {
  const features = Object.entries(contornos).map(([cod, poligonos]) => ({
    type: 'Feature' as const,
    properties: { cod, nivel: porCodigo.get(cod)?.nivel ?? null },
    geometry: { type: 'MultiPolygon' as const, coordinates: poligonos },
  }));
  features.sort((a, b) => (ORDEM_NIVEL[a.properties.nivel ?? ''] ?? 0) - (ORDEM_NIVEL[b.properties.nivel ?? ''] ?? 0));
  return { type: 'FeatureCollection' as const, features };
}

function estiloMunicipioInterativo(): PathOptions {
  return {
    color: 'transparent',
    weight: 0,
    fillColor: '#ffffff',
    fillOpacity: 0.01,
  };
}

function ligarCidade(
  feature: { properties?: { cod?: string } },
  layer: Layer,
  porCodigo: Map<string, Municipio>,
  abrir: (cod: number) => void,
  climaPorCodigo?: ReadonlyMap<number, ClimaPonto>,
) {
  const municipio = porCodigo.get(String(feature.properties?.cod ?? ''));
  if (!municipio) return;
  const clima = climaPorCodigo?.get(municipio.cod_ibge);
  layer.bindTooltip(rotulo(municipio, clima), { sticky: true });
  // Clique: popup no ponto exato, com a condição de agora consultada na hora para aquele ponto.
  layer.on('click', (evento: L.LeafletMouseEvent) => {
    const mapa = (evento.target as { _map?: MapaLeaflet })._map;
    if (!mapa) return;
    const conteudo = popupDaCidade(municipio, abrir, clima);
    conteudo.insertBefore(blocoAgora(evento.latlng.lat, evento.latlng.lng), conteudo.children[2] ?? null);
    L.popup({ maxWidth: 300 }).setLatLng(evento.latlng).setContent(conteudo).openOn(mapa);
  });
}

/** "Agora neste ponto": chuva agora, nuvens, temperatura e próximas 6 h (Open-Meteo), preenchido ao chegar. */
function blocoAgora(lat: number, lon: number): HTMLElement {
  const bloco = document.createElement('div');
  bloco.style.margin = '8px 0 2px';
  bloco.style.padding = '8px 10px';
  bloco.style.borderRadius = '10px';
  bloco.style.background = '#eef6fb';
  const titulo = document.createElement('div');
  titulo.textContent = 'Agora neste ponto';
  titulo.style.fontWeight = '700';
  titulo.style.fontSize = '12px';
  titulo.style.color = '#0369a1';
  const corpo = document.createElement('div');
  corpo.textContent = 'Consultando…';
  corpo.style.marginTop = '4px';
  bloco.append(titulo, corpo);
  buscarCondicaoPonto(lat, lon)
    .then((c) => {
      corpo.innerHTML = '';
      const linha1 = document.createElement('div');
      linha1.textContent = `${c.textoChuvaAgora} · ${c.descricao}`;
      linha1.style.fontWeight = '600';
      const linha2 = document.createElement('div');
      linha2.textContent = `Nuvens ${c.nuvensPct}% · ${c.temperaturaC} °C`;
      const linha3 = document.createElement('div');
      linha3.textContent = textoProximas6h(c);
      corpo.append(linha1, linha2, linha3);
    })
    .catch(() => {
      corpo.textContent = 'Não foi possível consultar agora.';
    });
  return bloco;
}

function enquadrarBrasil(mapa: MapaLeaflet, espacoTopo: number) {
  if (jaEnquadrou || travarEnquadramento) return;
  const aplicar = () => {
    if (jaEnquadrou || travarEnquadramento) return;
    mapa.invalidateSize();
    if (mapa.getSize().y < 200) return;
    const topo = Math.min(espacoTopo, Math.round(mapa.getSize().y * 0.42));
    mapa.fitBounds(LIMITE_BRASIL, {
      paddingTopLeft: [16, topo],
      paddingBottomRight: [16, 16],
    });
    jaEnquadrou = true;
  };
  mapa.whenReady(() => {
    aplicar();
    window.setTimeout(aplicar, 80);
  });
}

function lerContornos(): Contornos {
  if (!contornosCache) contornosCache = require('../../assets/data/contornos.json') as Contornos;
  return contornosCache;
}

function lerEstados(): unknown {
  return require('../../assets/data/estados.json');
}

function rotulo(municipio: Municipio, clima?: ClimaPonto): string {
  const chuva = municipio.chuva_total_mm == null ? 'sem medição' : `${Math.round(municipio.chuva_total_mm)} mm`;
  const agora =
    clima && clima.precipitacaoAtualMmH >= 0.1
      ? ` · ${textoIntensidade(clima.intensidade)} (${clima.precipitacaoAtualMmH.toFixed(1)} mm/h)`
      : clima
        ? ` · ${textoIntensidade(clima.intensidade)}`
        : '';
  return `${municipio.nome} – ${textoNivel(municipio.nivel)} · ${chuva}${agora}`;
}

function popupDaCidade(municipio: Municipio, abrir: (cod: number) => void, clima?: ClimaPonto): HTMLElement {
  const caixa = document.createElement('div');
  const titulo = document.createElement('strong');
  titulo.textContent = `${municipio.nome} – ${municipio.uf}`;
  const detalhe = document.createElement('div');
  detalhe.textContent = rotulo(municipio, clima);
  const filhos: HTMLElement[] = [titulo, detalhe];
  if (clima) {
    const agora = document.createElement('div');
    agora.textContent =
      clima.precipitacaoAtualMmH >= 0.1
        ? `Agora: ${textoIntensidade(clima.intensidade)} (${clima.precipitacaoAtualMmH.toFixed(1)} mm/h)`
        : `Agora: ${textoIntensidade(clima.intensidade)}`;
    agora.style.marginTop = '4px';
    const resumo = document.createElement('div');
    resumo.textContent = `Total previsto 48 h: ${Math.round(clima.precipitacaoPrev48hMm)} mm`;
    resumo.style.marginTop = '4px';
    filhos.push(agora, resumo, elementoTimeline(clima));
  }
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.textContent = 'Ver cidade';
  botao.style.marginTop = '8px';
  botao.addEventListener('click', (evento) => {
    evento.stopPropagation();
    abrir(municipio.cod_ibge);
  });
  filhos.push(botao);
  caixa.append(...filhos);
  return caixa;
}

function elementoTimeline(clima: ClimaPonto): HTMLElement {
  const bloco = document.createElement('div');
  bloco.style.marginTop = '6px';
  const titulo = document.createElement('div');
  titulo.textContent = 'Linha do tempo (48 h)';
  titulo.style.fontWeight = '600';
  const lista = document.createElement('ul');
  lista.style.margin = '4px 0 0';
  lista.style.paddingLeft = '18px';
  for (const marco of clima.timeline) {
    const item = document.createElement('li');
    item.textContent = textoMarcoTimeline(marco);
    lista.appendChild(item);
  }
  bloco.append(titulo, lista);
  return bloco;
}

/** Camada do GOES filtrada no navegador: só os topos de nuvem frios ficam visíveis. */
function criarCamadaNuvens(): TileLayer {
  const Camada = L.TileLayer.extend({
    createTile(coords: L.Coords, pronto: L.DoneCallback) {
      const tela = document.createElement('canvas');
      tela.width = 256;
      tela.height = 256;
      const imagem = new Image();
      imagem.crossOrigin = 'anonymous';
      imagem.onload = () => {
        const ctx = tela.getContext('2d', { willReadFrequently: true });
        if (!ctx) return pronto(undefined, tela);
        ctx.drawImage(imagem, 0, 0, 256, 256);
        try {
          const dados = ctx.getImageData(0, 0, 256, 256);
          filtrarNuvens(dados.data);
          ctx.putImageData(dados, 0, 0);
        } catch {
          ctx.clearRect(0, 0, 256, 256);
        }
        pronto(undefined, tela);
      };
      imagem.onerror = () => pronto(new Error('nuvens indisponíveis'), tela);
      imagem.src = (this as unknown as TileLayer).getTileUrl(coords);
      return tela;
    },
  });
  const Construtor = Camada as unknown as new (url: string, opcoes?: L.TileLayerOptions) => TileLayer;
  return new Construtor(URL_NUVENS, {
    pane: 'nuvens',
    maxNativeZoom: NUVENS_ZOOM_NATIVO_MAX,
    maxZoom: 19,
    opacity: 0.9,
    attribution: ATRIBUICAO_NUVENS,
    className: 'radar-chuva',
  });
}

/** Acima do zoom 7 a imagem do radar é ampliada: força interpolação suave em vez de pixels duros. */
function garantirEstiloRadar() {
  if (document.getElementById('estilo-radar-chuva')) return;
  const estilo = document.createElement('style');
  estilo.id = 'estilo-radar-chuva';
  estilo.textContent = '.radar-chuva img.leaflet-tile { image-rendering: auto; filter: saturate(1.1); }';
  document.head.appendChild(estilo);
}

function elementoDoHost(no: unknown): HTMLElement | null {
  if (no && typeof no === 'object' && 'nodeType' in no) return no as HTMLElement;
  return null;
}

function mensagemDeErro(causa: unknown): string {
  if (causa instanceof Error) return `Não foi possível abrir o mapa: ${causa.message}`;
  return 'Não foi possível abrir o mapa.';
}

const styles = StyleSheet.create({
  erro: { position: 'absolute', left: 16, right: 16, bottom: 16 },
});
