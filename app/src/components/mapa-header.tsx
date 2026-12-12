import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { CidadeItem } from '@/components/cidade-item';
import { NivelBadge } from '@/components/nivel-badge';
import { ThemedText } from '@/components/themed-text';
import { Fonts, NivelCores } from '@/constants/theme';
import { formatarHoraLocal, useRelogioLocal } from '@/hooks/use-relogio-local';
import { useTheme } from '@/hooks/use-theme';
import { textoIntensidade, textoMarcoTimeline, type ClimaLocalidade, type ClimaPonto } from '@/services/clima';
import { type Municipio } from '@/services/risco';

export type PainelHeader = 'busca' | 'alertas' | null;

/** Alturas usadas pelo mapa para não cobrir o Brasil (sem lista de busca). */
export const ALTURA_BARRA_RECOLHIDA = 48;
export const ALTURA_BARRA_EXPANDIDA = 132;

const ACENTO = '#0F766E';
const AO_VIVO = '#059669';

type Props = {
  busca: string;
  onBuscaChange: (texto: string) => void;
  resultados: Municipio[];
  onEscolherCidade: (municipio: Municipio) => void;
  resumo: { alerta: number; atencao: number; baixo: number };
  foco: Municipio | null;
  climaFoco?: ClimaPonto;
  onAbrirFoco: () => void;
  rotuloLocal: string | null;
  climaLocal: ClimaLocalidade | null;
  climaLocalCarregando: boolean;
  origemTexto: string;
  atualizando: boolean;
  onAtualizar: () => void;
  mostrarCadastro: boolean;
  onCadastrar: () => void;
  /** Avisa a tela do mapa quando a barra sobe/desce. */
  onRecolhidoChange?: (recolhido: boolean) => void;
};

/** Barra compacta do mapa: essencial na linha; detalhes sob demanda. */
export function MapaHeader({
  busca,
  onBuscaChange,
  resultados,
  onEscolherCidade,
  resumo,
  foco,
  climaFoco,
  onAbrirFoco,
  rotuloLocal,
  climaLocal,
  climaLocalCarregando,
  origemTexto,
  atualizando,
  onAtualizar,
  mostrarCadastro,
  onCadastrar,
  onRecolhidoChange,
}: Props) {
  const tema = useTheme();
  const agora = useRelogioLocal();
  const [recolhido, setRecolhido] = useState(true);
  const [painel, setPainel] = useState<PainelHeader>(null);
  const consultando = busca.trim().length > 0;
  const fundo = tema.background === '#000000' ? 'rgba(16, 18, 22, 0.94)' : 'rgba(252, 252, 253, 0.96)';

  useEffect(() => {
    onRecolhidoChange?.(recolhido);
  }, [recolhido, onRecolhidoChange]);

  function alternarRecolhido() {
    const proximo = !recolhido;
    setRecolhido(proximo);
    if (proximo) {
      setPainel(null);
      onBuscaChange('');
    }
  }

  function abrirBusca() {
    setRecolhido(false);
    setPainel('busca');
  }

  function abrirAlertas() {
    setRecolhido(false);
    setPainel('alertas');
    onBuscaChange('');
  }

  const resumoClima = textoClimaCompacto(climaLocal, climaLocalCarregando);

  return (
    <View style={[styles.painel, { backgroundColor: fundo, borderColor: tema.backgroundSelected }]}>
      {/* Linha única — sempre visível */}
      <View style={styles.barra}>
        <ThemedText style={[styles.hora, { fontFamily: Fonts.mono, color: tema.text }]}>
          {formatarHoraLocal(agora)}
        </ThemedText>

        <View style={[styles.divisor, { backgroundColor: tema.backgroundSelected }]} />

        <ThemedText type="small" style={styles.climaInline} numberOfLines={1}>
          {resumoClima}
        </ThemedText>

        <Pressable
          onPress={abrirBusca}
          style={[
            styles.chip,
            {
              backgroundColor: painel === 'busca' ? ACENTO : tema.backgroundElement,
            },
          ]}>
          <ThemedText type="smallBold" style={{ color: painel === 'busca' ? '#fff' : tema.text, fontSize: 12 }}>
            Buscar
          </ThemedText>
        </Pressable>

        <Pressable
          onPress={abrirAlertas}
          style={[
            styles.chip,
            {
              backgroundColor: painel === 'alertas' ? ACENTO : tema.backgroundElement,
              borderColor: resumo.alerta > 0 && painel !== 'alertas' ? NivelCores.alerta : 'transparent',
              borderWidth: StyleSheet.hairlineWidth,
            },
          ]}>
          <ThemedText type="smallBold" style={{ color: painel === 'alertas' ? '#fff' : tema.text, fontSize: 12 }}>
            Alertas{resumo.alerta > 0 ? ` · ${resumo.alerta}` : ''}
          </ThemedText>
        </Pressable>

        <Pressable
          onPress={alternarRecolhido}
          accessibilityLabel={recolhido ? 'Expandir painel' : 'Recolher painel'}
          style={[styles.chipToggle, { backgroundColor: tema.backgroundElement }]}>
          <ThemedText type="smallBold" style={{ color: tema.textSecondary, fontSize: 12 }}>
            {recolhido ? '▾' : '▴'}
          </ThemedText>
        </Pressable>
      </View>

      {/* Detalhes — só quando expandido */}
      {!recolhido ? (
        <View style={styles.detalhes}>
          <View style={styles.metaLinha}>
            {climaLocal && !climaLocalCarregando ? (
              <View style={[styles.selo, { backgroundColor: AO_VIVO }]}>
                <ThemedText style={styles.seloTexto}>AO VIVO</ThemedText>
              </View>
            ) : null}
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.endereco}>
              {rotuloLocal ?? 'Sem endereço cadastrado'}
            </ThemedText>
          </View>

          <View style={styles.metricas}>
            <MetricaMini rotulo="Temp" valor={climaLocal ? `${Math.round(climaLocal.temperaturaC)}°` : '—'} />
            <MetricaMini rotulo="Vento" valor={climaLocal ? `${Math.round(climaLocal.ventoKmh)} km/h` : '—'} />
            <MetricaMini rotulo="Umid." valor={climaLocal ? `${Math.round(climaLocal.umidadePct)}%` : '—'} />
            <MetricaMini
              rotulo="Chuva"
              valor={
                !climaLocal
                  ? '—'
                  : climaLocal.precipitacaoAtualMmH < 0.1
                    ? '0 mm/h'
                    : `${climaLocal.precipitacaoAtualMmH.toFixed(1)} mm/h`
              }
            />
          </View>

          {painel === 'busca' ? (
            <TextInput
              value={busca}
              onChangeText={onBuscaChange}
              placeholder="Nome da cidade"
              placeholderTextColor={tema.textSecondary}
              autoCorrect={false}
              autoFocus
              style={[styles.campo, { backgroundColor: tema.backgroundElement, color: tema.text }]}
            />
          ) : null}

          {painel === 'busca' && consultando ? (
            <FlatList
              data={resultados}
              keyExtractor={(m) => String(m.cod_ibge)}
              keyboardShouldPersistTaps="handled"
              style={styles.resultados}
              renderItem={({ item }) => <CidadeItem municipio={item} onPress={() => onEscolherCidade(item)} />}
              ListEmptyComponent={
                <ThemedText type="small" themeColor="textSecondary" style={styles.vazio}>
                  Nenhuma cidade encontrada.
                </ThemedText>
              }
            />
          ) : null}

          {painel === 'alertas' && !foco ? (
            <View style={styles.resumo}>
              <Contagem cor={NivelCores.alerta} valor={resumo.alerta} rotulo="alerta" />
              <Contagem cor={NivelCores.atencao} valor={resumo.atencao} rotulo="atenção" />
              <Contagem cor={NivelCores.baixo} valor={resumo.baixo} rotulo="baixo" />
            </View>
          ) : null}

          {foco && !consultando ? (
            <Pressable onPress={onAbrirFoco} style={[styles.ficha, { backgroundColor: tema.backgroundElement }]}>
              <View style={styles.fichaTexto}>
                <ThemedText type="smallBold">
                  {foco.nome} – {foco.uf}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {textoChuvaFicha(foco, climaFoco)}
                </ThemedText>
                {climaFoco?.timeline.map((marco) => (
                  <ThemedText key={marco.rotulo} type="small" themeColor="textSecondary">
                    {textoMarcoTimeline(marco)}
                  </ThemedText>
                ))}
              </View>
              <NivelBadge nivel={foco.nivel} />
            </Pressable>
          ) : null}

          <View style={styles.rodape}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.origem} numberOfLines={1}>
              {origemTexto}
            </ThemedText>
            <Pressable onPress={onAtualizar} disabled={atualizando}>
              <ThemedText type="linkPrimary" style={styles.linkCurto}>
                {atualizando ? '…' : 'Atualizar'}
              </ThemedText>
            </Pressable>
            {mostrarCadastro ? (
              <Pressable onPress={onCadastrar}>
                <ThemedText type="linkPrimary" style={styles.linkCurto}>
                  Cadastrar
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function textoClimaCompacto(clima: ClimaLocalidade | null, carregando: boolean): string {
  if (carregando && !clima) return 'Clima…';
  if (!clima) return 'Clima —';
  const chuva =
    clima.precipitacaoAtualMmH < 0.1 ? 'seca' : `${clima.precipitacaoAtualMmH.toFixed(1)} mm/h`;
  return `${Math.round(clima.temperaturaC)}° · ${Math.round(clima.ventoKmh)} km/h · ${chuva}`;
}

function MetricaMini({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={styles.metricaMini}>
      <ThemedText style={styles.metricaRotulo}>{rotulo}</ThemedText>
      <ThemedText type="smallBold" style={styles.metricaValor} numberOfLines={1}>
        {valor}
      </ThemedText>
    </View>
  );
}

function Contagem({ cor, valor, rotulo }: { cor: string; valor: number; rotulo: string }) {
  return (
    <View style={styles.contagem}>
      <View style={[styles.ponto, { backgroundColor: cor }]} />
      <ThemedText type="smallBold">{valor}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {rotulo}
      </ThemedText>
    </View>
  );
}

function textoChuvaFicha(municipio: Municipio, clima?: ClimaPonto) {
  const total =
    municipio.chuva_total_mm == null
      ? 'Sem medição de chuva'
      : `${Math.round(municipio.chuva_total_mm)} mm (obs + 48 h)`;
  if (!clima) return total;
  return `Agora: ${textoIntensidade(clima.intensidade)} · ${total}`;
}

const styles = StyleSheet.create({
  painel: {
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  barra: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: ALTURA_BARRA_RECOLHIDA,
  },
  hora: { fontSize: 15, fontWeight: '600', letterSpacing: 0.3 },
  divisor: { width: 1, height: 16, opacity: 0.9 },
  climaInline: { flex: 1, fontSize: 12, minWidth: 72 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipToggle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detalhes: {
    paddingHorizontal: 10,
    paddingBottom: 8,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(15, 118, 110, 0.18)',
  },
  metaLinha: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  selo: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  seloTexto: { color: '#fff', fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  endereco: { flex: 1, fontSize: 12 },
  metricas: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metricaMini: {
    flexGrow: 1,
    minWidth: 64,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  metricaRotulo: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: ACENTO,
  },
  metricaValor: { fontSize: 13, lineHeight: 16 },
  campo: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    fontSize: 15,
  },
  resultados: { maxHeight: 180 },
  vazio: { paddingVertical: 6 },
  resumo: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 2 },
  contagem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  ponto: { width: 7, height: 7, borderRadius: 4 },
  ficha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  fichaTexto: { flex: 1 },
  rodape: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  origem: { flex: 1, fontSize: 11 },
  linkCurto: { fontSize: 13, lineHeight: 18 },
});
