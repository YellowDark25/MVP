import { StyleSheet, Text, View } from 'react-native';

import { NivelCores, Painel } from '@/constants/theme';
import { useRisco } from '@/context/risco-context';
import { dataSimulacao } from '@/services/risco';

/** Selo pequeno que diz de quando são os dados e se são de exemplo, do cache ou do backend. */
export function AvisoOrigem() {
  const { doc, origem } = useRisco();
  if (!doc) return null;
  const hora = new Date(doc.atualizado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const simulacao = dataSimulacao(doc);
  const [texto, cor] =
    simulacao && origem !== 'exemplo'
      ? [`Simulação de ${simulacao}`, NivelCores.atencao]
      : origem === 'exemplo'
      ? [`Dados de exemplo · simulação de ${doc.referencia ?? '—'}`, NivelCores.atencao]
      : origem === 'cache'
        ? [`Sem conexão · última atualização ${hora}`, NivelCores.semDados]
        : [`Atualizado em ${hora}`, NivelCores.baixo];
  return (
    <View style={styles.selo}>
      <View style={[styles.ponto, { backgroundColor: cor }]} />
      <Text style={styles.texto}>{texto}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  selo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Painel.cartao,
    borderWidth: 1,
    borderColor: Painel.borda,
  },
  ponto: { width: 6, height: 6, borderRadius: 3 },
  texto: { color: Painel.textoSecundario, fontSize: 12 },
});
