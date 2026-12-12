import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import {
  AndroidAudioContentType,
  AndroidAudioUsage,
  AndroidImportance,
  AndroidNotificationVisibility,
} from 'expo-notifications';
import { Platform } from 'react-native';

/**
 * No Expo Go (Android, SDK 53+) o push remoto não funciona: só notificação local.
 * Para receber push do backend é preciso um development build (eas build --profile development).
 */
export const rodandoNoExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

if (Platform.OS !== 'web')
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

const CANAL_ALERTAS = 'alertas-alarme';

async function prepararCanal() {
  if (Platform.OS === 'android') {
    // Canal novo (o Android não deixa mudar som/importância de um canal já criado).
    // Som no fluxo de ALARME: toca no volume de alarme, mesmo com o celular no silencioso.
    // bypassDnd: fura o "Não perturbe" se a pessoa permitir nas configurações do app.
    await Notifications.setNotificationChannelAsync(CANAL_ALERTAS, {
      name: 'Alertas de risco (tocam no silencioso)',
      description: 'Avisos de chuva extrema. Tocam como alarme, mesmo com o celular no silencioso.',
      importance: AndroidImportance.MAX,
      bypassDnd: true,
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
      sound: 'default',
      audioAttributes: {
        usage: AndroidAudioUsage.ALARM,
        contentType: AndroidAudioContentType.SONIFICATION,
        flags: { enforceAudibility: true, requestHardwareAudioVideoSynchronization: false },
      },
      enableVibrate: true,
      vibrationPattern: [0, 600, 350, 600, 350, 600],
    });
  }
}

/** Já tem permissão para notificar? (não pergunta nada) */
export async function temPermissao(): Promise<boolean> {
  if (Platform.OS === 'web') return typeof Notification !== 'undefined' && Notification.permission === 'granted';
  return (await Notifications.getPermissionsAsync()).granted;
}

export async function pedirPermissao(): Promise<boolean> {
  if (Platform.OS === 'web') {
    if (typeof Notification === 'undefined') return false;
    if (Notification.permission === 'granted') return true;
    return (await Notification.requestPermission()) === 'granted';
  }
  await prepararCanal();
  const atual = await Notifications.getPermissionsAsync();
  if (atual.granted) return true;
  const pedido = await Notifications.requestPermissionsAsync();
  return pedido.granted;
}

/** Token para o backend mandar push. Devolve null quando não dá (Expo Go no Android, emulador, sem projectId). */
export async function obterTokenPush(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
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
  if (Platform.OS === 'web') {
    // No navegador: notificação do sistema, se a pessoa permitiu (o pop-up do app aparece de qualquer jeito).
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted')
      new Notification(titulo, { body: corpo });
    return;
  }
  if (!(await pedirPermissao())) return;
  await Notifications.scheduleNotificationAsync({
    content: { title: titulo, body: corpo, sound: 'default' },
    trigger: Platform.OS === 'android' ? { channelId: CANAL_ALERTAS } : null,
  });
}

/**
 * Notificação daqui a alguns segundos (demonstração: dá tempo de bloquear a tela e ver chegar).
 * `dados` volta no toque, para o app abrir o aviso certo.
 */
export async function notificarEm(titulo: string, corpo: string, segundos: number, dados: Record<string, string>) {
  if (Platform.OS === 'web') {
    setTimeout(() => {
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted')
          new Notification(titulo, { body: corpo });
      } catch {
        // Android Chrome não deixa criar notificação fora de service worker: fica só o pop-up do app.
      }
    }, segundos * 1000);
    return;
  }
  if (!(await pedirPermissao())) return;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: titulo,
      body: corpo,
      sound: 'default',
      data: dados,
      priority: Notifications.AndroidNotificationPriority.MAX,
      // iOS: fura os modos de Foco (precisa do recurso Time Sensitive no build; no Expo Go é ignorado).
      interruptionLevel: 'timeSensitive',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: segundos,
      channelId: CANAL_ALERTAS,
    },
  });
}

/** Avisa quando chega uma notificação (app aberto) e quando a pessoa toca nela. */
export function ouvirNotificacoes(
  aoChegar: (dados: Record<string, unknown>) => void,
  aoTocar: (dados: Record<string, unknown>) => void,
) {
  if (Platform.OS === 'web') return () => undefined;
  const a = Notifications.addNotificationReceivedListener((n) => aoChegar(n.request.content.data ?? {}));
  const b = Notifications.addNotificationResponseReceivedListener((r) =>
    aoTocar(r.notification.request.content.data ?? {}),
  );
  return () => {
    a.remove();
    b.remove();
  };
}
