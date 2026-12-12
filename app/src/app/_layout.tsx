import "@/global.css";
import { Provider } from "@ant-design/react-native";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, useColorScheme, View } from "react-native";

import { AvisosProvider } from "@/context/avisos-context";
import { RiscoProvider } from "@/context/risco-context";
import { UsuarioProvider, useUsuario } from "@/context/usuario-context";

const FUNDO = "#f5f5f5";

export default function RootLayout() {
  const esquema = useColorScheme();
  return (
    <ThemeProvider value={esquema === "dark" ? DarkTheme : DefaultTheme}>
      <Provider>
        <RiscoProvider>
          <UsuarioProvider>
            <AvisosProvider>
              <Navegacao />
              <StatusBar style="dark" />
            </AvisosProvider>
          </UsuarioProvider>
        </RiscoProvider>
      </Provider>
    </ThemeProvider>
  );
}

function Navegacao() {
  const { usuario, carregado } = useUsuario();
  if (!carregado) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: FUNDO }}>
        <ActivityIndicator size="large" color="#1677ff" />
      </View>
    );
  }

  return (
    <Stack>
      <Stack.Protected guard={Boolean(usuario)} redirectTo="/cadastro">
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="cidade/[cod]" options={{ title: "Cidade", headerBackTitle: "Voltar" }} />
      </Stack.Protected>
      <Stack.Screen
        name="cadastro"
        options={{
          headerShown: false,
          animation: "none",
          gestureEnabled: false,
          contentStyle: { backgroundColor: FUNDO },
        }}
      />
    </Stack>
  );
}
