import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Cartao, comAlfa, TituloSecao } from '@/components/ui';
import { NivelCores, Painel } from '@/constants/theme';
import { NOME_REGIAO, REGIAO_DA_UF } from '@/constants/regioes';
import { historicoDe, mesAno, periodoAtlas, validacaoDaRegiao } from '@/services/historico';

const fmt = (n: number) => n.toLocaleString('pt-BR');

/** Histórico de desastres por chuva da cidade no Atlas Digital de Desastres (Sedec/MIDR). */
export function HistoricoCidade({ codIbge, nome }: { codIbge: number; nome: string }) {
  const h = historicoDe(codIbge);
  const periodo = periodoAtlas();

  if (!h || h.total === 0) {
    return (
      <Cartao>
        <TituloSecao>Histórico de desastres · Atlas {periodo}</TituloSecao>
        <Text style={styles.texto}>Nenhum desastre por chuva registrado em {nome} no Atlas desde 1991.</Text>
        <Text style={styles.fonte}>Fonte: Atlas Digital de Desastres no Brasil (Sedec/MIDR).</Text>
      </Cartao>
    );
  }

  const tipos = Object.entries(h.por_tipo).sort((a, b) => b[1] - a[1]);
  return (
    <Cartao>
      <TituloSecao>Histórico de desastres · Atlas {periodo}</TituloSecao>
      <View style={styles.destaque}>
        <Text style={styles.numero}>{fmt(h.total)}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.texto}>
            desastres por chuva registrados em {nome}
          </Text>
          <Text style={styles.sub}>
            {h.ultimos_10_anos} nos últimos 10 anos
            {h.ultimo ? ` · último: ${h.ultimo.tipo.toLowerCase()} em ${mesAno(h.ultimo.data)}` : ''}
          </Text>
        </View>
      </View>

      <View style={styles.chips}>
        {tipos.map(([tipo, n]) => (
          <View key={tipo} style={styles.chip}>
            <Text style={styles.chipTexto}>{tipo}</Text>
            <Text style={styles.chipNumero}>{n}</Text>
          </View>
        ))}
      </View>

      <View style={styles.linhas}>
        {h.meses_frequentes.length ? (
          <Linha rotulo="Meses com mais registros" valor={h.meses_frequentes.join(', ')} />
        ) : null}
        {h.desabrigados_desalojados > 0 ? (
          <Linha rotulo="Pessoas desabrigadas ou desalojadas" valor={fmt(h.desabrigados_desalojados)} />
        ) : null}
        {h.mortos > 0 ? <Linha rotulo="Mortes registradas" valor={fmt(h.mortos)} cor="#f87171" /> : null}
      </View>
      <Text style={styles.fonte}>Fonte: Atlas Digital de Desastres no Brasil (Sedec/MIDR), dados oficiais do S2iD.</Text>
    </Cartao>
  );
}

/** Como os limites foram calibrados e quanto eles acertaram nos desastres reais do Atlas. */
export function PorQueConfiar({ codIbge, uf }: { codIbge: number; uf: string }) {
  const [aberto, setAberto] = useState(false);
  const v = validacaoDaRegiao(REGIAO_DA_UF[uf] ?? 'S');
  const nomeRegiao = NOME_REGIAO[v.regiao as keyof typeof NOME_REGIAO] ?? 'Sul';
  const h = historicoDe(codIbge);
  return (
    <Cartao style={{ gap: 10 }}>
      <Pressable onPress={() => setAberto((a) => !a)} style={styles.cabecalhoAbrir} accessibilityRole="button">
        <TituloSecao>Como o risco é calculado</TituloSecao>
        <Text style={styles.abrir}>{aberto ? '−' : '+'}</Text>
      </Pressable>
      <Text style={styles.texto}>
        Somamos a chuva dos últimos 3 dias com a prevista para as próximas 48 h e comparamos com o histórico da
        cidade: atenção a partir do que só acontece em {100 - v.percentis.atencao}% dos dias, alerta em{' '}
        {100 - v.percentis.alerta}%.
      </Text>
      {aberto ? (
        <View style={{ gap: 10 }}>
          <View style={styles.metricas}>
            <Metrica valor={`${v.vespera.detectados_atencao_pct.toLocaleString('pt-BR')}%`} rotulo="dos desastres já estavam em atenção na véspera" cor={NivelCores.atencao} />
            <Metrica valor={`${v.vespera.detectados_alerta_pct.toLocaleString('pt-BR')}%`} rotulo="já estavam em alerta na véspera" cor={NivelCores.alerta} />
            <Metrica valor={`${v.dias_de_alerta_com_desastre_pct.toLocaleString('pt-BR')}%`} rotulo="dos alertas tiveram desastre em até 2 dias" cor={Painel.acento} />
          </View>
          <Text style={styles.sub}>
            Teste com {fmt(v.vespera.eventos)} desastres por chuva do Atlas no {nomeRegiao} (2020–2025) e a chuva
            medida pelas estações do INMET. Cada estação gera em média {v.alertas_por_estacao_por_ano} alertas por ano.
            {h?.estacao ? ` Os limites desta cidade vêm da estação ${h.estacao} do INMET, a ${h.estacao_km} km.` : ''}
          </Text>
        </View>
      ) : null}
    </Cartao>
  );
}

function Linha({ rotulo, valor, cor }: { rotulo: string; valor: string; cor?: string }) {
  return (
    <View style={styles.linha}>
      <Text style={styles.linhaRotulo}>{rotulo}</Text>
      <Text style={[styles.linhaValor, cor ? { color: cor } : null]}>{valor}</Text>
    </View>
  );
}

function Metrica({ valor, rotulo, cor }: { valor: string; rotulo: string; cor: string }) {
  return (
    <View style={[styles.metrica, { borderColor: comAlfa(cor, 0.35), backgroundColor: comAlfa(cor, 0.08) }]}>
      <Text style={[styles.metricaValor, { color: cor }]}>{valor}</Text>
      <Text style={styles.metricaRotulo}>{rotulo}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  destaque: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  numero: { color: Painel.textoForte, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
  texto: { color: Painel.texto, fontSize: 14, lineHeight: 20 },
  sub: { color: Painel.textoSecundario, fontSize: 12, lineHeight: 17 },
  fonte: { color: Painel.textoFraco, fontSize: 11 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Painel.cartaoAlto,
  },
  chipTexto: { color: Painel.texto, fontSize: 12 },
  chipNumero: { color: Painel.acento, fontSize: 12, fontWeight: '800' },
  linhas: { gap: 6 },
  linha: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  linhaRotulo: { color: Painel.textoSecundario, fontSize: 13, flexShrink: 1 },
  linhaValor: { color: Painel.texto, fontSize: 13, fontWeight: '700' },
  cabecalhoAbrir: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  abrir: { color: Painel.acento, fontSize: 20, fontWeight: '700', lineHeight: 20 },
  metricas: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  metrica: { flexGrow: 1, flexBasis: 140, borderRadius: 12, borderWidth: 1, padding: 10, gap: 2 },
  metricaValor: { fontSize: 22, fontWeight: '800' },
  metricaRotulo: { color: Painel.textoSecundario, fontSize: 11, lineHeight: 15 },
});
