import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Aviso } from '@/services/avisos';

const SOM_ALARME = require('../../assets/sounds/alarme.wav');

const NATIVO = Platform.OS !== 'web';
const CORES = {
  alerta: { base: '#b91c1c', escuro: '#5f0f0f' },
  atencao: { base: '#c2410c', escuro: '#6b1f06' },
} as const;

/**
 * Primeira tela de um aviso que acabou de chegar: tela inteira vermelha pulsando, exclamação,
 * som de alarme e vibração. Tocar na exclamação abre o aviso completo.
 */
export function AlarmeAviso({ aviso, onAbrir }: { aviso: Aviso; onAbrir: () => void }) {
  const insets = useSafeAreaInsets();
  const player = useAudioPlayer(SOM_ALARME);
  const [mudo, setMudo] = useState(false);
  const [pulso] = useState(() => new Animated.Value(0));
  const [pulso2] = useState(() => new Animated.Value(0));
  const [toque] = useState(() => new Animated.Value(0));
  const [fundo] = useState(() => new Animated.Value(0));
  const cores = aviso.nivel === 'alerta' ? CORES.alerta : CORES.atencao;

  useEffect(() => {
    const onda = (v: Animated.Value) =>
      Animated.loop(
        Animated.timing(v, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: NATIVO }),
      );
    const vaiVem = (v: Animated.Value, ms: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVO }),
          Animated.timing(v, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVO }),
        ]),
      );
    const anims = [
      onda(pulso),
      Animated.sequence([Animated.delay(800), onda(pulso2)]),
      vaiVem(toque, 520),
      vaiVem(fundo, 700),
    ];
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [pulso, pulso2, toque, fundo]);

  // Som em loop e vibração enquanto a tela de alarme estiver aberta (e não silenciada).
  useEffect(() => {
    if (mudo) return;
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => undefined);
    try {
      // eslint-disable-next-line react-hooks/immutability
      player.loop = true;
      player.seekTo(0);
      player.play();
    } catch {
      // sem áudio (ex.: navegador bloqueou): segue só com a parte visual
    }
    if (NATIVO) Vibration.vibrate([0, 600, 350, 600, 1200], true);
    return () => {
      try {
        player.pause();
      } catch {
        // player já liberado
      }
      if (NATIVO) Vibration.cancel();
    };
  }, [mudo, player]);

  const anel = (v: Animated.Value) => ({
    opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 2.3] }) }],
  });

  return (
    <View style={[styles.tela, { backgroundColor: cores.base }]}>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: cores.escuro, opacity: fundo.interpolate({ inputRange: [0, 1], outputRange: [0, 0.55] }) },
        ]}
      />

      <View style={[styles.topo, { paddingTop: insets.top + 12 }]}>
        {aviso.simulado ? (
          <View style={styles.tag}>
            <Text style={styles.tagTexto}>SIMULAÇÃO</Text>
          </View>
        ) : (
          <View />
        )}
        <Pressable
          onPress={() => setMudo((m) => !m)}
          hitSlop={10}
          style={({ pressed }) => [styles.mudo, pressed && { opacity: 0.7 }]}
          accessibilityLabel={mudo ? 'Ligar som do alarme' : 'Silenciar alarme'}
        >
          <Text style={styles.mudoTexto}>{mudo ? '🔇 Sem som' : '🔊 Silenciar'}</Text>
        </Pressable>
      </View>

      <View style={styles.centro}>
        <Text style={styles.chamada}>
          {aviso.nivel === 'alerta' ? 'ALERTA DE CHUVA EXTREMA' : 'ATENÇÃO: CHUVA FORTE'}
        </Text>
        <Text style={styles.cidade}>
          {aviso.nome} · {aviso.uf}
        </Text>

        <Pressable
          onPress={onAbrir}
          accessibilityRole="button"
          accessibilityLabel="Abrir o aviso completo"
          style={styles.alvo}
        >
          <Animated.View pointerEvents="none" style={[styles.anel, anel(pulso)]} />
          <Animated.View pointerEvents="none" style={[styles.anel, anel(pulso2)]} />
          <Animated.View
            style={[
              styles.circulo,
              { transform: [{ scale: toque.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] }) }] },
            ]}
          >
            <Text style={[styles.exclamacao, { color: cores.base }]}>!</Text>
          </Animated.View>
        </Pressable>

        <Animated.Text
          style={[
            styles.mao,
            { transform: [{ translateY: toque.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) }] },
          ]}
        >
          👆
        </Animated.Text>
        <Text style={styles.dica}>Toque no alerta para ver o que fazer</Text>
      </View>

      <View style={[styles.rodape, { paddingBottom: insets.bottom + 18 }]}>
        <Text style={styles.titulo} numberOfLines={2}>
          {aviso.titulo}
        </Text>
        <Text style={styles.fonte}>Observatório de Desastres</Text>
      </View>
    </View>
  );
}

const TAM = 168;

const styles = StyleSheet.create({
  tela: { flex: 1, justifyContent: 'space-between' },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18 },
  tag: { backgroundColor: 'rgba(0,0,0,0.28)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tagTexto: { color: '#fff', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  mudo: { backgroundColor: 'rgba(0,0,0,0.28)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  mudoTexto: { color: '#fff', fontSize: 13, fontWeight: '700' },
  centro: { alignItems: 'center', paddingHorizontal: 24 },
  chamada: { color: '#fff', fontSize: 22, fontWeight: '900', letterSpacing: 1.2, textAlign: 'center' },
  cidade: { color: 'rgba(255,255,255,0.88)', fontSize: 16, fontWeight: '600', marginTop: 6, marginBottom: 46 },
  alvo: { width: TAM, height: TAM, alignItems: 'center', justifyContent: 'center' },
  anel: { position: 'absolute', width: TAM, height: TAM, borderRadius: TAM / 2, backgroundColor: '#fff' },
  circulo: {
    width: TAM,
    height: TAM,
    borderRadius: TAM / 2,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  exclamacao: { fontSize: 118, fontWeight: '900', lineHeight: 130, marginTop: -4 },
  mao: { fontSize: 46, marginTop: 34 },
  dica: { color: '#fff', fontSize: 17, fontWeight: '800', marginTop: 6, textAlign: 'center' },
  rodape: { paddingHorizontal: 24, alignItems: 'center', gap: 6 },
  titulo: { color: 'rgba(255,255,255,0.92)', fontSize: 15, fontWeight: '600', textAlign: 'center' },
  fonte: { color: 'rgba(255,255,255,0.6)', fontSize: 12 },
});
