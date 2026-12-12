import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { EstadoRadar } from '@/hooks/use-radar-chuva';
import { horaDoQuadro } from '@/services/radar-chuva';

type Props = {
  radar: EstadoRadar;
  /** Liga/desliga as nuvens de tempestade por satélite (só a web passa). */
  nuvens?: { ativo: boolean; alternar: () => void };
  /** Canto do mapa onde o selo fica. Padrão: esquerda. */
  lado?: 'esquerda' | 'direita';
  /** Ajuste de posição (ex.: subir acima da barra de abas no iOS). */
  style?: StyleProp<ViewStyle>;
};

/** Cores de chuva do esquema Universal Blue do RainViewer, de 15 a 50 dBZ (tabela oficial da API). */
const CORES_ESCALA = ['#88ddee', '#00a3e0', '#0077aa', '#005588', '#ffee00', '#ffaa00', '#ff4400', '#c10000'];

/** Selo no canto do mapa: play/pausa da animação, horário da imagem, linha do tempo e escala de cores. */
export function SeloRadar({ radar, nuvens, lado = 'esquerda', style }: Props) {
  const canto = lado === 'direita' ? styles.direita : styles.esquerda;
  const { quadro, quadros, indice, tocando, alternar, erro } = radar;
  if (!quadro && !erro) return null;
  if (!quadro) {
    return (
      <View style={[styles.selo, canto, style]} pointerEvents="none">
        <View style={styles.linha}>
          <View style={[styles.ponto, { backgroundColor: '#94a3b8' }]} />
          <Text style={styles.titulo}>Radar indisponível</Text>
        </View>
      </View>
    );
  }

  const ultimo = quadros[quadros.length - 1];
  const minutosAtras = ultimo ? Math.round((ultimo.horario.getTime() - quadro.horario.getTime()) / 60_000) : 0;
  const rotulo = minutosAtras <= 0 ? 'agora' : `há ${formatarAtras(minutosAtras)}`;

  return (
    <View style={[styles.selo, canto, style]}>
      <View style={styles.linha}>
        <Pressable
          onPress={alternar}
          accessibilityRole="button"
          accessibilityLabel={tocando ? 'Pausar animação do radar' : 'Animar as últimas 2 horas do radar'}
          style={({ pressed }) => [styles.botao, pressed && styles.botaoPressionado]}
          hitSlop={8}
        >
          {tocando ? <IconePausa /> : <IconePlay />}
        </Pressable>
        <View style={styles.textos}>
          <Text style={styles.titulo}>
            Radar · {horaDoQuadro(quadro)} <Text style={styles.sub}>({rotulo})</Text>
          </Text>
          <View style={styles.trilho}>
            {quadros.map((q, i) => (
              <View
                key={q.urlTemplate}
                style={[styles.marca, i === indice && styles.marcaAtual, i < indice && styles.marcaPassada]}
              />
            ))}
          </View>
        </View>
      </View>
      <View style={styles.linha}>
        <Text style={styles.escalaTexto}>fraca</Text>
        <View style={styles.escala}>
          {CORES_ESCALA.map((cor) => (
            <View key={cor} style={[styles.faixa, { backgroundColor: cor }]} />
          ))}
        </View>
        <Text style={styles.escalaTexto}>forte</Text>
      </View>
      {nuvens ? (
        <Pressable onPress={nuvens.alternar} style={styles.linha} accessibilityRole="switch" accessibilityState={{ checked: nuvens.ativo }}>
          <View style={[styles.caixa, nuvens.ativo && styles.caixaAtiva]}>{nuvens.ativo ? <Text style={styles.check}>✓</Text> : null}</View>
          <Text style={styles.escalaTexto}>
            Nuvens de tempestade <Text style={{ color: '#c4b5fd' }}>■</Text> (satélite)
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function formatarAtras(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

/** Triângulo feito com bordas: funciona igual na web e no celular, sem biblioteca de ícones. */
function IconePlay() {
  return <View style={styles.play} />;
}

function IconePausa() {
  return (
    <View style={styles.pausa}>
      <View style={styles.barraPausa} />
      <View style={styles.barraPausa} />
    </View>
  );
}

const styles = StyleSheet.create({
  selo: {
    position: 'absolute',
    bottom: 28,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    gap: 7,
    zIndex: 500,
  },
  esquerda: { left: 12 },
  direita: { right: 12 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  textos: { gap: 5 },
  ponto: { width: 7, height: 7, borderRadius: 4 },
  titulo: { color: '#e2e8f0', fontSize: 12, fontWeight: '600' },
  sub: { color: '#94a3b8', fontWeight: '400' },
  botao: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#0ea5e9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoPressionado: { opacity: 0.75 },
  play: {
    marginLeft: 3,
    width: 0,
    height: 0,
    borderTopWidth: 6,
    borderBottomWidth: 6,
    borderLeftWidth: 10,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: '#fff',
  },
  pausa: { flexDirection: 'row', gap: 3 },
  barraPausa: { width: 3, height: 11, borderRadius: 1, backgroundColor: '#fff' },
  trilho: { flexDirection: 'row', gap: 2 },
  marca: { width: 9, height: 3, borderRadius: 2, backgroundColor: 'rgba(148, 163, 184, 0.35)' },
  marcaPassada: { backgroundColor: 'rgba(34, 211, 238, 0.55)' },
  marcaAtual: { backgroundColor: '#22d3ee' },
  escala: { flexDirection: 'row', borderRadius: 3, overflow: 'hidden' },
  faixa: { width: 12, height: 6 },
  escalaTexto: { color: '#94a3b8', fontSize: 10 },
  caixa: { width: 13, height: 13, borderRadius: 3, borderWidth: 1, borderColor: '#64748b', alignItems: 'center', justifyContent: 'center' },
  caixaAtiva: { backgroundColor: '#0ea5e9', borderColor: '#0ea5e9' },
  check: { color: '#fff', fontSize: 9, fontWeight: '800', lineHeight: 11 },
});
