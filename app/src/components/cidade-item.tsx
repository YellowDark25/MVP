import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { corDoNivel } from '@/components/nivel-badge';
import { BarraChuva, NivelPill } from '@/components/ui';
import { Painel } from '@/constants/theme';
import type { Municipio } from '@/services/risco';

/** Cartão de lista: faixa da cor do nível, nome, chuva em 5 dias, barra contra o limite e o selo. */
export function CidadeItem({ municipio, onPress }: { municipio: Municipio; onPress?: () => void }) {
  const router = useRouter();

  function abrir() {
    if (onPress) {
      onPress();
      return;
    }
    router.push({ pathname: '/cidade/[cod]', params: { cod: String(municipio.cod_ibge) } });
  }

  return (
    <Pressable onPress={abrir} style={({ pressed }) => [styles.cartao, pressed && { opacity: 0.75 }]}>
      <View style={[styles.faixa, { backgroundColor: corDoNivel(municipio.nivel) }]} />
      <View style={styles.corpo}>
        <View style={styles.topo}>
          <View style={{ flex: 1 }}>
            <Text style={styles.nome} numberOfLines={1}>
              {municipio.nome}
              <Text style={styles.uf}>  {municipio.uf}</Text>
            </Text>
            <Text style={styles.detalhe}>
              {municipio.chuva_total_mm == null
                ? 'Sem dados de chuva'
                : `${Math.round(municipio.chuva_total_mm)} mm em 5 dias`}
            </Text>
          </View>
          <NivelPill nivel={municipio.nivel} />
          <Text style={styles.seta}>›</Text>
        </View>
        <BarraChuva
          compacta
          total={municipio.chuva_total_mm}
          atencao={municipio.limiar_atencao_mm}
          alerta={municipio.limiar_alerta_mm}
          nivel={municipio.nivel}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cartao: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 10,
    backgroundColor: Painel.cartao,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Painel.borda,
    overflow: 'hidden',
  },
  faixa: { width: 4 },
  corpo: { flex: 1, paddingVertical: 12, paddingHorizontal: 14, gap: 10 },
  topo: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nome: { color: Painel.textoForte, fontSize: 16, fontWeight: '700' },
  uf: { color: Painel.textoFraco, fontSize: 13, fontWeight: '600' },
  detalhe: { color: Painel.textoSecundario, fontSize: 13, marginTop: 2 },
  seta: { color: Painel.textoFraco, fontSize: 22, marginLeft: 2, marginTop: -2 },
});
