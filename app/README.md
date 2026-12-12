# App — Observatório de Desastres (Expo)

App de celular que mostra o risco de desastre por chuva nas próximas 48 h, por município e no local que a pessoa marca no mapa.
Lê o risco do Supabase (view `risco_atual`, gerada pela Edge Function `prever`) e grava cadastro e cidades seguidas nas tabelas `usuarios` e `seguidores`.

## Rodar

```bash
cd app
npm install
npx expo start
```

Abra no celular com o **Expo Go** (QR code) ou num emulador.
O app já aponta para o projeto Supabase `desastres` (`src/services/supabase.ts`, só com a chave pública) e não precisa de `.env`. Se ainda não houver rodada de risco no Supabase, ele usa os dados de exemplo em `assets/data/risco-exemplo.json` (simulação de 29/04/2024, enchente do RS) e mostra uma faixa “Dados de exemplo”.

A tecla **w** no terminal abre a versão web. O mapa de risco usa Leaflet com imagem de satélite (Esri, sem chave). Para marcar o pin no mapa, abra no celular pelo Expo Go: na web o local ainda é digitado.

**Chaves:** nenhuma chave secreta vai no app. Tudo que começa com `EXPO_PUBLIC_` é embutido no bundle e qualquer pessoa consegue ler. O mapa ao vivo da pluvIAgro chega pela Edge Function `clima`, que lê a chave do secret `PLUVIAGRO_API_KEY` do Supabase.

(Legado: o `.env.example` ainda descreve as variáveis do backend da AWS, fora do caminho de produção.)

## Telas

| Tela | Arquivo | O que faz |
|---|---|---|
| Mapa | `src/app/(tabs)/index.tsx` | Cidades em atenção (amarelo) e alerta (vermelho) no mapa; resumo com contagem e hora da atualização |
| Buscar | `src/app/(tabs)/buscar.tsx` | Sem texto: lista cidades em alerta/atenção. Com texto: busca por nome (ignora acento) |
| Meu local | `src/app/(tabs)/local.tsx` | Risco no pin do usuário (ou estimativa pelo município até a próxima rodada), dados do cadastro, editar e apagar |
| Seguidas | `src/app/(tabs)/minhas.tsx` | Cidades seguidas e o nível atual de cada uma |
| Cadastro | `src/app/cadastro.tsx` | Nome, celular, pin no mapa (ou “usar minha localização”) e aceite do uso dos dados |
| Cidade | `src/app/cidade/[cod].tsx` | Nível, chuva observada (3 dias) + prevista (48 h) contra os limites da cidade, botão Seguir, ligar 199 |

## Estrutura

```
app/
├── app.json                  config do Expo (nome, ícones, plugins)
├── .env.example              endereços do backend
├── assets/data/risco-exemplo.json
└── src/
    ├── app/                  telas (Expo Router)
    │   ├── _layout.tsx       Stack + provedor de dados
    │   ├── (tabs)/           abas: mapa, buscar, minhas
    │   ├── cadastro.tsx      cadastro (abre como modal)
    │   └── cidade/[cod].tsx  detalhe da cidade
    ├── components/           NivelBadge, CidadeItem, AvisoOrigem, MapaRisco e PinMapa (com versões .web.tsx)
    ├── context/              risco-context (dados, cidades seguidas) e usuario-context (cadastro)
    ├── services/
    │   ├── risco.ts          baixa o risco.json (cache offline + exemplo)
    │   ├── seguidas.ts       guarda as cidades no aparelho e chama /seguir
    │   ├── usuario.ts        cadastro: chama /usuarios, formata e valida o celular
    │   └── push.ts           permissão, token Expo e notificação local
    ├── config.ts             lê EXPO_PUBLIC_RISCO_URL / EXPO_PUBLIC_API_URL
    └── constants/theme.ts    cores (incluindo as dos níveis)
```

## Dados e offline

1. Tenta baixar o `risco.json` (timeout de 15 s) e guarda uma cópia no aparelho.
2. Sem internet, usa a última cópia e avisa “Sem conexão”.
3. Sem backend configurado, usa o exemplo.

## Notificações

- **Notificação local**: quando uma cidade seguida está em alerta, o próprio app avisa (uma vez por atualização). Funciona no Expo Go, serve para a demonstração.
- **Push remoto** (o backend avisa mesmo com o app fechado): o app manda o token para `/seguir`. No Android o push remoto **não funciona no Expo Go** desde o SDK 53; é preciso um *development build*:
  ```bash
  npm install -g eas-cli
  eas init            # cria o projectId usado pelo token de push
  eas build --profile development --platform android
  ```
  Sem `projectId` ou no Expo Go Android, o app segue a cidade só no aparelho (não chama a API).

## Cadastro e dados pessoais

- O celular é **só guardado** por enquanto; aviso por WhatsApp ou SMS fica para uma próxima versão. O aviso chega por push e pelo app.
- O cadastro só é enviado com o aceite marcado. “Apagar meus dados” remove tudo do servidor e do aparelho.
- O `usuario_id` devolvido pela API fica guardado no aparelho e funciona como a senha do cadastro (não há login).

## Mapa

No celular usa `react-native-maps`. No Expo Go funciona direto. Num build próprio para Android é preciso uma chave do Google Maps em `app.json` (`android.config.googleMaps.apiKey`); no iOS usa o Apple Maps.

Na web (`mapa-risco.web.tsx`) o mapa é Leaflet, abre em satélite no Brasil inteiro (imagens da Esri, sem chave) e dá para afastar até o restante do mapa. A linha branca mais forte é a divisa de cada estado (IBGE). Por cima do Sul, o contorno de cada município mostra o risco: branco no risco baixo, amarelo em atenção e vermelho em alerta. O pin do cadastro, na web, continua por latitude e longitude.

## Antes de subir mudanças

```bash
npx tsc --noEmit
npx expo lint
```
