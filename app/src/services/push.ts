import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

/**
 * No Expo Go (Android, SDK 53+) o push remoto não funciona: só notificação local.
 * Para receber push do backend é preciso um development build (eas build --profile development).
 */
export const rodandoNoExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function prepararCanal() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('alertas', {
      name: 'Alertas de risco',
      importance: AndroidImportance.HIGH,
    });
  }
}

export async function pedirPermissao(): Promise<boolean> {
  await prepararCanal();
  const atual = await Notifications.getPermissionsAsync();
  if (atual.granted) return true;
  const pedido = await Notifications.requestPermissionsAsync();
  return pedido.granted;
}

/** Token para o backend mandar push. Devolve null quando não dá (Expo Go no Android, emulador, sem projectId). */
export async function obterTokenPush(): Promise<string | null> {
  if (!Device.isDevice) return null;
  if (rodandoNoExpoGo && Platform.OS === 'android') return null;
  if (!(await pedirPermissao())) return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return null;
  try {
    const token = await Notifications.getExpoPushTokenAsync({ projectId });
    return token.data;
  } catch {
    return null;
  }
}

/** Notificação gerada pelo próprio app (funciona no Expo Go; serve de demonstração e de reserva ao push). */
export async function notificarLocal(titulo: string, corpo: string) {
  if (!(await pedirPermissao())) return;
  await Notifications.scheduleNotificationAsync({
    content: { title: titulo, body: corpo, sound: 'default' },
    trigger: null,
  });
}
