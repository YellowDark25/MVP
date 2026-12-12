import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AtivarAvisos, TestarAviso } from '@/components/ativar-avisos';
import { Relatar } from '@/components/relatar';
import {
  BarraChuva,
  Botao,
  Cabecalho,
  Cartao,
  explicacaoNivel,
  larguraConteudo,
  LinhaDado,
  NivelPill,
  NumerosChuva,
  TituloSecao,
  useMargensTela,
  Vazio,
} from '@/components/ui';
import { Painel } from '@/constants/theme';
import { useRisco } from '@/context/risco-context';
import { useUsuario } from '@/context/usuario-context';
import { buscarRiscoPin, formatarTelefone, municipioMaisProximo, type RiscoPin } from '@/services/usuario';

export default function MeuLocalScreen() {
  const { usuario, apagar } = useUsuario();
  const { doc } = useRisco();
  const router = useRouter();
  const margens = useMargensTela();
  const [riscoPin, setRiscoPin] = useState<RiscoPin | null>(null);
  const [confirmarApagar, setConfirmarApagar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Busca o risco do pin sempre que a aba ganha foco
  useFocusEffect(
    useCallback(() => {
      let ativo = true;
      buscarRiscoPin(usuario)
        .then((r) => ativo && setRiscoPin(r))
        .catch(() => ativo && setRiscoPin(null));
      return () => {
        ativo = false;
      };
    }, [usuario]),
  );

  if (!usuario) {
    return (
      <View style={[styles.tela, { paddingTop: margens.topo }]}>
        <Vazio
          icone="⌖"
          titulo="Receba alertas do seu local"
          texto="Cadastre seu nome, celular e marque no mapa onde você quer ser avisado. A previsão de chuva das próximas 48 horas é calculada nesse ponto."
          acao={<Botao titulo="Cadastrar meu local" onPress={() => router.push('/cadastro')} style={styles.acao} />}
        />
      </View>
    );
  }

  // Sem risco no ponto ainda: usa o município mais próximo do risco.json como estimativa
  const estimativa = !riscoPin && doc ? municipioMaisProximo(usuario.lat, usuario.lon, doc.municipios).municipio : null;
  const mun =
    riscoPin?.municipio ?? usuario.municipio ?? (estimativa ? { nome: estimativa.nome, uf: estimativa.uf } : null);
  const dados = riscoPin ?? estimativa;
  const nivel = dados?.nivel ?? null;

  async function apagarDados() {
    if (!confirmarApagar) {
      setConfirmarApagar(true);
      return;
    }
    setErro(null);
    try {
      await apagar();
      setRiscoPin(null);
      setConfirmarApagar(false);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao apagar');
    }
  }

  const fonte = riscoPin
    ? `Calculado no ponto exato · ${riscoPin.fonte_previsao}`
    : estimativa
      ? `Estimativa pelo município de ${estimativa.nome}. O cálculo no ponto exato aparece na próxima atualização (a cada 6 h).`
      : 'Ainda sem dados para este local.';

  return (
    <ScrollView
      style={styles.tela}
      contentContainerStyle={[
        larguraConteudo,
        styles.conteudo,
        { paddingTop: margens.topo, paddingBottom: margens.base },
      ]}
    >
      <Cabecalho
        titulo={`Olá, ${usuario.nome.split(' ')[0]}`}
        subtitulo={mun ? `Seu local fica em ${mun.nome} – ${mun.uf}` : 'Seu local marcado'}
      />

      <View style={styles.avisos}>
        <AtivarAvisos mostrarLista={false} />
        <TestarAviso />
      </View>

      <View style={styles.bloco}>
        <Cartao style={nivel ? { borderColor: corBorda(nivel) } : null}>
          <View style={styles.linhaTopo}>
            <TituloSecao>Risco no seu local</TituloSecao>
            <Text style={styles.coordenadas}>
              {usuario.lat.toFixed(4)}, {usuario.lon.toFixed(4)}
            </Text>
          </View>
          <NivelPill nivel={nivel} grande />
          <Text style={styles.explicacao}>{explicacaoNivel(nivel)}</Text>
          <NumerosChuva
            obs={dados?.chuva_obs_mm}
            prev={dados?.chuva_prev_48h_mm}
            total={dados?.chuva_total_mm}
            nivel={nivel}
          />
          <BarraChuva
            total={dados?.chuva_total_mm}
            atencao={dados?.limiar_atencao_mm}
            alerta={dados?.limiar_alerta_mm}
            nivel={nivel}
          />
          <Text style={styles.fonte}>{fonte}</Text>
        </Cartao>

        <Relatar
          local={{
            lat: usuario.lat,
            lon: usuario.lon,
            cod_ibge: Number(usuario.municipio?.cod_ibge) || estimativa?.cod_ibge || null,
            nome: mun?.nome,
          }}
        />

        <Cartao style={{ gap: 4 }}>
          <TituloSecao>Seus dados</TituloSecao>
          <View>
            <LinhaDado rotulo="Nome" valor={usuario.nome} />
            {usuario.email ? <LinhaDado rotulo="E-mail" valor={usuario.email} /> : null}
            <LinhaDado rotulo="Celular" valor={formatarTelefone(usuario.telefone)} />
            {usuario.endereco ? <LinhaDado rotulo="Endereço" valor={usuario.endereco} /> : null}
            {usuario.bairro ? <LinhaDado rotulo="Bairro" valor={usuario.bairro} /> : null}
            {usuario.cidade ? <LinhaDado rotulo="Cidade" valor={usuario.cidade} /> : null}
            <LinhaDado
              rotulo="Onde fica salvo"
              valor={usuario.usuario_id ? 'No servidor' : 'Só neste aparelho (demonstração)'}
              ultima
            />
          </View>
        </Cartao>

        <Botao
          titulo="Editar cadastro ou mudar o local"
          variante="secundario"
          onPress={() => router.push('/cadastro')}
        />
        <Botao
          titulo={confirmarApagar ? 'Toque de novo para apagar tudo' : 'Apagar meus dados'}
          variante={confirmarApagar ? 'perigoCheio' : 'perigo'}
          onPress={apagarDados}
        />
        {confirmarApagar ? (
          <Text style={styles.aviso}>
            Isso apaga seu cadastro, o local marcado e as cidades seguidas. Não dá para desfazer.
          </Text>
        ) : null}
        {erro ? <Text style={[styles.aviso, { color: '#f87171' }]}>{erro}</Text> : null}
      </View>
    </ScrollView>
  );
}

function corBorda(nivel: 'baixo' | 'atencao' | 'alerta'): string {
  if (nivel === 'alerta') return 'rgba(214, 69, 65, 0.55)';
  if (nivel === 'atencao') return 'rgba(230, 161, 0, 0.5)';
  return Painel.borda;
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: Painel.fundo },
  conteudo: { gap: 4 },
  bloco: { gap: 14, paddingHorizontal: 16 },
  avisos: { marginBottom: 14, gap: 14 },
  linhaTopo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  coordenadas: { color: Painel.textoFraco, fontSize: 12, fontVariant: ['tabular-nums'] },
  explicacao: { color: Painel.texto, fontSize: 14, lineHeight: 20 },
  fonte: { color: Painel.textoFraco, fontSize: 12, lineHeight: 17 },
  aviso: { color: Painel.textoSecundario, fontSize: 13, textAlign: 'center', paddingHorizontal: 8 },
  acao: { marginTop: 10, alignSelf: 'stretch' },
});
