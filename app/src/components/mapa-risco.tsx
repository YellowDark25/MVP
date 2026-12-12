import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, UrlTile, type LatLng, type MapPressEvent } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NivelBadge } from '@/components/nivel-badge';
import { SeloRadar } from '@/components/selo-radar';
import { URL_NOMES } from '@/components/tiles-satelite';
import { useRadarChuva } from '@/hooks/use-radar-chuva';
import { type ClimaPonto } from '@/services/clima';
import { buscarCondicaoPonto, textoProximas6h, type CondicaoPonto } from '@/services/condicao-ponto';
import { OPACIDADE_RADAR, RADAR_ZOOM_NATIVO_MAX } from '@/services/radar-chuva';
import { infoTipo, tempoDesde, textoRelato, type Relato } from '@/services/relatos';
import { type Municipio } from '@/services/risco';

// Região inicial: o Brasil inteiro.
const REGIAO_BRASIL = { latitude: -14.2, longitude: -51.9, latitudeDelta: 40, longitudeDelta: 40 };
const ZOOM_CIDADE = { latitudeDelta: 1.4, longitudeDelta: 1.4 };
const ZOOM_PIN = { latitudeDelta: 0.02, longitudeDelta: 0.02 };
/** Altura da barra de abas nativa do iOS, que flutua por cima do mapa (sem contar a área segura). */
const ALTURA_ABAS_IOS = 60;

/** [polígonos][anéis][pontos][lon, lat], como gravado em backend/data/contornos.json. */
type Contornos = Record<string, number[][][][]>;
type Estados = {
  features: {
    geometry: { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] };
  }[];
};

type Props = {
  municipios: Municipio[];
  onAbrir: (cod: number) => void;
  espacoTopo: number;
  foco?: { cod: number; lat: number; lon: number; zoom?: number } | null;
  climaPorCodigo?: ReadonlyMap<number, ClimaPonto>;
  onMunicipiosVisiveisChange?: (municipios: Municipio[]) => void;
  /** Relatos da população (últimas 24 h). */
  relatos?: Relato[];
};

let indiceCache: IndiceMunicipios | null = null;
let linhasEstadosCache: LatLng[][] | null = null;

/** Mapa nativo (Android/iOS). Na web o arquivo mapa-risco.web.tsx é usado no lugar deste. */
export function MapaRisco({ municipios, onAbrir, foco, relatos }: Props) {
  const [selecionado, setSelecionado] = useState<Municipio | null>(null);
  const [condicao, setCondicao] = useState<CondicaoPonto | 'carregando' | 'erro' | null>(null);
  const toqueRef = useRef(0);
  const mapaRef = useRef<MapView>(null);
  const radar = useRadarChuva();
  const insets = useSafeAreaInsets();
  // No iOS as abas nativas flutuam por cima do mapa; no Android o mapa já termina acima delas.
  const espacoAbas = Platform.OS === 'ios' ? insets.bottom + ALTURA_ABAS_IOS : 0;
  // Selo no canto direito, logo acima das abas; a marca do mapa (Apple/Google) fica sozinha no canto esquerdo.
  const baseSelo = espacoAbas + (Platform.OS === 'ios' ? 8 : 16);

  const linhasEstados = useMemo(() => lerLinhasEstados(), []);
  const porCodigo = useMemo(() => new Map(municipios.map((m) => [m.cod_ibge, m])), [municipios]);

  // Toque no mapa: acha o município que contém o ponto (limites do IBGE) e mostra o cartão dele.
  function aoTocar(evento: MapPressEvent) {
    const { latitude, longitude } = evento.nativeEvent.coordinate;
    const cod = municipioNoPonto(latitude, longitude);
    const municipio = cod != null ? (porCodigo.get(cod) ?? null) : null;
    setSelecionado(municipio);
    if (!municipio) {
      setCondicao(null);
      return;
    }
    // Condição de agora no ponto tocado (Open-Meteo). Ignora respostas de toques antigos.
    const toque = ++toqueRef.current;
    setCondicao('carregando');
    buscarCondicaoPonto(latitude, longitude)
      .then((c) => toque === toqueRef.current && setCondicao(c))
      .catch(() => toque === toqueRef.current && setCondicao('erro'));
  }

  useEffect(() => {
    if (!foco) return;
    const zoom = (foco.zoom ?? 8) >= 14 ? ZOOM_PIN : ZOOM_CIDADE;
    mapaRef.current?.animateToRegion({ latitude: foco.lat, longitude: foco.lon, ...zoom }, 450);
  }, [foco?.cod, foco?.lat, foco?.lon, foco?.zoom]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <MapView
        ref={mapaRef}
        style={StyleSheet.absoluteFill}
        initialRegion={REGIAO_BRASIL}
        mapType="satellite"
        // Sobe a marca/legal do mapa para cima da barra de abas.
        mapPadding={{ top: 0, right: 0, bottom: espacoAbas, left: 0 }}
        onPress={aoTocar}
      >
        {/* Tocando: todos os quadros ficam no mapa e só o atual aparece (sem piscar). Parado: só o mais recente. */}
        {(radar.tocando ? radar.quadros : radar.quadro ? [radar.quadro] : []).map((q) => (
          <UrlTile
            key={q.urlTemplate}
            urlTemplate={q.urlTemplate}
            maximumNativeZ={RADAR_ZOOM_NATIVO_MAX}
            maximumZ={19}
            opacity={q.urlTemplate === radar.quadro?.urlTemplate ? OPACIDADE_RADAR : 0}
            zIndex={1}
            tileSize={256}
          />
        ))}
        {/* Divisas dos estados: traço fino e translúcido com uma sombra escura por baixo (estilo cartográfico). */}
        {linhasEstados.map((linha, i) => (
          <Polyline key={`s${i}`} coordinates={linha} strokeColor="rgba(0,0,0,0.28)" strokeWidth={3} zIndex={3} />
        ))}
        {linhasEstados.map((linha, i) => (
          <Polyline key={`l${i}`} coordinates={linha} strokeColor="rgba(255,255,255,0.55)" strokeWidth={1} zIndex={4} />
        ))}
        {/* Nomes de cidades e fronteiras por cima do satélite e do radar, como na versão web. */}
        <UrlTile urlTemplate={URL_NOMES} maximumZ={19} zIndex={5} tileSize={256} />
        {/* Relatos da população: toque mostra o tipo e há quanto tempo. */}
        {(relatos ?? []).map((r) => {
          const t = infoTipo(r.tipo);
          return (
            <Marker
              key={r.id}
              coordinate={{ latitude: r.lat, longitude: r.lon }}
              title={textoRelato(r)}
              description={`Relato da população · ${tempoDesde(r.criado_em)}`}
              tracksViewChanges={false}
              anchor={{ x: 0.5, y: 0.5 }}
              zIndex={10}
            >
              <View style={[styles.relato, { backgroundColor: t.cor }]}>
                <Text style={styles.relatoEmoji}>{t.emoji}</Text>
              </View>
            </Marker>
          );
        })}
      </MapView>
      <SeloRadar radar={radar} lado="direita" style={{ bottom: baseSelo }} />
      {selecionado ? (
        <View style={[styles.cartao, { bottom: baseSelo + 84 }]}>
          <View style={styles.cartaoTopo}>
            <Text style={styles.cartaoTitulo} numberOfLines={1}>
              {selecionado.nome} – {selecionado.uf}
            </Text>
            <Pressable onPress={() => setSelecionado(null)} hitSlop={10} accessibilityLabel="Fechar">
              <Text style={styles.fechar}>✕</Text>
            </Pressable>
          </View>
          <View style={styles.cartaoLinha}>
            <NivelBadge nivel={selecionado.nivel} />
            <Text style={styles.cartaoTexto}>
              {selecionado.chuva_total_mm == null
                ? 'sem medição'
                : `${Math.round(selecionado.chuva_total_mm)} mm em 5 dias`}
            </Text>
          </View>
          <View style={styles.agora}>
            <Text style={styles.agoraTitulo}>Agora neste ponto</Text>
            {condicao === 'carregando' ? (
              <Text style={styles.agoraTexto}>Consultando…</Text>
            ) : condicao === 'erro' || condicao === null ? (
              <Text style={styles.agoraTexto}>Não foi possível consultar agora.</Text>
            ) : (
              <>
                <Text style={styles.agoraDestaque}>
                  {condicao.textoChuvaAgora} · {condicao.descricao}
                </Text>
                <Text style={styles.agoraTexto}>
                  Nuvens {condicao.nuvensPct}% · {condicao.temperaturaC} °C
                </Text>
                <Text style={styles.agoraTexto}>{textoProximas6h(condicao)}</Text>
              </>
            )}
          </View>
          <Pressable
            onPress={() => {
              setSelecionado(null);
              onAbrir(selecionado.cod_ibge);
            }}
            style={({ pressed }) => [styles.botaoCidade, pressed && { opacity: 0.8 }]}
          >
            <Text style={styles.botaoCidadeTexto}>Ver cidade</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

type CaixaMunicipio = { cod: number; x0: number; y0: number; x1: number; y1: number; poligonos: number[][][][] };
type IndiceMunicipios = CaixaMunicipio[];

/** Caixa envolvente de cada município, para filtrar rápido antes do teste exato. */
function lerIndice(): IndiceMunicipios {
  if (indiceCache) return indiceCache;
  const contornos = require('../../assets/data/contornos.json') as Contornos;
  indiceCache = Object.entries(contornos).map(([cod, poligonos]) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const poligono of poligonos)
      for (const [lon, lat] of poligono[0] ?? []) {
        x0 = Math.min(x0, lon);
        x1 = Math.max(x1, lon);
        y0 = Math.min(y0, lat);
        y1 = Math.max(y1, lat);
      }
    return { cod: Number(cod), x0, y0, x1, y1, poligonos };
  });
  return indiceCache;
}

/** Código IBGE do município que contém o ponto, ou null (fora do Brasil). */
function municipioNoPonto(lat: number, lon: number): number | null {
  for (const m of lerIndice()) {
    if (lon < m.x0 || lon > m.x1 || lat < m.y0 || lat > m.y1) continue;
    for (const poligono of m.poligonos) {
      if (dentroDoAnel(lon, lat, poligono[0] ?? []) && !poligono.slice(1).some((b) => dentroDoAnel(lon, lat, b))) {
        return m.cod;
      }
    }
  }
  return null;
}

function dentroDoAnel(x: number, y: number, anel: number[][]): boolean {
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i];
    const [xj, yj] = anel[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

function paraCoordenadas(anel: number[][]): LatLng[] {
  return anel.map(([lon, lat]) => ({ latitude: lat, longitude: lon }));
}

/** Cada anel de cada estado vira uma linha de divisa. */
function lerLinhasEstados(): LatLng[][] {
  if (linhasEstadosCache) return linhasEstadosCache;
  const estados = require('../../assets/data/estados.json') as Estados;
  const linhas: LatLng[][] = [];
  for (const { geometry } of estados.features) {
    const poligonos = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const poligono of poligonos) for (const anel of poligono) linhas.push(paraCoordenadas(anel));
  }
  linhasEstadosCache = linhas;
  return linhas;
}

const styles = StyleSheet.create({
  relato: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  relatoEmoji: { fontSize: 14, lineHeight: 18 },
  cartao: {
    position: 'absolute',
    left: 12,
    right: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    gap: 8,
    zIndex: 600,
  },
  cartaoTopo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cartaoTitulo: { color: '#f1f5f9', fontSize: 16, fontWeight: '700', flexShrink: 1 },
  fechar: { color: '#94a3b8', fontSize: 16 },
  cartaoLinha: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cartaoTexto: { color: '#cbd5e1', fontSize: 13 },
  agora: { borderRadius: 10, padding: 10, gap: 2, backgroundColor: 'rgba(14, 165, 233, 0.12)' },
  agoraTitulo: { color: '#7dd3fc', fontSize: 11, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
  agoraDestaque: { color: '#f1f5f9', fontSize: 14, fontWeight: '700' },
  agoraTexto: { color: '#cbd5e1', fontSize: 13 },
  botaoCidade: { backgroundColor: '#0ea5e9', borderRadius: 10, paddingVertical: 9, alignItems: 'center' },
  botaoCidadeTexto: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
