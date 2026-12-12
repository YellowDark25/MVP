import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Botao, Cartao, comAlfa, TituloSecao } from '@/components/ui';
import { Painel } from '@/constants/theme';
import {
  enviarRelato,
  NIVEIS_AGUA,
  TEM_NIVEL_AGUA,
  TIPOS_RELATO,
  type NivelAgua,
  type TipoRelato,
} from '@/services/relatos';

type Local = { lat: number; lon: number; cod_ibge: number | null; nome?: string };

/** Cartão "Está chovendo forte aí?" com o formulário de relato (alagamento, deslizamento...). */
export function Relatar({ local }: { local: Local }) {
  const [aberto, setAberto] = useState(false);
  const [enviado, setEnviado] = useState(false);

  return (
    <Cartao style={styles.cartao}>
      <TituloSecao>Está chovendo forte aí?</TituloSecao>
      <Text style={styles.texto}>
        Conte o que está acontecendo na sua rua. Os relatos aparecem no mapa para os vizinhos e ajudam a calibrar os
        alertas da sua cidade.
      </Text>
      <Botao titulo="Relatar alagamento ou deslizamento" icone="📍" variante="perigo" onPress={() => setAberto(true)} />
      {enviado ? <Text style={styles.ok}>Obrigado! Seu relato já aparece no mapa.</Text> : null}
      {aberto ? (
        <FormularioRelato
          local={local}
          onFechar={() => setAberto(false)}
          onEnviado={() => {
            setAberto(false);
            setEnviado(true);
          }}
        />
      ) : null}
    </Cartao>
  );
}

function FormularioRelato({
  local,
  onFechar,
  onEnviado,
}: {
  local: Local;
  onFechar: () => void;
  onEnviado: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [tipo, setTipo] = useState<TipoRelato | null>(null);
  const [nivel, setNivel] = useState<NivelAgua | null>(null);
  const [comentario, setComentario] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const pedeNivel = tipo ? TEM_NIVEL_AGUA.includes(tipo) : false;
  const podeEnviar = !!tipo && (!pedeNivel || !!nivel) && !enviando;

  async function enviar() {
    if (!tipo || !podeEnviar) return;
    setEnviando(true);
    setErro(null);
    try {
      await enviarRelato({ ...local, tipo, nivel_agua: nivel, comentario });
      onEnviado();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não deu para enviar agora.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onFechar}>
      <View style={styles.fundo}>
        <View style={[styles.caixa, { marginTop: insets.top + 24, marginBottom: insets.bottom + 24 }]}>
          <ScrollView contentContainerStyle={styles.conteudo} keyboardShouldPersistTaps="handled">
            <View style={styles.topo}>
              <Text style={styles.titulo}>O que está acontecendo?</Text>
              <Pressable onPress={onFechar} hitSlop={12} accessibilityLabel="Fechar">
                <Text style={styles.fechar}>✕</Text>
              </Pressable>
            </View>
            <Text style={styles.texto}>
              {local.nome ? `No seu local marcado, em ${local.nome}.` : 'No seu local marcado.'}
            </Text>

            <View style={styles.grade}>
              {TIPOS_RELATO.map((t) => {
                const ativo = tipo === t.id;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => {
                      setTipo(t.id);
                      if (!TEM_NIVEL_AGUA.includes(t.id)) setNivel(null);
                    }}
                    style={[styles.opcao, ativo && { borderColor: t.cor, backgroundColor: comAlfa(t.cor, 0.16) }]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: ativo }}
                  >
                    <Text style={styles.emoji}>{t.emoji}</Text>
                    <Text style={[styles.opcaoTexto, ativo && { color: Painel.textoForte }]}>{t.rotulo}</Text>
                  </Pressable>
                );
              })}
            </View>

            {pedeNivel ? (
              <>
                <Text style={styles.pergunta}>Até onde a água chegou?</Text>
                <View style={styles.chips}>
                  {NIVEIS_AGUA.map((n) => {
                    const ativo = nivel === n.id;
                    return (
                      <Pressable
                        key={n.id}
                        onPress={() => setNivel(n.id)}
                        style={[styles.chip, ativo && styles.chipAtivo]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: ativo }}
                      >
                        <Text style={[styles.chipTexto, ativo && styles.chipTextoAtivo]}>{n.rotulo}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}

            <Text style={styles.pergunta}>Quer contar mais alguma coisa? (opcional)</Text>
            <TextInput
              value={comentario}
              onChangeText={(t) => setComentario(t.slice(0, 280))}
              placeholder="Ex.: o bueiro da esquina entupiu"
              placeholderTextColor={Painel.textoFraco}
              multiline
              style={styles.campo}
            />

            <Text style={styles.privacidade}>
              O relato é anônimo: guardamos só o ponto aproximado (cerca de 100 m) e o horário. Seu nome e telefone não
              são enviados, e o comentário não aparece para outras pessoas.
            </Text>

            {erro ? <Text style={styles.erro}>{erro}</Text> : null}

            <Pressable
              onPress={enviar}
              disabled={!podeEnviar}
              style={({ pressed }) => [styles.enviar, !podeEnviar && styles.enviarOff, pressed && { opacity: 0.85 }]}
            >
              {enviando ? <ActivityIndicator color="#fff" /> : <Text style={styles.enviarTexto}>Enviar relato</Text>}
            </Pressable>
            <Text style={styles.emergencia}>Em perigo agora? Ligue 193 (Bombeiros) ou 199 (Defesa Civil).</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  cartao: { gap: 12 },
  texto: { color: Painel.texto, fontSize: 14, lineHeight: 20 },
  ok: { color: Painel.acento, fontSize: 13, fontWeight: '700' },
  fundo: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caixa: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '100%',
    backgroundColor: Painel.cartao,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Painel.borda,
    overflow: 'hidden',
  },
  conteudo: { padding: 18, gap: 12 },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  titulo: { color: Painel.textoForte, fontSize: 20, fontWeight: '800' },
  fechar: { color: Painel.textoSecundario, fontSize: 20 },
  grade: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opcao: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 96,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Painel.borda,
    backgroundColor: Painel.cartaoAlto,
  },
  emoji: { fontSize: 24 },
  opcaoTexto: { color: Painel.texto, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  pergunta: { color: Painel.textoForte, fontSize: 15, fontWeight: '800', marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Painel.borda,
    backgroundColor: Painel.cartaoAlto,
  },
  chipAtivo: { borderColor: Painel.acento, backgroundColor: comAlfa(Painel.acento, 0.16) },
  chipTexto: { color: Painel.texto, fontSize: 13, fontWeight: '600' },
  chipTextoAtivo: { color: Painel.textoForte },
  campo: {
    minHeight: 70,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Painel.borda,
    backgroundColor: Painel.cartaoAlto,
    color: Painel.textoForte,
    padding: 10,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  privacidade: { color: Painel.textoSecundario, fontSize: 12, lineHeight: 17 },
  erro: { color: '#f87171', fontSize: 13, fontWeight: '600' },
  enviar: {
    backgroundColor: '#d64541',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  enviarOff: { opacity: 0.4 },
  enviarTexto: { color: '#fff', fontSize: 16, fontWeight: '800' },
  emergencia: { color: Painel.textoSecundario, fontSize: 12, textAlign: 'center' },
});
