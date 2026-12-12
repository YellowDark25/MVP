/**
 * Peças visuais das telas (Buscar, Meu local, Seguidas, Cidade), no mesmo estilo dos painéis do mapa:
 * fundo azul-escuro, cartões com borda suave e acento ciano. Sem biblioteca de ícones, para
 * ficar igual na web, no Android e no iOS.
 */
import type { ReactNode } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { corDoNivel } from '@/components/nivel-badge';
import { NivelCores, Painel, TopoAbasWeb } from '@/constants/theme';
import { textoNivel, type Nivel } from '@/services/risco';

/** '#D64541' + 0.2 → 'rgba(214,69,65,0.2)' */
export function comAlfa(hex: string, alfa: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alfa})`;
}

export function mm(valor: number | null | undefined): string {
  return valor == null ? '—' : `${Math.round(valor)} mm`;
}

/** Frase curta que explica o nível para quem não conhece os limites. */
export function explicacaoNivel(nivel: Nivel): string {
  if (nivel === 'alerta') return 'Chuva acima do limite de alerta da cidade. Risco alto de alagamentos e deslizamentos.';
  if (nivel === 'atencao') return 'Chuva acima do normal para a cidade. Fique de olho nos avisos.';
  if (nivel === 'baixo') return 'Chuva dentro do esperado para a cidade.';
  return 'Ainda sem dados suficientes para avaliar.';
}

/** Espaço do topo (área segura + abas da web) e largura máxima centralizada na web. */
export function useMargensTela() {
  const insets = useSafeAreaInsets();
  return { topo: insets.top + TopoAbasWeb + 12, base: insets.bottom + 96 };
}

export function Cabecalho({ titulo, subtitulo, direita }: { titulo: string; subtitulo?: string; direita?: ReactNode }) {
  return (
    <View style={estilos.cabecalho}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={estilos.titulo}>{titulo}</Text>
        {subtitulo ? <Text style={estilos.subtitulo}>{subtitulo}</Text> : null}
      </View>
      {direita}
    </View>
  );
}

export function Cartao({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[estilos.cartao, style]}>{children}</View>;
}

export function TituloSecao({ children }: { children: ReactNode }) {
  return <Text style={estilos.tituloSecao}>{children}</Text>;
}

/** Selo do nível com fundo tingido e bolinha, mais leve que o bloco chapado. */
export function NivelPill({ nivel, grande = false }: { nivel: Nivel; grande?: boolean }) {
  const cor = corDoNivel(nivel);
  return (
    <View
      style={[
        estilos.pill,
        grande && estilos.pillGrande,
        { backgroundColor: comAlfa(cor, 0.16), borderColor: comAlfa(cor, 0.45) },
      ]}
    >
      <View style={[estilos.pillPonto, grande && estilos.pillPontoGrande, { backgroundColor: cor }]} />
      <Text style={[estilos.pillTexto, grande && estilos.pillTextoGrande, { color: clarear(cor) }]}>{textoNivel(nivel)}</Text>
    </View>
  );
}

/** Três números lado a lado: chuva medida, prevista e total. */
export function NumerosChuva({
  obs,
  prev,
  total,
  nivel,
}: {
  obs: number | null | undefined;
  prev: number | null | undefined;
  total: number | null | undefined;
  nivel: Nivel;
}) {
  return (
    <View style={estilos.numeros}>
      <Numero rotulo="Últimos 3 dias" valor={obs} />
      <Numero rotulo="Próximas 48 h" valor={prev} />
      <Numero rotulo="Total em 5 dias" valor={total} cor={nivel ? clarear(corDoNivel(nivel)) : undefined} destaque />
    </View>
  );
}

function Numero({ rotulo, valor, cor, destaque = false }: { rotulo: string; valor: number | null | undefined; cor?: string; destaque?: boolean }) {
  return (
    <View style={[estilos.numero, destaque && estilos.numeroDestaque]}>
      <Text style={[estilos.numeroValor, cor ? { color: cor } : null]}>
        {valor == null ? '—' : Math.round(valor)}
        {valor == null ? '' : <Text style={estilos.numeroUnidade}> mm</Text>}
      </Text>
      <Text style={estilos.numeroRotulo}>{rotulo}</Text>
    </View>
  );
}

/**
 * Barra da chuva total contra os limites da cidade, com marcas de atenção e alerta.
 * `compacta` é a versão fininha das listas.
 */
export function BarraChuva({
  total,
  atencao,
  alerta,
  nivel,
  compacta = false,
}: {
  total: number | null | undefined;
  atencao: number | null | undefined;
  alerta: number | null | undefined;
  nivel: Nivel;
  compacta?: boolean;
}) {
  if (alerta == null || atencao == null) return null;
  const escala = Math.max(alerta * 1.25, (total ?? 0) * 1.05, 1);
  const pct = (v: number) => `${Math.min(100, (v / escala) * 100)}%` as const;
  const cor = corDoNivel(nivel);
  return (
    <View style={{ gap: 8 }}>
      <View style={[estilos.trilho, compacta && estilos.trilhoCompacto]}>
        <View style={[estilos.preenchido, { width: pct(total ?? 0), backgroundColor: cor }]} />
        <View style={[estilos.marca, { left: pct(atencao), backgroundColor: NivelCores.atencao }]} />
        <View style={[estilos.marca, { left: pct(alerta), backgroundColor: NivelCores.alerta }]} />
      </View>
      {compacta ? null : (
        <View style={estilos.legenda}>
          <Legenda cor={NivelCores.atencao} texto={`Atenção a partir de ${mm(atencao)}`} />
          <Legenda cor={NivelCores.alerta} texto={`Alerta a partir de ${mm(alerta)}`} />
        </View>
      )}
    </View>
  );
}

function Legenda({ cor, texto }: { cor: string; texto: string }) {
  return (
    <View style={estilos.legendaItem}>
      <View style={[estilos.legendaMarca, { backgroundColor: cor }]} />
      <Text style={estilos.legendaTexto}>{texto}</Text>
    </View>
  );
}

export function Botao({
  titulo,
  onPress,
  variante = 'primario',
  icone,
  style,
}: {
  titulo: string;
  onPress: () => void;
  variante?: 'primario' | 'secundario' | 'perigo' | 'perigoCheio';
  icone?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const v = VARIANTES[variante];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [estilos.botao, v.caixa, pressed && { opacity: 0.8, transform: [{ scale: 0.99 }] }, style]}
    >
      {icone ? <Text style={[estilos.botaoIcone, v.texto]}>{icone}</Text> : null}
      <Text style={[estilos.botaoTexto, v.texto]}>{titulo}</Text>
    </Pressable>
  );
}

const VARIANTES = {
  primario: { caixa: { backgroundColor: Painel.acentoForte }, texto: { color: '#ffffff' } },
  secundario: { caixa: { backgroundColor: Painel.cartaoAlto, borderWidth: 1, borderColor: Painel.borda }, texto: { color: Painel.texto } },
  perigo: { caixa: { backgroundColor: 'transparent', borderWidth: 1, borderColor: comAlfa(NivelCores.alerta, 0.5) }, texto: { color: '#f87171' } },
  perigoCheio: { caixa: { backgroundColor: NivelCores.alerta }, texto: { color: '#ffffff' } },
} as const;

/** Campo de busca com lupa desenhada e botão de limpar. */
export function CampoBusca({ value, onChangeText, ...resto }: TextInputProps & { value: string; onChangeText: (t: string) => void }) {
  return (
    <View style={estilos.busca}>
      <View style={estilos.lupa}>
        <View style={estilos.lupaAro} />
        <View style={estilos.lupaCabo} />
      </View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholderTextColor={Painel.textoFraco}
        autoCorrect={false}
        style={estilos.buscaCampo}
        {...resto}
      />
      {value ? (
        <Pressable onPress={() => onChangeText('')} hitSlop={10} accessibilityLabel="Limpar busca">
          <Text style={estilos.limpar}>✕</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Botão-filtro com contagem (ex.: “Alerta 65”). */
export function Filtro({
  rotulo,
  contagem,
  cor,
  ativo,
  onPress,
}: {
  rotulo: string;
  contagem?: number;
  cor?: string;
  ativo: boolean;
  onPress: () => void;
}) {
  const base = cor ?? Painel.acento;
  return (
    <Pressable
      onPress={onPress}
      style={[
        estilos.filtro,
        ativo ? { backgroundColor: comAlfa(base, 0.18), borderColor: comAlfa(base, 0.6) } : null,
      ]}
    >
      {cor ? <View style={[estilos.pillPonto, { backgroundColor: cor }]} /> : null}
      <Text style={[estilos.filtroTexto, ativo && { color: Painel.textoForte }]}>{rotulo}</Text>
      {contagem != null ? <Text style={[estilos.filtroContagem, ativo && { color: clarear(base) }]}>{contagem}</Text> : null}
    </Pressable>
  );
}

/** Estado vazio com um círculo de ícone, texto e ação opcional. */
export function Vazio({ icone, titulo, texto, acao }: { icone: string; titulo: string; texto: string; acao?: ReactNode }) {
  return (
    <View style={estilos.vazio}>
      <View style={estilos.vazioIcone}>
        <Text style={estilos.vazioIconeTexto}>{icone}</Text>
      </View>
      <Text style={estilos.vazioTitulo}>{titulo}</Text>
      <Text style={estilos.vazioTexto}>{texto}</Text>
      {acao}
    </View>
  );
}

/** Linha rótulo → valor dos cartões de dados. */
export function LinhaDado({ rotulo, valor, ultima = false }: { rotulo: string; valor: string; ultima?: boolean }) {
  return (
    <View style={[estilos.linhaDado, ultima && { borderBottomWidth: 0 }]}>
      <Text style={estilos.linhaRotulo}>{rotulo}</Text>
      <Text style={estilos.linhaValor} numberOfLines={1}>
        {valor}
      </Text>
    </View>
  );
}

/** Versão mais clara da cor do nível, legível sobre o fundo escuro. */
export function clarear(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const c = (v: number) => Math.round(v + (255 - v) * 0.35);
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

export const larguraConteudo: ViewStyle = {
  width: '100%',
  maxWidth: 720,
  alignSelf: 'center',
};

const estilos = StyleSheet.create({
  cabecalho: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, paddingHorizontal: 16, paddingBottom: 12 },
  titulo: { color: Painel.textoForte, fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  subtitulo: { color: Painel.textoSecundario, fontSize: 14 },
  cartao: {
    backgroundColor: Painel.cartao,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Painel.borda,
    padding: 16,
    gap: 12,
  },
  tituloSecao: {
    color: Painel.textoSecundario,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillGrande: { paddingHorizontal: 14, paddingVertical: 7, gap: 8 },
  pillPonto: { width: 7, height: 7, borderRadius: 4 },
  pillPontoGrande: { width: 10, height: 10, borderRadius: 5 },
  pillTexto: { fontSize: 12, fontWeight: '700' },
  pillTextoGrande: { fontSize: 16 },
  numeros: { flexDirection: 'row', gap: 8 },
  numero: {
    flex: 1,
    backgroundColor: Painel.cartaoAlto,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 10,
    gap: 4,
  },
  numeroDestaque: { borderWidth: 1, borderColor: Painel.borda },
  numeroValor: { color: Painel.textoForte, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  numeroUnidade: { color: Painel.textoSecundario, fontSize: 12, fontWeight: '600' },
  numeroRotulo: { color: Painel.textoSecundario, fontSize: 11 },
  trilho: { height: 10, borderRadius: 5, backgroundColor: Painel.cartaoAlto, overflow: 'hidden' },
  trilhoCompacto: { height: 4, borderRadius: 2 },
  preenchido: { height: '100%', borderRadius: 5 },
  // Contorno escuro nas marcas para continuarem visíveis quando a barra já passou delas.
  marca: { position: 'absolute', top: 0, bottom: 0, width: 4, marginLeft: -2, borderLeftWidth: 1, borderRightWidth: 1, borderColor: Painel.cartao },
  legenda: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  legendaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendaMarca: { width: 3, height: 10, borderRadius: 1 },
  legendaTexto: { color: Painel.textoSecundario, fontSize: 12 },
  botao: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  botaoIcone: { fontSize: 16, fontWeight: '700' },
  botaoTexto: { fontSize: 15, fontWeight: '700' },
  busca: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    paddingHorizontal: 14,
    backgroundColor: Painel.cartao,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Painel.borda,
  },
  buscaCampo: {
    flex: 1,
    color: Painel.textoForte,
    fontSize: 16,
    paddingVertical: Platform.OS === 'ios' ? 13 : 10,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  lupa: { width: 16, height: 16 },
  lupaAro: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: Painel.textoSecundario },
  lupaCabo: {
    position: 'absolute',
    width: 6,
    height: 2,
    borderRadius: 1,
    backgroundColor: Painel.textoSecundario,
    right: -1,
    bottom: 1,
    transform: [{ rotate: '45deg' }],
  },
  limpar: { color: Painel.textoSecundario, fontSize: 14 },
  filtro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Painel.borda,
    backgroundColor: Painel.cartao,
  },
  filtroTexto: { color: Painel.textoSecundario, fontSize: 13, fontWeight: '600' },
  filtroContagem: { color: Painel.textoFraco, fontSize: 13, fontWeight: '700' },
  vazio: { alignItems: 'center', gap: 10, paddingHorizontal: 32, paddingVertical: 48 },
  vazioIcone: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: comAlfa(Painel.acento, 0.12),
    borderWidth: 1,
    borderColor: comAlfa(Painel.acento, 0.35),
    marginBottom: 4,
  },
  vazioIconeTexto: { fontSize: 26, color: Painel.acento },
  vazioTitulo: { color: Painel.textoForte, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  vazioTexto: { color: Painel.textoSecundario, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  linhaDado: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Painel.borda,
  },
  linhaRotulo: { color: Painel.textoSecundario, fontSize: 14 },
  linhaValor: { color: Painel.texto, fontSize: 14, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
});
