import { Stack, useLocalSearchParams } from 'expo-router';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  BarraChuva,
  Botao,
  Cartao,
  explicacaoNivel,
  larguraConteudo,
  NivelPill,
  NumerosChuva,
  TituloSecao,
} from '@/components/ui';
import { HistoricoCidade, PorQueConfiar } from '@/components/historico-cidade';
import { TELEFONE_DEFESA_CIVIL } from '@/config';
import { NOME_UF } from '@/constants/regioes';
import { Painel } from '@/constants/theme';
import { useRisco } from '@/context/risco-context';
import { dataSimulacao } from '@/services/risco';


export default function CidadeScreen() {
  const { cod = '' } = useLocalSearchParams<{ cod?: string }>();
  const { porCodigo, seguidas, alternarSeguir, doc } = useRisco();
  const m = porCodigo.get(Number(cod));

  const cabecalho = (
    <Stack.Screen
      options={{
        // O nome já aparece grande no topo da tela.
        title: '',
        headerStyle: { backgroundColor: Painel.fundo },
        headerTintColor: Painel.textoForte,
        headerShadowVisible: false,
      }}
    />
  );

  if (!m) {
    return (
      <View style={[styles.tela, styles.centro]}>
        {cabecalho}
        <Text style={styles.explicacao}>Cidade não encontrada.</Text>
      </View>
    );
  }

  const seguindo = seguidas.includes(m.cod_ibge);
  const atualizado = doc
    ? new Date(doc.atualizado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
    : null;

  return (
    <ScrollView style={styles.tela} contentContainerStyle={[larguraConteudo, styles.conteudo]}>
      {cabecalho}

      <View style={styles.hero}>
        <Text style={styles.nome}>{m.nome}</Text>
        <Text style={styles.estado}>{NOME_UF[m.uf] ?? m.uf}</Text>
      </View>

      <Cartao>
        <View style={styles.linhaTopo}>
          <TituloSecao>Risco nas próximas 48 h</TituloSecao>
          {seguindo ? <Text style={styles.seguindo}>★ Seguindo</Text> : null}
        </View>
        <NivelPill nivel={m.nivel} grande />
        <Text style={styles.explicacao}>{explicacaoNivel(m.nivel)}</Text>
        <NumerosChuva obs={m.chuva_obs_mm} prev={m.chuva_prev_48h_mm} total={m.chuva_total_mm} nivel={m.nivel} />
        <BarraChuva total={m.chuva_total_mm} atencao={m.limiar_atencao_mm} alerta={m.limiar_alerta_mm} nivel={m.nivel} />
        <Text style={styles.rodape}>
          Os limites foram calculados com o histórico de chuva desta cidade.
          {dataSimulacao(doc) ? ` Simulação de ${dataSimulacao(doc)}.` : atualizado ? ` Atualizado em ${atualizado}.` : ''}
        </Text>
      </Cartao>

      <HistoricoCidade codIbge={m.cod_ibge} nome={m.nome} />

      <Botao
        titulo={seguindo ? 'Deixar de seguir' : 'Seguir esta cidade'}
        icone={seguindo ? '☆' : '★'}
        variante={seguindo ? 'secundario' : 'primario'}
        onPress={() => alternarSeguir(m.cod_ibge)}
      />
      {!seguindo ? (
        <Text style={styles.dica}>Você recebe um aviso quando {m.nome} entrar em atenção ou alerta.</Text>
      ) : null}
      <Botao
        titulo={`Ligar para a Defesa Civil (${TELEFONE_DEFESA_CIVIL})`}
        icone="☎"
        variante="secundario"
        onPress={() => Linking.openURL(`tel:${TELEFONE_DEFESA_CIVIL}`)}
      />

      <PorQueConfiar codIbge={m.cod_ibge} uf={m.uf} />

      <View style={styles.aviso}>
        <Text style={styles.avisoTexto}>
          Este aviso é experimental e complementa, mas não substitui, os alertas oficiais da Defesa Civil.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: Painel.fundo },
  centro: { alignItems: 'center', justifyContent: 'center' },
  conteudo: { padding: 16, gap: 14, paddingBottom: 48 },
  hero: { gap: 2, paddingTop: 4, paddingBottom: 4 },
  nome: { color: Painel.textoForte, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  estado: { color: Painel.textoSecundario, fontSize: 15 },
  linhaTopo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  seguindo: { color: Painel.acento, fontSize: 12, fontWeight: '700' },
  explicacao: { color: Painel.texto, fontSize: 14, lineHeight: 20 },
  rodape: { color: Painel.textoFraco, fontSize: 12, lineHeight: 17 },
  dica: { color: Painel.textoSecundario, fontSize: 13, textAlign: 'center', marginTop: -6 },
  aviso: {
    borderRadius: 14,
    padding: 14,
    backgroundColor: 'rgba(230, 161, 0, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(230, 161, 0, 0.25)',
  },
  avisoTexto: { color: '#e5c178', fontSize: 13, lineHeight: 18 },
});
