import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import * as dotenv from 'dotenv';
import { createSessionToken, verifySessionToken } from './src/lib/session.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  createChannel,
  createEvent,
  createMessage,
  createOrGetConversation,
  createReport,
  createServer,
  deleteChannel,
  deleteMessage,
  editMessage,
  getCallHistory,
  getFriendships,
  getMessages,
  getNotifications,
  getOrCreateUser,
  getPublicServers,
  getServerDetails,
  getUpcomingEventsForUser,
  getUserByUid,
  getUserConversations,
  getUserServers,
  joinServerByInvite,
  markConversationRead,
  markNotificationsRead,
  recordCallStart,
  respondFriendRequest,
  searchUsers,
  sendFriendRequest,
  toggleEventRsvp,
  togglePinMessage,
  toggleReaction,
  updateMemberRole,
  updateUserProfile,
  userCanAccessChannel,
  userCanAccessConversation,
  votePoll,
} from './src/db/repository.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const UPLOAD_DIR = path.resolve('/tmp/nexus-uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'video/webm': '.webm',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/x-matroska': '.mkv',
  'audio/flac': '.flac',
  'audio/aac': '.aac',
  'application/pdf': '.pdf',
  'application/zip': '.zip',
  'application/x-zip-compressed': '.zip',
  'application/json': '.json',
  'text/csv': '.csv',
  'text/plain': '.txt',
};

const app = express();
app.use(express.json({ limit: '140mb' }));

// ---------- WebSocket State (Server-Authoritative Presence, Chat, WebRTC Signaling) ----------
interface ConnectedClient {
  ws: WebSocket;
  userId: number;
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  accentColor: string;
  status: string;
  activeChatRoom: string | null;
  activeCallRoom: string | null;
  micOn: boolean;
  camOn: boolean;
  screenOn: boolean;
  speaking: boolean;
}

interface CallRoomMeta {
  roomKey: string;
  title: string;
  mode: 'voice' | 'video' | 'screen';
  startedAt: string;
}

const clients = new Map<WebSocket, ConnectedClient>();
const callRooms = new Map<string, CallRoomMeta>();

function sendWs(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastAll(payload: unknown) {
  const raw = JSON.stringify(payload);
  for (const c of clients.values()) {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(raw);
  }
}

function broadcastChatRoom(roomKey: string, payload: unknown) {
  const raw = JSON.stringify(payload);
  for (const c of clients.values()) {
    if (c.activeChatRoom === roomKey && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(raw);
    }
  }
}

function broadcastToUser(userId: number, payload: unknown) {
  const raw = JSON.stringify(payload);
  for (const c of clients.values()) {
    if (c.userId === userId && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(raw);
    }
  }
}

function getOnlineUserIds(): number[] {
  const ids = new Set<number>();
  for (const c of clients.values()) {
    if (c.status !== 'invisible') ids.add(c.userId);
  }
  return Array.from(ids);
}

function getCallRoomsSnapshot() {
  const byRoom = new Map<string, ConnectedClient[]>();
  for (const c of clients.values()) {
    if (!c.activeCallRoom) continue;
    const list = byRoom.get(c.activeCallRoom) || [];
    list.push(c);
    byRoom.set(c.activeCallRoom, list);
  }

  for (const key of Array.from(callRooms.keys())) {
    if (!byRoom.has(key)) {
      callRooms.delete(key);
    }
  }

  return Array.from(byRoom.entries()).map(([roomKey, members]) => {
    const meta = callRooms.get(roomKey) || {
      roomKey,
      title: roomKey,
      mode: 'voice' as const,
      startedAt: new Date().toISOString(),
    };
    const dedup = new Map<number, ConnectedClient>();
    for (const m of members) dedup.set(m.userId, m);
    return {
      roomKey,
      title: meta.title,
      mode: meta.mode,
      startedAt: meta.startedAt,
      participants: Array.from(dedup.values()).map((m) => ({
        userId: m.userId,
        displayName: m.displayName,
        username: m.username,
        avatarUrl: m.avatarUrl,
        accentColor: m.accentColor,
        micOn: m.micOn,
        camOn: m.camOn,
        screenOn: m.screenOn,
        speaking: m.speaking,
      })),
    };
  });
}

function broadcastPresence() {
  broadcastAll({ type: 'presence:list', onlineUserIds: getOnlineUserIds() });
}

function broadcastCallRooms() {
  broadcastAll({ type: 'rtc:rooms', rooms: getCallRoomsSnapshot() });
}

// ---------- REST API Routes ----------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/rtc/config', requireAuth, (_req, res) => {
  const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];
  const turnUrl = process.env['TURN_URL'];
  const turnUser = process.env['TURN_USER'];
  const turnCredential = process.env['TURN_CREDENTIAL'];
  if (turnUrl && turnUser && turnCredential) {
    iceServers.push({
      urls: turnUrl,
      username: turnUser,
      credential: turnCredential,
    });
  }
  const livekitUrl = process.env['LIVEKIT_URL'];
  const livekitConfigured = Boolean(
    livekitUrl && process.env['LIVEKIT_API_KEY'] && process.env['LIVEKIT_API_SECRET'],
  );
  res.json({
    iceServers,
    turnConfigured: Boolean(turnUrl && turnUser && turnCredential),
    livekitConfigured,
    livekitUrl: livekitConfigured ? livekitUrl : null,
  });
});

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

app.post('/api/rtc/livekit-token', requireAuth, async (req: AuthRequest, res) => {
  try {
    const apiKey = process.env['LIVEKIT_API_KEY'];
    const apiSecret = process.env['LIVEKIT_API_SECRET'];
    const url = process.env['LIVEKIT_URL'];
    if (!apiKey || !apiSecret || !url) {
      res.status(503).json({
        configured: false,
        error: 'LiveKit SFU não configurado. Configure LIVEKIT_URL, LIVEKIT_API_KEY e LIVEKIT_API_SECRET.',
      });
      return;
    }
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const room = String(req.body?.room || 'nexus-room').slice(0, 80);
    const now = Math.floor(Date.now() / 1000);
    const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = base64UrlEncode(
      JSON.stringify({
        iss: apiKey,
        sub: String(current.id),
        name: current.displayName,
        iat: now,
        nbf: now - 5,
        exp: now + 60 * 60 * 24,
        video: {
          room,
          roomJoin: true,
          canPublish: true,
          canSubscribe: true,
          canPublishData: true,
        },
      }),
    );
    const signature = crypto
      .createHmac('sha256', apiSecret)
      .update(`${header}.${payload}`)
      .digest();
    const token = `${header}.${payload}.${base64UrlEncode(signature)}`;
    res.json({ configured: true, url, token, room });
  } catch (error) {
    console.error('LiveKit token error:', error);
    res.status(500).json({ error: 'Erro ao gerar token LiveKit.' });
  }
});

app.post('/api/uploads', requireAuth, (req: AuthRequest, res) => {
  try {
    const { dataUrl, fileName } = req.body as { dataUrl?: string; fileName?: string };
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
      res.status(400).json({ error: 'Arquivo inválido.' });
      return;
    }
    const match = /^data:([a-zA-Z0-9/+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Formato de arquivo não suportado.' });
      return;
    }
    const mime = match[1].toLowerCase();
    const ext = ALLOWED_MIME_EXT[mime];
    if (!ext) {
      res.status(400).json({ error: 'Tipo de arquivo não permitido.' });
      return;
    }
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length > 100 * 1024 * 1024) {
      res.status(400).json({ error: 'Arquivo excede o limite técnico de 100 MB.' });
      return;
    }
    const id = `${crypto.randomBytes(12).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, id), buf);

    const attachmentType = mime.startsWith('image/')
      ? 'image'
      : mime.startsWith('video/')
        ? 'video'
        : mime.startsWith('audio/')
          ? 'audio'
          : 'file';

    res.json({
      url: `/api/uploads/${id}`,
      attachmentType,
      fileName: (fileName || `arquivo${ext}`).slice(0, 120),
    });
  } catch (error) {
    console.error('Upload failed:', error);
    res.status(500).json({ error: 'Falha ao enviar arquivo.' });
  }
});

app.get('/api/uploads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  if (!/^[a-f0-9]{24}\.[a-z0-9]+$/.test(safeName)) {
    res.status(400).json({ error: 'Nome de arquivo inválido.' });
    return;
  }
  const fullPath = path.join(UPLOAD_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Arquivo não encontrado.' });
    return;
  }
  res.sendFile(fullPath);
});

const enterAttempts = new Map<string, number[]>();

app.post('/api/auth/enter', async (req, res) => {
  try {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    const now = Date.now();
    const recent = (enterAttempts.get(ip) || []).filter((t) => now - t < 60_000);
    if (recent.length >= 20) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde um instante.' });
      return;
    }
    recent.push(now);
    enterAttempts.set(ip, recent);

    const rawName = String(req.body?.displayName ?? '')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, 50);
    if (rawName.length < 2) {
      res.status(400).json({ error: 'Digite seu nome ou apelido (mínimo 2 letras).' });
      return;
    }

    const uid = `nexus_${crypto.randomBytes(12).toString('hex')}`;
    const email = `${uid}@local.nexus`;
    const user = await getOrCreateUser({
      uid,
      email,
      displayName: rawName,
      photoUrl: '',
    });
    const token = createSessionToken({
      uid: user.uid,
      email: user.email,
      name: user.displayName,
      picture: user.avatarUrl || '',
    });
    res.json({ token, user });
  } catch (error) {
    console.error('Instant enter failed:', error);
    res.status(500).json({ error: 'Erro ao entrar no NEXUS.' });
  }
});

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await getOrCreateUser({
      uid: req.user!.uid,
      email: req.user!.email || '',
      displayName: req.user!.name,
      photoUrl: req.user!.picture,
    });
    res.json({ user });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Erro ao carregar perfil.' });
  }
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const updated = await updateUserProfile(current.id, req.body || {});
    // Sync connected WS client metadata
    for (const c of clients.values()) {
      if (c.userId === current.id) {
        c.displayName = updated.displayName;
        c.username = updated.username;
        c.avatarUrl = updated.avatarUrl;
        c.accentColor = updated.accentColor;
        c.status = updated.status;
      }
    }
    broadcastPresence();
    res.json({ user: updated });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao atualizar perfil.' });
  }
});

app.get('/api/users/search', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const q = String(req.query.q || '');
    const results = await searchUsers(q, current.id);
    const online = new Set(getOnlineUserIds());
    res.json({
      users: results.map((u) => ({ ...u, online: online.has(u.id) && u.status !== 'invisible' })),
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Erro ao buscar usuários.' });
  }
});

app.get('/api/friends', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const list = await getFriendships(current.id);
    const online = new Set(getOnlineUserIds());
    res.json({
      friendships: list.map((f) => ({
        ...f,
        friend: { ...f.friend, online: online.has(f.friend.id) && f.friend.status !== 'invisible' },
      })),
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Erro ao carregar amigos.' });
  }
});

app.post('/api/friends/request', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const identifier = String(req.body?.identifier || '');
    if (!identifier.trim()) {
      res.status(400).json({ error: 'Informe um @username ou e-mail.' });
      return;
    }
    const result = await sendFriendRequest(current.id, identifier);
    broadcastToUser(result.targetUserId, { type: 'notification:refresh' });
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao enviar solicitação.' });
  }
});

app.post('/api/friends/:id/respond', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const action = req.body?.action as 'accept' | 'reject' | 'block';
    if (!['accept', 'reject', 'block'].includes(action)) {
      res.status(400).json({ error: 'Ação inválida.' });
      return;
    }
    const result = await respondFriendRequest(current.id, Number(req.params.id), action);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao responder solicitação.' });
  }
});

app.post('/api/reports', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const targetUserId = Number(req.body?.targetUserId);
    const reason = String(req.body?.reason || '').trim();
    if (!targetUserId || !reason) {
      res.status(400).json({ error: 'Informe o motivo da denúncia.' });
      return;
    }
    const report = await createReport(current.id, targetUserId, reason);
    res.json({ report });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Erro ao enviar denúncia.' });
  }
});

app.get('/api/servers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const list = await getUserServers(current.id);
    const discover = await getPublicServers();
    res.json({ servers: list, discover });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Erro ao carregar servidores.' });
  }
});

app.post('/api/servers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const name = String(req.body?.name || '').trim();
    if (name.length < 2) {
      res.status(400).json({ error: 'Nome do servidor deve ter ao menos 2 caracteres.' });
      return;
    }
    const created = await createServer(current.id, {
      name,
      description: req.body?.description,
      isPublic: req.body?.isPublic,
    });
    res.json({ server: created });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Erro ao criar servidor.' });
  }
});

app.post('/api/servers/join', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const inviteCode = String(req.body?.inviteCode || '');
    const joined = await joinServerByInvite(current.id, inviteCode);
    res.json({ server: joined });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao entrar no servidor.' });
  }
});

app.get('/api/servers/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const details = await getServerDetails(Number(req.params.id), current.id);
    const online = new Set(getOnlineUserIds());
    res.json({
      ...details,
      members: details.members.map((m) => ({
        ...m,
        user: { ...m.user, online: online.has(m.user.id) && m.user.status !== 'invisible' },
      })),
    });
  } catch (error) {
    res.status(403).json({ error: error instanceof Error ? error.message : 'Erro ao abrir servidor.' });
  }
});

app.post('/api/servers/:id/channels', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const channel = await createChannel(current.id, Number(req.params.id), {
      name: String(req.body?.name || ''),
      type: req.body?.type || 'text',
      category: req.body?.category,
      description: req.body?.description,
      isPrivate: req.body?.isPrivate,
      isTemporary: req.body?.isTemporary,
      maxParticipants: req.body?.maxParticipants,
    });
    res.json({ channel });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao criar canal.' });
  }
});

app.delete('/api/servers/:id/channels/:channelId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    await deleteChannel(current.id, Number(req.params.id), Number(req.params.channelId));
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao remover canal.' });
  }
});

app.patch('/api/servers/:id/members/:userId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const updated = await updateMemberRole(
      current.id,
      Number(req.params.id),
      Number(req.params.userId),
      String(req.body?.role || ''),
    );
    res.json({ member: updated });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao alterar cargo.' });
  }
});

app.post('/api/servers/:id/events', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const title = String(req.body?.title || '').trim();
    if (!title) {
      res.status(400).json({ error: 'Informe um título para o evento.' });
      return;
    }
    const event = await createEvent(current.id, Number(req.params.id), {
      title,
      description: req.body?.description,
      startsAt: req.body?.startsAt || new Date(Date.now() + 86400000).toISOString(),
      location: req.body?.location,
    });
    res.json({ event });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao agendar evento.' });
  }
});

app.post('/api/events/:id/rsvp', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const result = await toggleEventRsvp(Number(req.params.id), current.id);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao confirmar presença.' });
  }
});

app.get('/api/events', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const events = await getUpcomingEventsForUser(current.id);
    res.json({ events });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Erro ao carregar eventos.' });
  }
});

app.get('/api/conversations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const list = await getUserConversations(current.id);
    const online = new Set(getOnlineUserIds());
    res.json({
      conversations: list.map((c) => ({
        ...c,
        members: c.members.map((m) => ({ ...m, online: online.has(m.id) && m.status !== 'invisible' })),
      })),
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Erro ao carregar conversas.' });
  }
});

app.post('/api/conversations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const memberIds = Array.isArray(req.body?.memberIds)
      ? req.body.memberIds.map((x: unknown) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
      : [];
    if (memberIds.length === 0) {
      res.status(400).json({ error: 'Selecione ao menos um participante.' });
      return;
    }
    const conversation = await createOrGetConversation(current.id, memberIds, {
      isGroup: Boolean(req.body?.isGroup),
      name: req.body?.name,
    });
    res.json({ conversation });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao criar conversa.' });
  }
});

app.get('/api/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const channelId = req.query.channelId ? Number(req.query.channelId) : undefined;
    const conversationId = req.query.conversationId ? Number(req.query.conversationId) : undefined;
    const search = req.query.search ? String(req.query.search) : undefined;

    if (channelId && !(await userCanAccessChannel(current.id, channelId))) {
      res.status(403).json({ error: 'Sem acesso a este canal.' });
      return;
    }
    if (conversationId && !(await userCanAccessConversation(current.id, conversationId))) {
      res.status(403).json({ error: 'Sem acesso a esta conversa.' });
      return;
    }
    if (!channelId && !conversationId) {
      res.status(400).json({ error: 'Informe um canal ou conversa.' });
      return;
    }

    const list = await getMessages({ channelId, conversationId, search });
    if (conversationId && list.length > 0) {
      await markConversationRead(current.id, conversationId, list[list.length - 1].id);
    }
    res.json({ messages: list });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Erro ao carregar mensagens.' });
  }
});

app.post('/api/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const channelId = req.body?.channelId ? Number(req.body.channelId) : null;
    const conversationId = req.body?.conversationId ? Number(req.body.conversationId) : null;
    if (channelId && !(await userCanAccessChannel(current.id, channelId))) {
      res.status(403).json({ error: 'Sem acesso a este canal.' });
      return;
    }
    if (conversationId && !(await userCanAccessConversation(current.id, conversationId))) {
      res.status(403).json({ error: 'Sem acesso a esta conversa.' });
      return;
    }

    const content = String(req.body?.content || '').trim();
    const attachmentUrl = req.body?.attachmentUrl ? String(req.body.attachmentUrl) : null;
    const poll = req.body?.poll || null;

    if (!content && !attachmentUrl && !poll) {
      res.status(400).json({ error: 'Mensagem vazia.' });
      return;
    }

    const msg = await createMessage({
      authorId: current.id,
      channelId,
      conversationId,
      content,
      replyToId: req.body?.replyToId ? Number(req.body.replyToId) : null,
      attachmentUrl,
      attachmentType: req.body?.attachmentType || null,
      attachmentName: req.body?.attachmentName || null,
      poll,
    });

    const roomKey = channelId ? `channel:${channelId}` : `conv:${conversationId}`;
    broadcastChatRoom(roomKey, { type: 'message:new', roomKey, message: msg });
    res.json({ message: msg });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Erro ao enviar mensagem.' });
  }
});

app.patch('/api/messages/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const updated = await editMessage(Number(req.params.id), current.id, String(req.body?.content || ''));
    const roomKey = updated.channelId ? `channel:${updated.channelId}` : `conv:${updated.conversationId}`;
    broadcastChatRoom(roomKey, { type: 'message:edit', roomKey, messageId: updated.id, content: updated.content });
    res.json({ message: updated });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao editar mensagem.' });
  }
});

app.delete('/api/messages/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const updated = await deleteMessage(Number(req.params.id), current.id);
    const roomKey = updated.channelId ? `channel:${updated.channelId}` : `conv:${updated.conversationId}`;
    broadcastChatRoom(roomKey, { type: 'message:delete', roomKey, messageId: updated.id });
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao apagar mensagem.' });
  }
});

app.post('/api/messages/:id/pin', requireAuth, async (req: AuthRequest, res) => {
  try {
    const updated = await togglePinMessage(Number(req.params.id));
    const roomKey = updated.channelId ? `channel:${updated.channelId}` : `conv:${updated.conversationId}`;
    broadcastChatRoom(roomKey, { type: 'message:pin', roomKey, messageId: updated.id, isPinned: updated.isPinned });
    res.json({ isPinned: updated.isPinned });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao fixar mensagem.' });
  }
});

app.post('/api/messages/:id/react', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const emoji = String(req.body?.emoji || '').trim();
    if (!emoji) {
      res.status(400).json({ error: 'Emoji inválido.' });
      return;
    }
    const result = await toggleReaction(Number(req.params.id), current.id, emoji);
    const roomKey = result.channelId ? `channel:${result.channelId}` : `conv:${result.conversationId}`;
    broadcastChatRoom(roomKey, { type: 'message:react', roomKey, messageId: result.messageId, reactions: result.reactions });
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao reagir.' });
  }
});

app.post('/api/polls/:id/vote', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const updated = await votePoll(Number(req.params.id), current.id, Number(req.body?.optionIndex ?? 0));
    const roomKey = updated.channelId ? `channel:${updated.channelId}` : `conv:${updated.conversationId}`;
    broadcastChatRoom(roomKey, {
      type: 'poll:update',
      roomKey,
      messageId: updated.messageId,
      poll: {
        id: updated.id,
        question: updated.question,
        options: updated.options,
        votes: updated.votes,
      },
    });
    res.json({ poll: updated });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Erro ao votar na enquete.' });
  }
});

app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const list = await getNotifications(current.id);
    res.json({ notifications: list });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Erro ao carregar notificações.' });
  }
});

app.post('/api/notifications/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await getUserByUid(req.user!.uid);
    if (!current) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const id = req.body?.id ? Number(req.body.id) : undefined;
    await markNotificationsRead(current.id, id);
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Erro ao atualizar notificações.' });
  }
});

app.get('/api/calls/active', requireAuth, (_req, res) => {
  res.json({ rooms: getCallRoomsSnapshot() });
});

app.get('/api/calls/history', requireAuth, async (_req, res) => {
  try {
    const history = await getCallHistory(25);
    res.json({ history });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Erro ao carregar histórico.' });
  }
});

// ---------- HTTP & WebSocket Boot ----------
const httpServer = http.createServer(app);
const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

wss.on('connection', (ws) => {
  ws.on('message', async (rawData) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(String(rawData));
    } catch {
      return;
    }

    const type = String(msg.type || '');

    if (type === 'auth') {
      try {
        const token = String(msg.token || '');
        const decoded = verifySessionToken(token);
        if (!decoded) {
          sendWs(ws, { type: 'auth:error', error: 'Sessão inválida.' });
          return;
        }
        const user = await getUserByUid(decoded.uid);
        if (!user) {
          sendWs(ws, { type: 'auth:error', error: 'Perfil não encontrado.' });
          return;
        }
        const client: ConnectedClient = {
          ws,
          userId: user.id,
          uid: user.uid,
          displayName: user.displayName,
          username: user.username,
          avatarUrl: user.avatarUrl,
          accentColor: user.accentColor,
          status: user.status,
          activeChatRoom: null,
          activeCallRoom: null,
          micOn: true,
          camOn: false,
          screenOn: false,
          speaking: false,
        };
        clients.set(ws, client);
        sendWs(ws, {
          type: 'auth:ok',
          onlineUserIds: getOnlineUserIds(),
          rooms: getCallRoomsSnapshot(),
        });
        broadcastPresence();
      } catch {
        sendWs(ws, { type: 'auth:error', error: 'Token inválido.' });
      }
      return;
    }

    const client = clients.get(ws);
    if (!client) return;

    if (type === 'room:join') {
      client.activeChatRoom = String(msg.roomKey || '') || null;
      return;
    }

    if (type === 'typing:start' || type === 'typing:stop') {
      const roomKey = String(msg.roomKey || '');
      if (!roomKey) return;
      for (const other of clients.values()) {
        if (other.ws !== ws && other.activeChatRoom === roomKey) {
          sendWs(other.ws, {
            type,
            roomKey,
            userId: client.userId,
            displayName: client.displayName,
          });
        }
      }
      return;
    }

    if (type === 'rtc:join') {
      const roomKey = String(msg.roomKey || '').slice(0, 80);
      const title = String(msg.title || roomKey).slice(0, 80);
      const mode = (['voice', 'video', 'screen'].includes(String(msg.mode)) ? String(msg.mode) : 'voice') as
        | 'voice'
        | 'video'
        | 'screen';

      if (!roomKey) return;
      client.activeCallRoom = roomKey;
      client.micOn = msg.micOn !== false;
      client.camOn = Boolean(msg.camOn);
      client.screenOn = Boolean(msg.screenOn);
      client.speaking = false;

      const isNew = !callRooms.has(roomKey);
      if (isNew) {
        callRooms.set(roomKey, {
          roomKey,
          title,
          mode,
          startedAt: new Date().toISOString(),
        });
        void recordCallStart(client.userId, roomKey, title, mode);
      }

      // Inform existing peers so WebRTC offers can be negotiated
      const peers: Array<{ userId: number; displayName: string; avatarUrl: string; accentColor: string }> = [];
      for (const other of clients.values()) {
        if (other.ws !== ws && other.activeCallRoom === roomKey) {
          peers.push({
            userId: other.userId,
            displayName: other.displayName,
            avatarUrl: other.avatarUrl,
            accentColor: other.accentColor,
          });
          sendWs(other.ws, {
            type: 'rtc:peer-joined',
            roomKey,
            peer: {
              userId: client.userId,
              displayName: client.displayName,
              username: client.username,
              avatarUrl: client.avatarUrl,
              accentColor: client.accentColor,
            },
          });
        }
      }
      sendWs(ws, { type: 'rtc:joined', roomKey, peers });
      broadcastCallRooms();
      return;
    }

    if (type === 'rtc:leave') {
      const oldRoom = client.activeCallRoom;
      client.activeCallRoom = null;
      client.screenOn = false;
      client.speaking = false;
      if (oldRoom) {
        for (const other of clients.values()) {
          if (other.activeCallRoom === oldRoom) {
            sendWs(other.ws, { type: 'rtc:peer-left', roomKey: oldRoom, userId: client.userId });
          }
        }
      }
      broadcastCallRooms();
      return;
    }

    if (type === 'rtc:media-state') {
      if (typeof msg.micOn === 'boolean') client.micOn = msg.micOn;
      if (typeof msg.camOn === 'boolean') client.camOn = msg.camOn;
      if (typeof msg.screenOn === 'boolean') client.screenOn = msg.screenOn;
      if (typeof msg.speaking === 'boolean') client.speaking = msg.speaking;
      broadcastCallRooms();
      return;
    }

    if (type === 'watch:sync') {
      const roomKey = String(msg.roomKey || '');
      if (!roomKey) return;
      const payload = {
        type: 'watch:sync',
        roomKey,
        action: String(msg.action || ''),
        url: typeof msg.url === 'string' ? msg.url.slice(0, 1000) : '',
        time: typeof msg.time === 'number' ? msg.time : 0,
        displayName: client.displayName,
        userId: client.userId,
      };
      for (const other of clients.values()) {
        if (
          other.ws !== ws &&
          (other.activeCallRoom === roomKey || other.activeChatRoom === roomKey)
        ) {
          sendWs(other.ws, payload);
        }
      }
      return;
    }

    if (type === 'rtc:offer' || type === 'rtc:answer' || type === 'rtc:ice-candidate') {
      const targetUserId = Number(msg.targetUserId);
      const roomKey = String(msg.roomKey || '');
      for (const other of clients.values()) {
        if (other.userId === targetUserId && other.activeCallRoom === roomKey) {
          sendWs(other.ws, {
            type,
            roomKey,
            fromUserId: client.userId,
            sdp: msg.sdp,
            candidate: msg.candidate,
          });
        }
      }
    }
  });

  ws.on('close', () => {
    const client = clients.get(ws);
    if (!client) return;
    const oldCallRoom = client.activeCallRoom;
    clients.delete(ws);
    if (oldCallRoom) {
      for (const other of clients.values()) {
        if (other.activeCallRoom === oldCallRoom) {
          sendWs(other.ws, { type: 'rtc:peer-left', roomKey: oldCallRoom, userId: client.userId });
        }
      }
      broadcastCallRooms();
    }
    broadcastPresence();
  });
});

// ---------- Vite Dev / Static Production Mount ----------
async function start() {
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXUS server listening on http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start NEXUS server:', err);
  process.exit(1);
});
