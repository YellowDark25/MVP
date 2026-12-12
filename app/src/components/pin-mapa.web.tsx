import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import L from 'leaflet';

import { ATRIBUICAO_SATELITE, URL_NOMES, URL_SATELITE } from '@/components/tiles-satelite';

import 'leaflet/dist/leaflet.css';

export type Ponto = { lat: number; lon: number };

type Props = { valor: Ponto | null; onChange: (p: Ponto) => void; versao?: number };

const CENTRO_BRASIL = { lat: -14.2, lon: -51.9 };
const ZOOM_BRASIL = 4;
const ZOOM_PIN = 16;

/** Mapa de satélite para confirmar o pin. Recentra só quando `versao` muda, para não brigar com o arraste. */
export function PinMapa({ valor, onChange, versao = 0 }: Props) {
  const hostRef = useRef<HTMLElement | null>(null);
  const mapaRef = useRef<L.Map | null>(null);
  const marcadorRef = useRef<L.Marker | null>(null);
  const aoMudarRef = useRef(onChange);
  const valorRef = useRef(valor);
  const versaoVista = useRef(versao);
  aoMudarRef.current = onChange;
  valorRef.current = valor;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || mapaRef.current) return;
    garantirEstiloDoPin();
    const mapa = L.map(host, { zoomControl: true }).setView(
      valor ? [valor.lat, valor.lon] : [CENTRO_BRASIL.lat, CENTRO_BRASIL.lon],
      valor ? ZOOM_PIN : ZOOM_BRASIL,
    );
    L.tileLayer(URL_SATELITE, { attribution: ATRIBUICAO_SATELITE, maxZoom: 19 }).addTo(mapa);
    const nomes = mapa.createPane('nomes');
    nomes.style.zIndex = '450';
    nomes.style.pointerEvents = 'none';
    L.tileLayer(URL_NOMES, { pane: 'nomes', maxZoom: 19 }).addTo(mapa);
    mapa.on('click', (evento) => {
      marcar(mapa, evento.latlng.lat, evento.latlng.lng, false);
      aoMudarRef.current({ lat: evento.latlng.lat, lon: evento.latlng.lng });
    });
    if (valor) marcar(mapa, valor.lat, valor.lon, true);
    mapaRef.current = mapa;
    requestAnimationFrame(() => mapa.invalidateSize());
    return () => {
      mapa.remove();
      mapaRef.current = null;
      marcadorRef.current = null;
    };
  }, []);

  useEffect(() => {
    const mapa = mapaRef.current;
    const ponto = valorRef.current;
    if (!mapa || !ponto || versao === versaoVista.current) return;
    versaoVista.current = versao;
    marcar(mapa, ponto.lat, ponto.lon, true);
  }, [versao]);

  function marcar(mapa: L.Map, lat: number, lon: number, centralizar: boolean) {
    const marcador = marcadorRef.current;
    if (!marcador) {
      const novo = L.marker([lat, lon], { draggable: true, icon: iconePin(), autoPan: true }).addTo(mapa);
      novo.on('dragend', () => {
        const ponto = novo.getLatLng();
        aoMudarRef.current({ lat: ponto.lat, lon: ponto.lng });
      });
      marcadorRef.current = novo;
    } else {
      marcador.setLatLng([lat, lon]);
    }
    if (centralizar) mapa.setView([lat, lon], ZOOM_PIN);
  }

  return (
    <View style={styles.caixa}>
      <View
        ref={(no) => {
          hostRef.current = elementoDoHost(no);
        }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

function elementoDoHost(no: unknown): HTMLElement | null {
  if (no && typeof no === 'object' && 'nodeType' in no) return no as HTMLElement;
  return null;
}

function garantirEstiloDoPin() {
  if (document.getElementById('pin-local-estilo')) return;
  const estilo = document.createElement('style');
  estilo.id = 'pin-local-estilo';
  estilo.textContent = '.pin-local{background:transparent;border:none;}';
  document.head.appendChild(estilo);
}

function iconePin() {
  return L.divIcon({
    className: 'pin-local',
    iconSize: [28, 28],
    iconAnchor: [14, 26],
    html:
      '<div style="width:18px;height:18px;background:#D64541;border:2px solid #fff;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 1px 4px rgba(0,0,0,.45)"></div>',
  });
}

const styles = StyleSheet.create({
  caixa: {
    height: 360,
    width: '100%',
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#f0f0f0',
    borderWidth: 1,
    borderColor: '#d9d9d9',
  },
});
