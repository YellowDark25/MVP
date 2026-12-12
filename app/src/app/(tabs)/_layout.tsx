import { NativeTabs } from 'expo-router/native-tabs';
import { useColorScheme, View } from 'react-native';

import { Colors } from '@/constants/theme';
import { useUsuario } from '@/context/usuario-context';

export default function TabsLayout() {
  const { usuario } = useUsuario();
  const esquema = useColorScheme();
  const cores = Colors[esquema === 'dark' ? 'dark' : 'light'];

  if (!usuario) {
    return <View style={{ flex: 1, backgroundColor: '#f5f5f5' }} />;
  }

  return (
    <NativeTabs
      backgroundColor={cores.background}
      indicatorColor={cores.backgroundElement}
      labelStyle={{ selected: { color: cores.text } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Mapa</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="map" md="map" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="buscar">
        <NativeTabs.Trigger.Label>Buscar</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="local">
        <NativeTabs.Trigger.Label>Meu local</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="mappin.and.ellipse" md="person_pin_circle" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="minhas">
        <NativeTabs.Trigger.Label>Seguidas</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="star" md="star" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
