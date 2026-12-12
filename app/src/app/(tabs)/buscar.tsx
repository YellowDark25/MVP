import { useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AvisoOrigem } from '@/components/aviso-origem';
import { BoletimCartao } from '@/components/boletim-cartao';
import { CidadeItem } from '@/components/cidade-item';
import { Cabecalho, CampoBusca, Filtro, larguraConteudo, useMargensTela, Vazio } from '@/components/ui';
import { NOME_REGIAO, ORDEM_REGIOES, REGIAO_DA_UF, type Regiao } from '@/constants/regioes';
import { NivelCores, Painel } from '@/constants/theme';
import { useRisco } from '@/context/risco-context';
import { normalizar, type Municipio } from '@/services/risco';

const PESO = { alerta: 0, atencao: 1, baixo: 2 } as const;
type FiltroNivel = 'risco' | 'alerta' | 'atencao';

export default function BuscarScreen() {
  const { doc } = useRisco();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroNivel>('risco');
  const [regiao, setRegiao] = useState<Regiao | null>(null);
  const margens = useMargensTela();

  const brasil = useMemo(() => doc?.municipios ?? [], [doc]);
  // Regiões que têm dados na rodada atual (antes da rodada nacional, só o Sul).
  const regioes = useMemo(
    () => ORDEM_REGIOES.filter((r) => brasil.some((m) => REGIAO_DA_UF[m.uf] === r)),
    [brasil],
  );
  const todos = useMemo(
    () => (regiao ? brasil.filter((m) => REGIAO_DA_UF[m.uf] === regiao) : brasil),
    [brasil, regiao],
  );
  const contagem = useMemo(
    () => ({
      alerta: todos.filter((m) => m.nivel === 'alerta').length,
      atencao: todos.filter((m) => m.nivel === 'atencao').length,
    }),
    [todos],
  );

  // Sem busca: cidades em risco (filtradas pelo nível escolhido), da pior para a melhor.
  // Com busca: filtra pelo nome em todas as cidades.
  const lista = useMemo(() => {
    const termo = normalizar(busca);
    if (termo) return todos.filter((m) => normalizar(m.nome).includes(termo)).sort(ordenar).slice(0, 60);
    return todos
      .filter((m) => (filtro === 'risco' ? m.nivel === 'alerta' || m.nivel === 'atencao' : m.nivel === filtro))
      .sort(ordenar);
  }, [todos, busca, filtro]);

  const titulo = busca
    ? `${lista.length} ${lista.length === 1 ? 'cidade encontrada' : 'cidades encontradas'}`
    : filtro === 'alerta'
      ? 'Em alerta agora'
      : filtro === 'atencao'
        ? 'Em atenção agora'
        : 'Em alerta ou atenção agora';

  return (
    <View style={[styles.tela, { paddingTop: margens.topo }]}>
      <FlatList
        data={lista}
        keyExtractor={(m) => String(m.cod_ibge)}
        renderItem={({ item }) => <CidadeItem municipio={item} />}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[larguraConteudo, { paddingBottom: margens.base }]}
        ListHeaderComponent={
          <View style={styles.topo}>
            <Cabecalho
              titulo="Buscar"
              subtitulo={`${brasil.length.toLocaleString('pt-BR')} cidades monitoradas${regioes.length === 1 ? ` no ${NOME_REGIAO[regioes[0]]}` : ' no Brasil'}`}
            />
            <CampoBusca value={busca} onChangeText={setBusca} placeholder="Nome da cidade" returnKeyType="search" />
            {!busca ? <BoletimCartao /> : null}
            {!busca && regioes.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtros}>
                <Filtro rotulo="Brasil" ativo={regiao === null} onPress={() => setRegiao(null)} />
                {regioes.map((r) => (
                  <Filtro key={r} rotulo={NOME_REGIAO[r]} ativo={regiao === r} onPress={() => setRegiao(r)} />
                ))}
              </ScrollView>
            ) : null}
            {!busca ? (
              <View style={styles.filtros}>
                <Filtro
                  rotulo="Todas em risco"
                  contagem={contagem.alerta + contagem.atencao}
                  ativo={filtro === 'risco'}
                  onPress={() => setFiltro('risco')}
                />
                <Filtro
                  rotulo="Alerta"
                  contagem={contagem.alerta}
                  cor={NivelCores.alerta}
                  ativo={filtro === 'alerta'}
                  onPress={() => setFiltro('alerta')}
                />
                <Filtro
                  rotulo="Atenção"
                  contagem={contagem.atencao}
                  cor={NivelCores.atencao}
                  ativo={filtro === 'atencao'}
                  onPress={() => setFiltro('atencao')}
                />
              </View>
            ) : null}
            <View style={styles.linhaSecao}>
              <Text style={styles.secao}>{titulo}</Text>
              <AvisoOrigem />
            </View>
          </View>
        }
        ListEmptyComponent={
          busca ? (
            <Vazio icone="?" titulo="Nenhuma cidade encontrada" texto={`Não achamos “${busca}” entre as cidades monitoradas.`} />
          ) : (
            <Vazio icone="✓" titulo="Tudo tranquilo" texto="Nenhuma cidade com esse nível de risco agora." />
          )
        }
      />
    </View>
  );
}

function ordenar(a: Municipio, b: Municipio): number {
  return (PESO[a.nivel ?? 'baixo'] ?? 3) - (PESO[b.nivel ?? 'baixo'] ?? 3) || (b.chuva_total_mm ?? 0) - (a.chuva_total_mm ?? 0);
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: Painel.fundo },
  topo: { gap: 14, paddingBottom: 12 },
  filtros: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16 },
  linhaSecao: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    marginTop: 4,
  },
  secao: { color: Painel.texto, fontSize: 15, fontWeight: '700' },
});
