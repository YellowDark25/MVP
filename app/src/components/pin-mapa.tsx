import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { NivelCores } from '@/constants/theme';

export type Ponto = { lat: number; lon: number };

type Props = { valor: Ponto | null; onChange: (p: Ponto) => void; versao?: number };

const REGIAO_SUL = { latitude: -27.6, longitude: -51.5, latitudeDelta: 9, longitudeDelta: 9 };

/** Mapa para marcar o local: toque para pôr o pin, arraste para ajustar. Na web: pin-mapa.web.tsx. */
export function PinMapa({ valor, onChange, versao = 0 }: Props) {
  const mapa = useRef<MapView>(null);
  const ultimaVersao = useRef(versao);

  // Quando o pin muda por fora (botão "usar minha localização"), centraliza nele
  useEffect(() => {
    if (valor && versao !== ultimaVersao.current) {
      ultimaVersao.current = versao;
      mapa.current?.animateToRegion(
        { latitude: valor.lat, longitude: valor.lon, latitudeDelta: 0.05, longitudeDelta: 0.05 },
        400,
      );
    }
  }, [valor, versao]);

  const inicial = valor
    ? { latitude: valor.lat, longitude: valor.lon, latitudeDelta: 0.05, longitudeDelta: 0.05 }
    : REGIAO_SUL;

  return (
    <View style={styles.caixa}>
      <MapView
        ref={mapa}
        style={StyleSheet.absoluteFill}
        initialRegion={inicial}
        mapType="satellite"
        onPress={(e) => onChange({ lat: e.nativeEvent.coordinate.latitude, lon: e.nativeEvent.coordinate.longitude })}>
        {valor && (
          <Marker
            coordinate={{ latitude: valor.lat, longitude: valor.lon }}
            draggable
            pinColor={NivelCores.alerta}
            onDragEnd={(e) => onChange({ lat: e.nativeEvent.coordinate.latitude, lon: e.nativeEvent.coordinate.longitude })}
          />
        )}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  caixa: { height: 280, borderRadius: 16, overflow: 'hidden' },
});
