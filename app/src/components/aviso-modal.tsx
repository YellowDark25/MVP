import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlarmeAviso } from '@/components/aviso-alarme';
import { corDoNivel } from '@/components/nivel-badge';
import { BarraChuva, comAlfa, NivelPill, NumerosChuva } from '@/components/ui';
import { Painel } from '@/constants/theme';
import type { Aviso } from '@/services/avisos';

/** Pop-up do aviso: situação, chance histórica, riscos, como se preparar, se não der para sair e ajuda. */
export function AvisoModal({ aviso, onFechar }: { aviso: Aviso | null; onFechar: () => void }) {
  if (!aviso) return null;
  return <AvisoTela key={`${aviso.cod_ibge}|${aviso.recebido_em ?? ''}`} aviso={aviso} onFechar={onFechar} />;
}

/** Aviso que acabou de chegar (últimos 10 min) começa pela tela de alarme; um aberto da lista vai direto ao texto. */
function chegouAgora(aviso: Aviso): boolean {
  const t = aviso.recebido_em ? Date.parse(aviso.recebido_em) : NaN;
  return Number.isFinite(t) && Date.now() - t < 10 * 60 * 1000;
}

function AvisoTela({ aviso, onFechar }: { aviso: Aviso; onFechar: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [alarme, setAlarme] = useState(() => chegouAgora(aviso));
  const cor = corDoNivel(aviso.nivel);
  const n = aviso.numeros;

  if (alarme) {
    return (
      <Modal visible animationType="fade" statusBarTranslucent onRequestClose={() => setAlarme(false)}>
        <AlarmeAviso aviso={aviso} onAbrir={() => setAlarme(false)} />
      </Modal>
    );
  }

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onFechar}>
      <View style={styles.fundo}>
        <View
          style={[
            styles.caixa,
            { marginTop: insets.top + 12, marginBottom: insets.bottom + 12, borderColor: comAlfa(cor, 0.6) },
          ]}
        >
          <View style={[styles.faixa, { backgroundColor: cor }]} />
          <ScrollView contentContainerStyle={styles.conteudo}>
            <View style={styles.topo}>
              <NivelPill nivel={aviso.nivel} grande />
              <Pressable onPress={onFechar} hitSlop={12} accessibilityLabel="Fechar aviso">
                <Text style={styles.fechar}>✕</Text>
              </Pressable>
            </View>
            {aviso.simulado ? (
              <View style={styles.simulado}>
                <Text style={styles.simuladoTexto}>Simulação de demonstração · números não reais</Text>
              </View>
            ) : null}
            <Text style={styles.titulo}>{aviso.titulo}</Text>
            <Text style={styles.texto}>{aviso.resumo}</Text>

            <View style={[styles.chance, { borderColor: comAlfa(cor, 0.45), backgroundColor: comAlfa(cor, 0.1) }]}>
              {aviso.chance.pct != null ? (
                <Text style={[styles.chanceNumero, { color: cor }]}>{aviso.chance.pct.toLocaleString('pt-BR')}%</Text>
              ) : null}
              <Text style={styles.chanceTexto}>{aviso.chance.texto}</Text>
            </View>

            <NumerosChuva
              obs={n.chuva_obs_mm}
              prev={n.chuva_prev_48h_mm}
              total={n.chuva_total_mm}
              nivel={aviso.nivel}
            />
            <BarraChuva
              total={n.chuva_total_mm}
              atencao={n.limiar_atencao_mm}
              alerta={n.limiar_alerta_mm}
              nivel={aviso.nivel}
            />

            <Secao titulo="O que pode acontecer" itens={aviso.riscos} />
            {aviso.sinais_deslizamento.length ? (
              <Secao titulo="Sinais de deslizamento: saia na hora" itens={aviso.sinais_deslizamento} />
            ) : null}
            <Secao titulo="Como se preparar agora" itens={aviso.preparar} />
            <Secao titulo="Se não conseguir sair a tempo" itens={aviso.se_nao_conseguir_sair} destaque />

            <Text style={styles.secaoTitulo}>Onde pedir ajuda</Text>
            <View style={styles.ajuda}>
              {aviso.ajuda.map((a) => (
                <Pressable
                  key={a.telefone}
                  onPress={() => Linking.openURL(`tel:${a.telefone}`)}
                  style={({ pressed }) => [styles.botaoAjuda, pressed && { opacity: 0.8 }]}
                >
                  <Text style={styles.ajudaNumero}>{a.telefone}</Text>
                  <Text style={styles.ajudaNome}>{a.nome}</Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              onPress={() => {
                onFechar();
                router.push({ pathname: '/cidade/[cod]', params: { cod: String(aviso.cod_ibge) } });
              }}
              style={({ pressed }) => [styles.botao, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.botaoTexto}>Ver {aviso.nome} no app</Text>
            </Pressable>
            <Text style={styles.rodape}>
              Aviso do Observatório de Desastres. Complementa, mas não substitui, a Defesa Civil: siga sempre as
              orientações oficiais.
            </Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Secao({ titulo, itens, destaque = false }: { titulo: string; itens: string[]; destaque?: boolean }) {
  if (!itens.length) return null;
  return (
    <View style={[styles.secao, destaque && styles.secaoDestaque]}>
      <Text style={styles.secaoTitulo}>{titulo}</Text>
      {itens.map((t) => (
        <View key={t} style={styles.item}>
          <Text style={styles.marcador}>•</Text>
          <Text style={styles.itemTexto}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: 'rgba(2, 6, 23, 0.72)', paddingHorizontal: 12, alignItems: 'center' },
  caixa: {
    flex: 1,
    width: '100%',
    maxWidth: 560,
    backgroundColor: Painel.cartao,
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  faixa: { height: 5 },
  conteudo: { padding: 18, gap: 14 },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fechar: { color: Painel.textoSecundario, fontSize: 20 },
  titulo: { color: Painel.textoForte, fontSize: 22, fontWeight: '800', lineHeight: 28 },
  simulado: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(148, 163, 184, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.35)',
  },
  simuladoTexto: { color: Painel.textoSecundario, fontSize: 11, fontWeight: '700' },
  texto: { color: Painel.texto, fontSize: 15, lineHeight: 22 },
  chance: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 14, padding: 12 },
  chanceNumero: { fontSize: 30, fontWeight: '800' },
  chanceTexto: { color: Painel.texto, fontSize: 13, lineHeight: 18, flex: 1 },
  secao: { gap: 6 },
  secaoDestaque: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(214, 69, 65, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(214, 69, 65, 0.3)',
  },
  secaoTitulo: { color: Painel.textoForte, fontSize: 15, fontWeight: '800' },
  item: { flexDirection: 'row', gap: 8 },
  marcador: { color: Painel.acento, fontSize: 15, lineHeight: 21 },
  itemTexto: { color: Painel.texto, fontSize: 14, lineHeight: 21, flex: 1 },
  ajuda: { flexDirection: 'row', gap: 8 },
  botaoAjuda: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: Painel.cartaoAlto,
    borderWidth: 1,
    borderColor: Painel.borda,
  },
  ajudaNumero: { color: Painel.textoForte, fontSize: 20, fontWeight: '800' },
  ajudaNome: { color: Painel.textoSecundario, fontSize: 12 },
  botao: { backgroundColor: Painel.acentoForte, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  botaoTexto: { color: '#fff', fontSize: 15, fontWeight: '700' },
  rodape: { color: Painel.textoFraco, fontSize: 11, lineHeight: 16, textAlign: 'center' },
});
