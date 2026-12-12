import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Botao, Cartao, comAlfa, TituloSecao } from '@/components/ui';
import { NivelCores, Painel } from '@/constants/theme';
import { useAvisos } from '@/context/avisos-context';
import { useRisco } from '@/context/risco-context';

/** Botão de demonstração: alerta simulado para o local da pessoa, notificação em 5 s. */
export function TestarAviso() {
  const { ativos, ativar, testarAviso } = useAvisos();
  const [estado, setEstado] = useState<{ tipo: 'ok' | 'erro' | 'enviando'; texto: string } | null>(null);
  const SEGUNDOS = 5;

  async function testar() {
    const permitido = ativos || (await ativar());
    setEstado({ tipo: 'enviando', texto: 'Gerando o aviso…' });
    const cidade = await testarAviso(SEGUNDOS);
    setEstado(
      cidade
        ? {
            tipo: 'ok',
            texto:
              Platform.OS === 'web'
                ? `Aviso de teste para ${cidade} gerado. Ele abre em ${SEGUNDOS} segundos.`
                : `Aviso de teste para ${cidade} gerado. A notificação chega em ${SEGUNDOS} segundos: bloqueie a tela ou saia do app para ver chegar.`,
          }
        : { tipo: 'erro', texto: 'Não deu para gerar o aviso agora. Confira a internet e se o local está cadastrado.' },
    );
    if (cidade && !permitido) {
      setEstado({
        tipo: 'erro',
        texto: `Aviso de teste para ${cidade} gerado, mas as notificações estão bloqueadas: só o pop-up vai aparecer.`,
      });
    }
  }

  return (
    <Cartao style={styles.cartao}>
      <TituloSecao>Demonstração</TituloSecao>
      <Text style={styles.texto}>
        Gera um alerta simulado para o seu local, com o mesmo texto e as mesmas orientações de um aviso real, e mostra a
        notificação chegando.
      </Text>
      <Botao titulo="Testar aviso no meu local" icone="🧪" variante="secundario" onPress={testar} />
      {estado ? (
        <Text
          style={[
            styles.aviso,
            estado.tipo === 'ok' && { color: Painel.acento },
            estado.tipo === 'erro' && { color: '#f87171' },
          ]}
        >
          {estado.texto}
        </Text>
      ) : null}
    </Cartao>
  );
}

const fmt = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '';

/** Cartão para ligar os avisos, ver um exemplo e reabrir os avisos recebidos. */
export function AtivarAvisos({ mostrarLista = true }: { mostrarLista?: boolean }) {
  const { ativos, ativar, avisos, abrir, abrirCidade } = useAvisos();
  const { doc } = useRisco();
  const [negado, setNegado] = useState(false);
  const [exemplo, setExemplo] = useState<'carregando' | 'sem' | null>(null);

  async function verExemplo() {
    // A cidade em pior situação agora (alerta, senão atenção), para mostrar como o aviso chega.
    const pior = [...(doc?.municipios ?? [])]
      .filter((m) => m.nivel === 'alerta' || m.nivel === 'atencao')
      .sort((a, b) =>
        a.nivel === b.nivel ? (b.chuva_total_mm ?? 0) - (a.chuva_total_mm ?? 0) : a.nivel === 'alerta' ? -1 : 1,
      )[0];
    if (!pior) return setExemplo('sem');
    setExemplo('carregando');
    const ok = await abrirCidade(pior.cod_ibge);
    setExemplo(ok ? null : 'sem');
  }

  return (
    <Cartao style={[styles.cartao, { borderColor: comAlfa(ativos ? NivelCores.baixo : Painel.acento, 0.4) }]}>
      <View style={styles.topo}>
        <TituloSecao>Avisos de risco</TituloSecao>
        <View
          style={[styles.status, { backgroundColor: comAlfa(ativos ? NivelCores.baixo : NivelCores.semDados, 0.18) }]}
        >
          <View style={[styles.ponto, { backgroundColor: ativos ? NivelCores.baixo : NivelCores.semDados }]} />
          <Text style={styles.statusTexto}>{ativos ? 'Ativados' : 'Desativados'}</Text>
        </View>
      </View>
      <Text style={styles.texto}>
        {ativos
          ? 'Você recebe um aviso quando o seu local ou uma cidade seguida entrar em atenção ou alerta, com o que fazer para se proteger.'
          : 'Ative para receber um aviso quando o seu local ou uma cidade seguida entrar em atenção ou alerta, com o que fazer para se proteger.'}
      </Text>
      {!ativos ? <Botao titulo="Ativar avisos" icone="🔔" onPress={async () => setNegado(!(await ativar()))} /> : null}
      {negado ? (
        <Text style={styles.aviso}>
          {Platform.OS === 'web'
            ? 'O navegador bloqueou as notificações. Libere nas configurações do site (cadeado ao lado do endereço). Os avisos continuam aparecendo dentro do app.'
            : 'As notificações estão bloqueadas. Libere nas configurações do celular. Os avisos continuam aparecendo dentro do app.'}
        </Text>
      ) : null}
      <Pressable onPress={verExemplo} hitSlop={8}>
        <Text style={styles.link}>
          {exemplo === 'carregando'
            ? 'Abrindo…'
            : exemplo === 'sem'
              ? 'Nenhuma cidade em risco agora para mostrar.'
              : 'Ver como chega um aviso'}
        </Text>
      </Pressable>

      {mostrarLista && avisos.length ? (
        <View style={styles.lista}>
          <Text style={styles.subtitulo}>Avisos recebidos</Text>
          {avisos.slice(0, 5).map((a) => (
            <Pressable key={`${a.cod_ibge}-${a.nivel}-${a.recebido_em}`} onPress={() => abrir(a)} style={styles.linha}>
              <View
                style={[
                  styles.ponto,
                  { backgroundColor: a.nivel === 'alerta' ? NivelCores.alerta : NivelCores.atencao },
                ]}
              />
              <Text style={styles.linhaTexto} numberOfLines={1}>
                {a.titulo}
              </Text>
              <Text style={styles.linhaHora}>{fmt(a.recebido_em)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </Cartao>
  );
}

const styles = StyleSheet.create({
  cartao: { marginHorizontal: 16 },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusTexto: { color: Painel.texto, fontSize: 11, fontWeight: '700' },
  ponto: { width: 7, height: 7, borderRadius: 4 },
  texto: { color: Painel.texto, fontSize: 14, lineHeight: 20 },
  aviso: { color: Painel.textoSecundario, fontSize: 12, lineHeight: 17 },
  link: { color: Painel.acento, fontSize: 14, fontWeight: '700' },
  lista: { gap: 6, paddingTop: 4 },
  subtitulo: { color: Painel.textoForte, fontSize: 13, fontWeight: '700' },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  linhaTexto: { color: Painel.texto, fontSize: 13, flex: 1 },
  linhaHora: { color: Painel.textoFraco, fontSize: 11 },
});
