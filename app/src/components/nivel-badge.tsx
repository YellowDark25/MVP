import { StyleSheet, Text, View } from 'react-native';

import { NivelCores } from '@/constants/theme';
import { textoNivel, type Nivel } from '@/services/risco';

export function corDoNivel(nivel: Nivel): string {
  if (nivel === 'alerta') return NivelCores.alerta;
  if (nivel === 'atencao') return NivelCores.atencao;
  if (nivel === 'baixo') return NivelCores.baixo;
  return NivelCores.semDados;
}

export function NivelBadge({ nivel, grande = false }: { nivel: Nivel; grande?: boolean }) {
  return (
    <View style={[styles.badge, grande && styles.grande, { backgroundColor: corDoNivel(nivel) }]}>
      <Text style={[styles.texto, grande && styles.textoGrande]}>{textoNivel(nivel)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, alignSelf: 'flex-start' },
  grande: { paddingHorizontal: 16, paddingVertical: 8 },
  texto: { color: '#fff', fontSize: 13, fontWeight: '700' },
  textoGrande: { fontSize: 18 },
});
