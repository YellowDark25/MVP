import { useRouter } from 'expo-router';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { AtivarAvisos } from '@/components/ativar-avisos';
import { AvisoOrigem } from '@/components/aviso-origem';
import { CidadeItem } from '@/components/cidade-item';
import { Botao, Cabecalho, larguraConteudo, useMargensTela, Vazio } from '@/components/ui';
import { NivelCores, Painel } from '@/constants/theme';
import { useRisco } from '@/context/risco-context';
import type { Municipio } from '@/services/risco';

const PESO = { alerta: 0, atencao: 1, baixo: 2 } as const;

export default function MinhasCidadesScreen() {
  const { seguidas, porCodigo } = useRisco();
  const router = useRouter();
  const margens = useMargensTela();
  const lista = seguidas
    .map((c) => porCodigo.get(c))
    .filter((m): m is Municipio => Boolean(m))
    .sort((a, b) => (PESO[a.nivel ?? 'baixo'] ?? 3) - (PESO[b.nivel ?? 'baixo'] ?? 3));
  const emRisco = lista.filter((m) => m.nivel === 'alerta' || m.nivel === 'atencao').length;

  const subtitulo = !lista.length
    ? 'Receba um aviso quando uma cidade entrar em atenção ou alerta'
    : emRisco
      ? `${emRisco} de ${lista.length} em atenção ou alerta`
      : `${lista.length} ${lista.length === 1 ? 'cidade' : 'cidades'} · nenhuma em risco agora`;

  return (
    <View style={[styles.tela, { paddingTop: margens.topo }]}>
      <FlatList
        data={lista}
        keyExtractor={(m) => String(m.cod_ibge)}
        renderItem={({ item }) => <CidadeItem municipio={item} />}
        contentContainerStyle={[larguraConteudo, { paddingBottom: margens.base }]}
        ListHeaderComponent={
          <View style={styles.topo}>
            <Cabecalho titulo="Seguidas" subtitulo={subtitulo} />
            <AtivarAvisos />
            {lista.length ? (
              <View style={styles.linhaSecao}>
                <View style={styles.aviso}>
                  <View style={[styles.ponto, { backgroundColor: emRisco ? NivelCores.alerta : NivelCores.baixo }]} />
                  <Text style={styles.avisoTexto}>Você recebe um aviso quando uma delas entrar em atenção ou alerta.</Text>
                </View>
                <AvisoOrigem />
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <Vazio
            icone="★"
            titulo="Nenhuma cidade seguida"
            texto="Abra uma cidade e toque em “Seguir” para receber um aviso quando ela entrar em atenção ou alerta."
            acao={<Botao titulo="Buscar cidades" icone="›" onPress={() => router.navigate('/buscar')} style={styles.acao} />}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: Painel.fundo },
  topo: { gap: 12, paddingBottom: 12 },
  linhaSecao: { gap: 10, paddingHorizontal: 16 },
  aviso: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ponto: { width: 7, height: 7, borderRadius: 4 },
  avisoTexto: { color: Painel.textoSecundario, fontSize: 13, flex: 1 },
  acao: { marginTop: 10, alignSelf: 'stretch' },
});
