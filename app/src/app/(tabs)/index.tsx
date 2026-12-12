import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ALTURA_BARRA_EXPANDIDA, ALTURA_BARRA_RECOLHIDA, MapaHeader } from '@/components/mapa-header';
import { MapaRisco } from '@/components/mapa-risco';
import { ThemedView } from '@/components/themed-view';
import { TopoAbasWeb } from '@/constants/theme';
import { useRisco } from '@/context/risco-context';
import { useUsuario } from '@/context/usuario-context';
import { useClimaAoVivo } from '@/hooks/use-clima-ao-vivo';
import { useClimaLocalidade } from '@/hooks/use-clima-localidade';
import { useRelatos } from '@/hooks/use-relatos';
import { INTERVALO_CLIMA_MS } from '@/services/clima';
import { dataSimulacao, normalizar, type Municipio, type Origem, type RiscoDoc } from '@/services/risco';

const MARGEM_BARRA = 16;
const PESO = { alerta: 0, atencao: 1, baixo: 2 } as const;

export default function MapaScreen() {
  const { doc, origem, carregando, recarregar } = useRisco();
  const { usuario, carregado } = useUsuario();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const relatos = useRelatos();
  const [busca, setBusca] = useState('');
  const [foco, setFoco] = useState<Municipio | null>(null);
  const [headerRecolhido, setHeaderRecolhido] = useState(true);
  const [municipiosVisiveis, setMunicipiosVisiveis] = useState<Municipio[]>([]);
  const aoVisiveisChange = useCallback((lista: Municipio[]) => setMunicipiosVisiveis(lista), []);
  const aoRecolhidoChange = useCallback((recolhido: boolean) => setHeaderRecolhido(recolhido), []);
  const alturaHeader = headerRecolhido ? ALTURA_BARRA_RECOLHIDA : ALTURA_BARRA_EXPANDIDA;
  const {
    municipiosComClima,
    climaPorCodigo,
    carregando: climaCarregando,
    erro: erroClima,
    recarregar: recarregarClima,
  } = useClimaAoVivo(doc?.municipios ?? [], municipiosVisiveis);

  const {
    clima: climaLocal,
    carregando: climaLocalCarregando,
    recarregar: recarregarClimaLocal,
  } = useClimaLocalidade(usuario?.lat ?? null, usuario?.lon ?? null);

  const resultados = useMemo(() => filtrarCidades(municipiosComClima, busca), [municipiosComClima, busca]);
  const focoVivo = useMemo(
    () => (foco ? (municipiosComClima.find((m) => m.cod_ibge === foco.cod_ibge) ?? foco) : null),
    [foco, municipiosComClima],
  );

  const rotuloLocal = useMemo(() => {
    if (!usuario) return null;
    const partes = [usuario.endereco, usuario.bairro, usuario.cidade].filter(Boolean);
    if (partes.length > 0) return partes.join(', ');
    if (usuario.municipio) return `${usuario.municipio.nome} – ${usuario.municipio.uf}`;
    return usuario.nome || 'Seu local';
  }, [usuario]);

  if (!doc || !origem) {
    return (
      <ThemedView style={styles.centro}>
        <ActivityIndicator size="large" />
      </ThemedView>
    );
  }

  function abrir(cod: number) {
    router.push({ pathname: '/cidade/[cod]', params: { cod: String(cod) } });
  }

  function escolher(municipio: Municipio) {
    setFoco(municipio);
    setBusca('');
  }

  return (
    <View style={styles.tela}>
      <MapaRisco
        municipios={municipiosComClima}
        climaPorCodigo={climaPorCodigo}
        espacoTopo={insets.top + TopoAbasWeb + alturaHeader + MARGEM_BARRA}
        foco={
          foco
            ? { cod: foco.cod_ibge, lat: foco.lat, lon: foco.lon, zoom: 8 }
            : usuario
              ? { cod: 0, lat: usuario.lat, lon: usuario.lon, zoom: 14 }
              : null
        }
        onAbrir={abrir}
        onMunicipiosVisiveisChange={aoVisiveisChange}
        relatos={relatos}
      />

      <View style={[styles.barra, { marginTop: insets.top + TopoAbasWeb + 8 }]}>
        <MapaHeader
          busca={busca}
          onBuscaChange={setBusca}
          resultados={resultados}
          onEscolherCidade={escolher}
          resumo={doc.resumo}
          foco={focoVivo}
          climaFoco={focoVivo ? climaPorCodigo.get(focoVivo.cod_ibge) : undefined}
          onAbrirFoco={() => focoVivo && abrir(focoVivo.cod_ibge)}
          rotuloLocal={rotuloLocal}
          climaLocal={climaLocal}
          climaLocalCarregando={climaLocalCarregando}
          origemTexto={textoOrigem(doc, origem, climaCarregando, erroClima)}
          atualizando={carregando || climaCarregando}
          onAtualizar={async () => {
            await recarregar();
            await recarregarClima();
            await recarregarClimaLocal();
          }}
          mostrarCadastro={carregado && !usuario}
          onCadastrar={() => router.push('/cadastro')}
          onRecolhidoChange={aoRecolhidoChange}
        />
      </View>
    </View>
  );
}

function filtrarCidades(municipios: Municipio[], busca: string): Municipio[] {
  const termo = normalizar(busca);
  if (!termo) return [];
  return municipios
    .filter((m) => normalizar(m.nome).includes(termo))
    .sort((a, b) => (PESO[a.nivel ?? 'baixo'] ?? 3) - (PESO[b.nivel ?? 'baixo'] ?? 3))
    .slice(0, 8);
}

function textoOrigem(doc: RiscoDoc, origem: Origem, climaCarregando: boolean, erroClima: string | null): string {
  const base =
    origem === 'exemplo'
      ? `Exemplo · ${dataSimulacao(doc) ?? doc.referencia ?? '—'}`
      : dataSimulacao(doc)
        ? `Simulação de ${dataSimulacao(doc)}`
        : origem === 'cache'
          ? 'Sem conexão · última cópia salva'
          : `Risco ${new Date(doc.atualizado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`;
  if (climaCarregando) return `${base} · clima ao vivo…`;
  if (erroClima) return `${base} · clima indisponível`;
  const min = Math.round(INTERVALO_CLIMA_MS / 60_000);
  return `${base} · clima PluviAgro (atualiza a cada ${min} min)`;
}

const styles = StyleSheet.create({
  tela: { flex: 1 },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  barra: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 12 },
});
