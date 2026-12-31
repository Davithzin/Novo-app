# NEXUS — Plataforma de Comunicação Sem Limites

Aplicação full-stack em **React + Vite + Express + WebSocket + WebRTC + PostgreSQL (Drizzle ORM)** com interface profissional adaptada ao Android (PWA instalável) e desktop.

## Recursos incluídos
- **Contas e Perfis**: Autenticação segura com Google (Firebase Auth), `@username` exclusivo, avatar, banner, bio, telefone, status (`online`, `ausente`, `ocupado`, `invisível`), perfil público/privado e cor de destaque.
- **Mensagens Privadas e Grupos**: DMs individuais e grupos privados, envio de fotos/vídeos/arquivos (até 100 MB), mensagens de voz reais (`MediaRecorder`), respostas, reações, edição, exclusão, encaminhamento, fixar, pesquisa, indicador de digitação e enquetes ao vivo.
- **Comandos Personalizados & Figurinhas**: `/ajuda`, `/enquete`, `/moeda`, `/dado`, `/chamar`, seletor rápido de emojis e figurinhas.
- **Chamadas de Voz, Vídeo e Tela (WebRTC)**: Sem limite artificial de minutos ou sessões, microfone/câmera, alternância frontal/traseira, cancelamento de ruído, supressão de eco, volume por pessoa, indicador de quem está falando, compartilhamento de tela em 720p/1080p/1440p até 60 FPS e reconexão automática.
- **Assistir Juntos**: Player de vídeo sincronizado em tempo real via WebSocket dentro das chamadas e canais.
- **Servidores e Comunidades**: Criação de servidores públicos e privados, descoberta de servidores abertos, convites, categorias, canais de texto/voz/vídeo/temporários/privados, cargos (`owner`/`admin`/`mod`/`member`), remoção de canais e eventos agendados com confirmação de presença.

## Como rodar localmente

```bash
npm install
cp .env.example .env
# Preencha SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME, SQL_ADMIN_USER, SQL_ADMIN_PASSWORD
npx drizzle-kit push --config=src/db/drizzle.config.ts --force
npm run dev
```

## Variáveis opcionais para escala global
- **TURN (NAT simétrico / redes 4G e 5G restritas)**: `TURN_URL`, `TURN_USER`, `TURN_CREDENTIAL`
- **LiveKit SFU (salas grandes com dezenas ou centenas de pessoas)**: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` — o endpoint `POST /api/rtc/livekit-token` assina tokens JWT HS256 automaticamente quando configurado.

## Gerar App Android (APK / AAB)
Você pode empacotar o NEXUS publicado como aplicativo Android nativo usando **Capacitor** ou **Bubblewrap (TWA)**:
```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init NEXUS com.nexus.app --web-dir=dist
npm run build
npx cap add android
npx cap open android
```
