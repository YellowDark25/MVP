import { Button, Checkbox, Form, Input, Steps, WhiteSpace } from '@ant-design/react-native';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PinMapa, type Ponto } from '@/components/pin-mapa';
import { API_URL } from '@/config';
import { supabasePronto } from '@/services/supabase';
import { useRisco } from '@/context/risco-context';
import { useUsuario } from '@/context/usuario-context';
import { buscarPorCep, cepCompleto, formatarCep } from '@/services/cep';
import { formatarTelefone, municipioMaisProximo, telefoneValido } from '@/services/usuario';

const ETAPA_DADOS = 0;
const ETAPA_ENDERECO = 1;
const ETAPA_PIN = 2;
const MIN_PALAVRAS_NOME = 2;
const COR_PRIMARIA = '#1677ff';
const COR_TEXTO = 'rgba(0,0,0,0.88)';
const COR_SECUNDARIA = 'rgba(0,0,0,0.45)';
const estilosEtapas = {
  head_default_s: { alignItems: 'center' as const, justifyContent: 'center' as const },
};

const estilosCampo = {
  container: {
    minHeight: 52,
    paddingHorizontal: 12,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderStyle: 'solid' as const,
    borderColor: '#d9d9d9',
    borderRadius: 8,
    outlineWidth: 0,
    boxShadow: 'none',
  },
  input: {
    fontSize: 18,
    paddingVertical: 12,
    backgroundColor: 'transparent',
    borderWidth: 0,
    outlineWidth: 0,
    outlineStyle: 'none' as unknown as 'solid',
    boxShadow: 'none',
  },
};

type DadosPessoais = { nome: string; email: string; telefone: string };
type EnderecoForm = { cep: string; endereco: string; bairro: string; cidade: string };

export default function CadastroScreen() {
  const { usuario, salvar } = useUsuario();
  const { doc } = useRisco();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const eraNovo = useRef(!usuario);
  const navegou = useRef(false);

  const [etapa, setEtapa] = useState(ETAPA_DADOS);
  const [nome, setNome] = useState(usuario?.nome ?? '');
  const [email, setEmail] = useState(usuario?.email ?? '');
  const [telefone, setTelefone] = useState(usuario ? formatarTelefone(usuario.telefone) : '');
  const [cep, setCep] = useState(usuario?.cep ?? '');
  const [endereco, setEndereco] = useState(usuario?.endereco ?? '');
  const [bairro, setBairro] = useState(usuario?.bairro ?? '');
  const [cidade, setCidade] = useState(usuario?.cidade ?? '');
  const [pin, setPin] = useState<Ponto | null>(usuario ? { lat: usuario.lat, lon: usuario.lon } : null);
  const [versaoPin, setVersaoPin] = useState(0);
  const [aceite, setAceite] = useState(Boolean(usuario));
  const [salvando, setSalvando] = useState(false);
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [localizando, setLocalizando] = useState(false);
  const [indoAoMapa, setIndoAoMapa] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const pessoais = { nome, email, telefone };
  const enderecoForm = { cep, endereco, bairro, cidade };
  const podeAvancarDados = dadosPessoaisValidos(pessoais);
  const podeAvancarEndereco = enderecoValido(enderecoForm);
  const podeConfirmar = podeAvancarDados && podeAvancarEndereco && pin !== null && aceite;
  const perto = pin && doc ? municipioMaisProximo(pin.lat, pin.lon, doc.municipios) : null;

  useEffect(() => {
    if (!indoAoMapa || !usuario || navegou.current) return;
    navegou.current = true;
    if (eraNovo.current) router.replace('/(tabs)');
    else router.back();
  }, [indoAoMapa, usuario, router]);

  async function aoDigitarCep(texto: string) {
    const formatado = formatarCep(texto);
    setCep(formatado);
    if (!cepCompleto(formatado)) return;
    setBuscandoCep(true);
    setErro(null);
    try {
      const achado = await buscarPorCep(formatado);
      setEndereco(achado.endereco);
      setBairro(achado.bairro);
      setCidade(achado.uf ? `${achado.cidade} – ${achado.uf}` : achado.cidade);
      if (achado.lat == null || achado.lon == null) {
        setErro('CEP encontrado, mas sem ponto no mapa. Toque no mapa para marcar.');
        return;
      }
      setPin({ lat: achado.lat, lon: achado.lon });
      setVersaoPin((v) => v + 1);
    } catch (causa) {
      setErro(causa instanceof Error ? causa.message : 'Não foi possível consultar o CEP.');
    } finally {
      setBuscandoCep(false);
    }
  }

  async function usarMinhaLocalizacao() {
    setErro(null);
    setLocalizando(true);
    try {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted) {
        setErro('Sem permissão de localização. Arraste o pin no mapa.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setPin({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      setVersaoPin((v) => v + 1);
    } catch (causa) {
      console.warn('Localização indisponível', causa);
      setErro('Não foi possível obter a localização. Arraste o pin no mapa.');
    } finally {
      setLocalizando(false);
    }
  }

  async function confirmar() {
    if (!pin || !podeConfirmar) return;
    setErro(null);
    setSalvando(true);
    try {
      await salvar({ nome, email, telefone, cep, endereco, bairro, cidade, lat: pin.lat, lon: pin.lon });
      setIndoAoMapa(true);
    } catch (causa) {
      setErro(causa instanceof Error ? causa.message : 'Falha ao salvar o cadastro');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <View style={[styles.pagina, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <KeyboardAvoidingView style={styles.coluna} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.conteudo} keyboardShouldPersistTaps="handled">
          <Text style={styles.titulo}>{eraNovo.current ? 'Cadastro' : 'Editar cadastro'}</Text>
          <Text style={styles.resumo}>
            Esta tela é só o cadastro. O mapa de risco abre depois que você confirmar o pin.
          </Text>
          <WhiteSpace size="lg" />
          <Steps current={etapa} direction="horizontal" size="small" styles={estilosEtapas}>
            <Steps.Step title="Dados" renderIcon={numeroDaEtapa(1)} />
            <Steps.Step title="Endereço" renderIcon={numeroDaEtapa(2)} />
            <Steps.Step title="Pin" renderIcon={numeroDaEtapa(3)} />
          </Steps>
          <WhiteSpace size="lg" />

          {etapa === ETAPA_DADOS && (
            <EtapaDados
              valor={pessoais}
              aoMudar={(parcial) => {
                if (parcial.nome != null) setNome(parcial.nome);
                if (parcial.email != null) setEmail(parcial.email);
                if (parcial.telefone != null) setTelefone(formatarTelefone(parcial.telefone));
              }}
              podeContinuar={podeAvancarDados}
              onContinuar={() => setEtapa(ETAPA_ENDERECO)}
            />
          )}

          {etapa === ETAPA_ENDERECO && (
            <EtapaEndereco
              valor={enderecoForm}
              buscandoCep={buscandoCep}
              erro={erro}
              aoMudarCep={aoDigitarCep}
              aoMudarEndereco={setEndereco}
              aoMudarBairro={setBairro}
              aoMudarCidade={setCidade}
              podeContinuar={podeAvancarEndereco}
              onVoltar={() => setEtapa(ETAPA_DADOS)}
              onContinuar={() => setEtapa(ETAPA_PIN)}
            />
          )}

          {etapa === ETAPA_PIN && (
            <EtapaPin
              pin={pin}
              versaoPin={versaoPin}
              aceite={aceite}
              erro={erro}
              salvando={salvando}
              localizando={localizando}
              podeConfirmar={podeConfirmar}
              resumoPin={textoDoPin(pin, perto?.municipio)}
              onPin={setPin}
              onAceite={setAceite}
              onLocalizar={usarMinhaLocalizacao}
              onVoltar={() => setEtapa(ETAPA_ENDERECO)}
              onConfirmar={confirmar}
            />
          )}

          {!API_URL && !supabasePronto && (
            <Text style={styles.nota}>Modo demonstração: sem backend, o cadastro fica só neste aparelho.</Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function EtapaDados({
  valor,
  aoMudar,
  podeContinuar,
  onContinuar,
}: {
  valor: DadosPessoais;
  aoMudar: (parcial: Partial<DadosPessoais>) => void;
  podeContinuar: boolean;
  onContinuar: () => void;
}) {
  const telefoneInvalido = valor.telefone.length > 0 && !telefoneValido(valor.telefone);
  return (
    <Form layout="vertical" style={styles.formulario}>
      <Campo rotulo="Nome completo">
        <Input value={valor.nome} onChangeText={(nome) => aoMudar({ nome })} placeholder="Maria da Silva" styles={estilosCampo} inputStyle={styles.campo} maxLength={80} />
      </Campo>
      <Campo rotulo="E-mail">
        <Input
          value={valor.email}
          onChangeText={(email) => aoMudar({ email })}
          placeholder="maria@email.com"
          type="email-address"
          autoCapitalize="none"
          styles={estilosCampo}
          inputStyle={styles.campo}
          maxLength={120}
        />
      </Campo>
      <Campo rotulo="Telefone" erro={telefoneInvalido ? 'Digite um celular com DDD (11 dígitos).' : undefined}>
        <Input
          value={valor.telefone}
          onChangeText={(telefone) => aoMudar({ telefone })}
          placeholder="(51) 99999-8888"
          type="phone-pad"
          styles={estilosCampo}
          inputStyle={styles.campo}
        />
      </Campo>
      <Button type="primary" size="large" disabled={!podeContinuar} onPress={onContinuar}>
        Continuar
      </Button>
    </Form>
  );
}

function EtapaEndereco({
  valor,
  buscandoCep,
  erro,
  aoMudarCep,
  aoMudarEndereco,
  aoMudarBairro,
  aoMudarCidade,
  podeContinuar,
  onVoltar,
  onContinuar,
}: {
  valor: EnderecoForm;
  buscandoCep: boolean;
  erro: string | null;
  aoMudarCep: (texto: string) => void;
  aoMudarEndereco: (texto: string) => void;
  aoMudarBairro: (texto: string) => void;
  aoMudarCidade: (texto: string) => void;
  podeContinuar: boolean;
  onVoltar: () => void;
  onContinuar: () => void;
}) {
  return (
    <Form layout="vertical" style={styles.formulario}>
      <Campo rotulo="CEP" ajuda={buscandoCep ? 'Buscando endereço…' : undefined} erro={erro ?? undefined}>
        <Input value={valor.cep} onChangeText={aoMudarCep} placeholder="00000-000" type="number-pad" styles={estilosCampo} inputStyle={styles.campo} maxLength={9} />
      </Campo>
      <Campo rotulo="Endereço">
        <Input value={valor.endereco} onChangeText={aoMudarEndereco} placeholder="Rua, número" styles={estilosCampo} inputStyle={styles.campo} maxLength={120} />
      </Campo>
      <Campo rotulo="Bairro">
        <Input value={valor.bairro} onChangeText={aoMudarBairro} placeholder="Bairro" styles={estilosCampo} inputStyle={styles.campo} maxLength={80} />
      </Campo>
      <Campo rotulo="Cidade">
        <Input value={valor.cidade} onChangeText={aoMudarCidade} placeholder="Cidade" styles={estilosCampo} inputStyle={styles.campo} maxLength={80} />
      </Campo>
      <View style={styles.acoes}>
        <Button type="ghost" size="large" style={styles.botaoVoltar} onPress={onVoltar}>
          Voltar
        </Button>
        <Button type="primary" size="large" style={styles.botaoPrincipal} disabled={!podeContinuar} onPress={onContinuar}>
          Continuar
        </Button>
      </View>
    </Form>
  );
}

function EtapaPin({
  pin,
  versaoPin,
  aceite,
  erro,
  salvando,
  localizando,
  podeConfirmar,
  resumoPin,
  onPin,
  onAceite,
  onLocalizar,
  onVoltar,
  onConfirmar,
}: {
  pin: Ponto | null;
  versaoPin: number;
  aceite: boolean;
  erro: string | null;
  salvando: boolean;
  localizando: boolean;
  podeConfirmar: boolean;
  resumoPin: string;
  onPin: (ponto: Ponto) => void;
  onAceite: (aceite: boolean) => void;
  onLocalizar: () => void;
  onVoltar: () => void;
  onConfirmar: () => void;
}) {
  return (
    <View>
      <Text style={styles.resumo}>{resumoPin}</Text>
      <WhiteSpace size="md" />
      <PinMapa valor={pin} onChange={onPin} versao={versaoPin} />
      <WhiteSpace size="md" />
      <Button type="ghost" size="large" loading={localizando} onPress={onLocalizar}>
        Usar minha localização
      </Button>
      <WhiteSpace size="lg" />
      <Checkbox checked={aceite} onChange={(evento) => onAceite(evento.target.checked)} style={styles.aceite}>
        <Text style={styles.aceiteTexto}>
          Autorizo o Observatório a guardar meu nome, e-mail, celular e o local marcado só para me avisar sobre risco de chuva.
          Posso apagar meus dados a qualquer momento em “Meu local”.
        </Text>
      </Checkbox>
      {erro ? <Text style={styles.erro}>{erro}</Text> : null}
      <WhiteSpace size="lg" />
      <View style={styles.acoes}>
        <Button type="ghost" size="large" style={styles.botaoVoltar} onPress={onVoltar}>
          Voltar
        </Button>
        <Button type="primary" size="large" style={styles.botaoPrincipal} disabled={!podeConfirmar} loading={salvando} onPress={onConfirmar}>
          Confirmar e ver o mapa
        </Button>
      </View>
    </View>
  );
}

function Campo({ rotulo, ajuda, erro, children }: { rotulo: string; ajuda?: string; erro?: string; children: ReactNode }) {
  return (
    <Form.Item noStyle>
      <View style={styles.bloco}>
        <Text style={styles.rotulo}>{rotulo}</Text>
        {children}
        {erro ? <Text style={styles.erro}>{erro}</Text> : ajuda ? <Text style={styles.ajuda}>{ajuda}</Text> : null}
      </View>
    </Form.Item>
  );
}

function numeroDaEtapa(numero: number) {
  return function renderIcon({ waiting }: { starting: boolean; waiting: boolean; error: boolean }) {
    return <Text style={[styles.numero, waiting && styles.numeroEspera]}>{numero}</Text>;
  };
}

function dadosPessoaisValidos(dados: DadosPessoais) {
  const palavras = dados.nome.trim().split(/\s+/).filter(Boolean);
  return palavras.length >= MIN_PALAVRAS_NOME && emailValido(dados.email) && telefoneValido(dados.telefone);
}

function enderecoValido(dados: EnderecoForm) {
  return cepCompleto(dados.cep) && dados.endereco.trim().length > 0 && dados.bairro.trim().length > 0 && dados.cidade.trim().length > 0;
}

function emailValido(texto: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto.trim());
}

function textoDoPin(pin: Ponto | null, municipio?: { nome: string; uf: string } | null) {
  if (!pin) return 'O pin aparece quando o CEP tiver coordenada. Você também pode tocar no mapa.';
  const perto = municipio ? ` Perto de ${municipio.nome} – ${municipio.uf}.` : '';
  return `Pin em ${pin.lat.toFixed(4)}, ${pin.lon.toFixed(4)}.${perto} Arraste se não for o ponto exato.`;
}

const styles = StyleSheet.create({
  pagina: { flex: 1, minHeight: '100%', backgroundColor: '#f5f5f5', alignItems: 'center' },
  coluna: { flex: 1, width: '100%', maxWidth: 480, minHeight: '100%', backgroundColor: '#ffffff' },
  conteudo: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 40 },
  titulo: { fontSize: 24, lineHeight: 32, fontWeight: '600', color: COR_TEXTO },
  resumo: { marginTop: 8, fontSize: 15, lineHeight: 22, color: COR_SECUNDARIA },
  formulario: { backgroundColor: '#ffffff' },
  bloco: { marginBottom: 16 },
  rotulo: { marginBottom: 8, fontSize: 15, fontWeight: '600', color: COR_TEXTO },
  ajuda: { marginTop: 6, fontSize: 13, color: COR_SECUNDARIA },
  campo: { fontSize: 18, minHeight: 28, color: COR_TEXTO, backgroundColor: 'transparent', borderWidth: 0, outlineWidth: 0 },
  acoes: { flexDirection: 'row', gap: 12 },
  botaoVoltar: { flex: 1 },
  botaoPrincipal: { flex: 2 },
  aceite: { alignItems: 'flex-start' },
  aceiteTexto: { flex: 1, fontSize: 14, lineHeight: 20, color: COR_TEXTO },
  erro: { marginTop: 8, color: '#ff4d4f', fontSize: 14 },
  nota: { marginTop: 16, fontSize: 13, lineHeight: 18, color: COR_SECUNDARIA },
  numero: {
    fontSize: 10,
    lineHeight: 12,
    padding: 0,
    textAlign: 'center',
    fontWeight: '600',
    includeFontPadding: false,
    color: COR_PRIMARIA,
  },
  numeroEspera: { color: 'rgba(22,119,255,0.45)' },
});
