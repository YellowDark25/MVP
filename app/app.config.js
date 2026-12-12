const appJson = require('./app.json');

/**
 * Config do Expo. Não coloque chaves secretas em `extra` nem em EXPO_PUBLIC_*:
 * tudo isso vai embutido no app e qualquer pessoa consegue ler.
 *
 * GOOGLE_MAPS_API_KEY: chave do Maps SDK for Android, necessária no APK (no Expo Go o mapa usa a
 * chave do próprio Expo Go). Vai embutida no app por natureza; restrinja-a no Google Cloud ao pacote
 * br.edu.hackathon.observatorio. No EAS: `eas env:create --environment preview --name GOOGLE_MAPS_API_KEY ...`.
 */
const chaveMapas = process.env.GOOGLE_MAPS_API_KEY ?? '';

/**
 * Push no Android (FCM): o arquivo do Firebase vai embutido no APK. Só entra se existir, para não
 * quebrar o build de quem ainda não configurou. A chave da conta de serviço (FCM v1) NÃO fica aqui:
 * ela é enviada ao Expo com `eas credentials`.
 */
const arquivoFirebase = require('fs').existsSync(require('path').join(__dirname, 'google-services.json'))
  ? './google-services.json'
  : undefined;

module.exports = {
  expo: {
    ...appJson.expo,
    android: {
      ...appJson.expo.android,
      ...(chaveMapas ? { config: { ...(appJson.expo.android?.config ?? {}), googleMaps: { apiKey: chaveMapas } } } : {}),
      ...(arquivoFirebase ? { googleServicesFile: arquivoFirebase } : {}),
    },
    // Plugin do react-native-maps: grava a chave no AndroidManifest (sem chave ele a remove).
    plugins: [...(appJson.expo.plugins ?? []), ...(chaveMapas ? [['react-native-maps', { androidGoogleMapsApiKey: chaveMapas }]] : [])],
    extra: {
      ...(appJson.expo.extra ?? {}),
    },
  },
};
