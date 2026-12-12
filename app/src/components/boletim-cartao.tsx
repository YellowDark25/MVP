import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Cartao, comAlfa, TituloSecao } from '@/components/ui';
import { NivelCores, Painel } from '@/constants/theme';
import { useRisco } from '@/context/risco-context';
import { buscarBoletim, type RespostaBoletim, type SituacaoEstado } from '@/services/boletim';

const COR: Record<SituacaoEstado, string> = {
  alerta: NivelCores.alerta,
  atencao: NivelCores.atencao,
  tranquilo: NivelCores.baixo,
};
const ROTULO: Record<SituacaoEstado, string> = { alerta: 'Alerta', atencao: 'Atenção', tranquilo: 'Tranquilo' };

/** Boletim do dia (IA ou regras), recolhível. Some se a function não responder. */
export function BoletimCartao() {
  const { doc } = useRisco();
  const [resp, setResp] = useState<RespostaBoletim | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [aberto, setAberto] = useState(false);

  const chave = doc?.atualizado_em;
  useEffect(() => {
    let ativo = true;
    buscarBoletim()
      .then((r) => ativo && setResp(r))
      .catch(() => ativo && setResp(null))
      .finally(() => ativo && setCarregando(false));
    return () => {
      ativo = false;
    };
  }, [chave]);

  if (carregando) {
    return (
      <Cartao style={styles.cartao}>
        <View style={styles.linha}>
          <ActivityIndicator color={Painel.acento} />
          <Text style={styles.sub}>Gerando o boletim do dia…</Text>
        </View>
      </Cartao>
    );
  }
  if (!resp) return null;

  const { boletim, fonte, modelo } = resp;
  const ia = fonte === 'gemini';
  return (
    <Cartao style={[styles.cartao, { borderColor: comAlfa(Painel.acento, 0.35) }]}>
      <View style={styles.topo}>
        <TituloSecao>Boletim do dia</TituloSecao>
        <View style={[styles.selo, ia && styles.seloIa]}>
          <Text style={[styles.seloTexto, ia && { color: Painel.acento }]}>
            {ia ? `✦ Gerado por IA · ${nomeModelo(modelo)}` : 'Gerado automaticamente'}
          </Text>
        </View>
      </View>
      <Text style={styles.titulo}>{boletim.titulo}</Text>
      <Text style={styles.texto}>{boletim.resumo}</Text>

      <View style={styles.estados}>
        {boletim.estados.map((e) => (
          <View key={e.uf} style={[styles.estado, { borderColor: comAlfa(COR[e.situacao], 0.4) }]}>
            <View style={[styles.ponto, { backgroundColor: COR[e.situacao] }]} />
            <Text style={styles.uf}>{e.uf}</Text>
            <Text style={[styles.situacao, { color: COR[e.situacao] }]}>{ROTULO[e.situacao]}</Text>
          </View>
        ))}
      </View>

      {aberto ? (
        <View style={styles.detalhes}>
          {boletim.estados.map((e) => (
            <View key={e.uf} style={styles.paragrafo}>
              <Text style={[styles.ufTitulo, { color: COR[e.situacao] }]}>{e.uf}</Text>
              <Text style={styles.texto}>{e.texto}</Text>
            </View>
          ))}
          {boletim.recomendacoes.length ? (
            <View style={styles.recomendacoes}>
              <Text style={styles.subtitulo}>O que fazer</Text>
              {boletim.recomendacoes.map((r) => (
                <Text key={r} style={styles.item}>
                  •  {r}
                </Text>
              ))}
            </View>
          ) : null}
          <Text style={styles.rodape}>
            {ia
              ? 'Texto escrito por IA a partir da previsão e do histórico do Atlas. Pode conter imprecisões: confira os números em cada cidade.'
              : 'Texto montado automaticamente a partir da previsão e do histórico do Atlas.'}
          </Text>
        </View>
      ) : null}

      <Pressable onPress={() => setAberto((a) => !a)} hitSlop={8} accessibilityRole="button">
        <Text style={styles.abrir}>{aberto ? 'Mostrar menos' : 'Ler boletim completo'}</Text>
      </Pressable>
    </Cartao>
  );
}

function nomeModelo(modelo: string | null): string {
  if (!modelo) return 'Gemini';
  return modelo.replace(/^gemini-/, 'Gemini ').replace(/-/g, ' ');
}

const styles = StyleSheet.create({
  cartao: { marginHorizontal: 16, gap: 10 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  selo: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: Painel.cartaoAlto },
  seloIa: { backgroundColor: comAlfa(Painel.acento, 0.12) },
  seloTexto: { color: Painel.textoSecundario, fontSize: 11, fontWeight: '700' },
  titulo: { color: Painel.textoForte, fontSize: 18, fontWeight: '800', lineHeight: 24 },
  texto: { color: Painel.texto, fontSize: 14, lineHeight: 20 },
  sub: { color: Painel.textoSecundario, fontSize: 13 },
  estados: { flexDirection: 'row', gap: 8 },
  estado: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: Painel.cartaoAlto,
  },
  ponto: { width: 8, height: 8, borderRadius: 4 },
  uf: { color: Painel.textoForte, fontSize: 14, fontWeight: '800' },
  situacao: { fontSize: 12, fontWeight: '700' },
  detalhes: { gap: 12, paddingTop: 2 },
  paragrafo: { gap: 2 },
  ufTitulo: { fontSize: 13, fontWeight: '800' },
  recomendacoes: { gap: 4 },
  subtitulo: { color: Painel.textoForte, fontSize: 14, fontWeight: '700' },
  item: { color: Painel.texto, fontSize: 14, lineHeight: 20 },
  rodape: { color: Painel.textoFraco, fontSize: 11, lineHeight: 16 },
  abrir: { color: Painel.acento, fontSize: 14, fontWeight: '700' },
});
