const appJson = require('./app.json');

/**
 * Config do Expo. Não coloque chaves secretas em `extra` nem em EXPO_PUBLIC_*:
 * tudo isso vai embutido no app e qualquer pessoa consegue ler.
 */
module.exports = {
  expo: {
    ...appJson.expo,
    extra: {
      ...(appJson.expo.extra ?? {}),
    },
  },
};
