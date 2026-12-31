import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import crypto from 'node:crypto';
import { db } from './index.ts';
import {
  callHistory,
  channels,
  communityEvents,
  conversationMembers,
  conversations,
  friendships,
  messageReactions,
  messages,
  notifications,
  polls,
  reports,
  serverMembers,
  servers,
  users,
} from './schema.ts';

const STARTER_BANNER_GAMING = '/src/assets/images/server_banner_gaming_1798745608991.jpg';
const STARTER_BANNER_STUDIO = '/src/assets/images/server_banner_studio_1798745612052.jpg';

function wrapDbError(context: string, error: unknown): never {
  console.error(`Database error (${context}):`, error);
  throw new Error('Erro interno ao acessar o banco de dados.', { cause: error });
}

function generateUsernameBase(email: string, displayName: string): string {
  const raw = (displayName || email.split('@')[0] || 'usuario')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 18);
  return raw || 'usuario';
}

function generateInviteCode(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string;
  photoUrl?: string;
}) {
  try {
    const existing = await db.select().from(users).where(eq(users.uid, params.uid)).limit(1);
    if (existing[0]) {
      const updated = await db
        .update(users)
        .set({ email: params.email, updatedAt: new Date() })
        .where(eq(users.uid, params.uid))
        .returning();
      await ensureStarterCommunities(updated[0].id);
      return updated[0];
    }

    const base = generateUsernameBase(params.email, params.displayName || '');
    const suffix = crypto.randomInt(100, 9999);
    const username = `${base}_${suffix}`;
    const displayName = (params.displayName || params.email.split('@')[0] || 'Usuário').slice(0, 50);

    const [created] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        username,
        displayName,
        avatarUrl: params.photoUrl || '',
        bannerUrl: STARTER_BANNER_GAMING,
        bio: 'Conectado no NEXUS.',
        status: 'online',
        isPublic: true,
        accentColor: '#4F7DF3',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: params.email, updatedAt: new Date() },
      })
      .returning();

    await ensureStarterCommunities(created.id);
    return created;
  } catch (error) {
    wrapDbError('getOrCreateUser', error);
  }
}

export async function ensureStarterCommunities(userId: number) {
  try {
    const existingServers = await db.select().from(servers).where(eq(servers.isPublic, true)).limit(2);

    if (existingServers.length === 0) {
      const [s1] = await db
        .insert(servers)
        .values({
          name: 'NEXUS Brasil',
          description: 'Comunidade oficial aberta para voz, vídeo e compartilhamento de tela em qualquer rede.',
          bannerUrl: STARTER_BANNER_GAMING,
          ownerId: userId,
          inviteCode: 'NEXUSBR',
          isPublic: true,
          maxMembers: 500,
        })
        .onConflictDoNothing()
        .returning();

      const [s2] = await db
        .insert(servers)
        .values({
          name: 'Estúdio & Áudio',
          description: 'Salas dedicadas para música, podcasts, transmissões ao vivo e criação em grupo.',
          bannerUrl: STARTER_BANNER_STUDIO,
          ownerId: userId,
          inviteCode: 'ESTUDIO',
          isPublic: true,
          maxMembers: 250,
        })
        .onConflictDoNothing()
        .returning();

      const createdServers = [s1, s2].filter(Boolean);
      for (const srv of createdServers) {
        await db
          .insert(serverMembers)
          .values({ serverId: srv.id, userId, role: 'owner' })
          .onConflictDoNothing();

        if (srv.inviteCode === 'NEXUSBR') {
          await db.insert(channels).values([
            { serverId: srv.id, category: 'Boas-vindas', name: 'geral', type: 'text', description: 'Conversa aberta da comunidade', position: 0 },
            { serverId: srv.id, category: 'Boas-vindas', name: 'anuncios', type: 'text', description: 'Novidades e avisos', position: 1 },
            { serverId: srv.id, category: 'Comunidade', name: 'jogos-e-lives', type: 'text', description: 'Marque partidas e transmissões', position: 2 },
            { serverId: srv.id, category: 'Salas de Voz', name: 'Sala Principal', type: 'voice', description: 'Chamada sem limite de tempo', maxParticipants: 0, position: 3 },
            { serverId: srv.id, category: 'Salas de Voz', name: 'Lounge Noturno', type: 'voice', description: 'Conversa livre em grupo', maxParticipants: 0, position: 4 },
            { serverId: srv.id, category: 'Vídeo & Tela', name: 'Transmissão HD', type: 'video', description: 'Compartilhe tela em 1080p/60fps', maxParticipants: 0, position: 5 },
          ]);
          await db.insert(communityEvents).values({
            serverId: srv.id,
            creatorId: userId,
            title: 'Encontro Aberto de Voz & Tela',
            description: 'Teste de áudio, vídeo e compartilhamento de tela entre redes Wi-Fi e dados móveis.',
            startsAt: new Date(Date.now() + 86400000 * 2).toISOString(),
            location: 'Sala Principal',
            rsvpJson: JSON.stringify([userId]),
          });
        } else {
          await db.insert(channels).values([
            { serverId: srv.id, category: 'Produção', name: 'mixagem', type: 'text', description: 'Troca de dicas e arquivos de áudio', position: 0 },
            { serverId: srv.id, category: 'Produção', name: 'referencias', type: 'text', description: 'Links, músicas e podcasts', position: 1 },
            { serverId: srv.id, category: 'Ao Vivo', name: 'Cabine de Gravação', type: 'voice', description: 'Baixa latência para gravação', maxParticipants: 0, position: 2 },
            { serverId: srv.id, category: 'Ao Vivo', name: 'Sessão de Tela', type: 'video', description: 'Apresente projetos ao vivo', maxParticipants: 0, position: 3 },
          ]);
        }
      }
      return;
    }

    for (const srv of existingServers) {
      await db
        .insert(serverMembers)
        .values({ serverId: srv.id, userId, role: 'member' })
        .onConflictDoNothing();
    }
  } catch (error) {
    console.error('Starter community sync skipped:', error);
  }
}

export async function getUserByUid(uid: string) {
  try {
    const [row] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return row ?? null;
  } catch (error) {
    wrapDbError('getUserByUid', error);
  }
}

export async function updateUserProfile(
  userId: number,
  data: {
    displayName?: string;
    username?: string;
    bio?: string;
    status?: string;
    isPublic?: boolean;
    avatarUrl?: string;
    bannerUrl?: string;
    accentColor?: string;
    phone?: string;
  },
) {
  try {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (data.displayName !== undefined) patch.displayName = data.displayName.trim().slice(0, 50);
    if (data.username !== undefined) {
      const clean = data.username
        .toLowerCase()
        .replace(/[^a-z0-9_.-]/g, '')
        .slice(0, 28);
      if (clean.length < 3) {
        throw new Error('Nome de usuário deve ter pelo menos 3 caracteres.');
      }
      patch.username = clean;
    }
    if (data.bio !== undefined) patch.bio = data.bio.slice(0, 240);
    if (data.status !== undefined && ['online', 'idle', 'dnd', 'invisible'].includes(data.status)) {
      patch.status = data.status;
    }
    if (data.isPublic !== undefined) patch.isPublic = Boolean(data.isPublic);
    if (data.avatarUrl !== undefined) patch.avatarUrl = data.avatarUrl.slice(0, 500);
    if (data.bannerUrl !== undefined) patch.bannerUrl = data.bannerUrl.slice(0, 500);
    if (data.accentColor !== undefined && /^#[0-9a-fA-F]{6}$/.test(data.accentColor)) {
      patch.accentColor = data.accentColor;
    }
    if (data.phone !== undefined) patch.phone = data.phone.slice(0, 30);

    const [updated] = await db.update(users).set(patch).where(eq(users.id, userId)).returning();
    return updated;
  } catch (error) {
    if (error instanceof Error && error.message.includes('Nome de usuário')) throw error;
    const pgErr = error as { code?: string; cause?: { code?: string } };
    if (pgErr?.code === '23505' || pgErr?.cause?.code === '23505') {
      throw new Error('Este nome de usuário já está em uso.');
    }
    wrapDbError('updateUserProfile', error);
  }
}

export async function searchUsers(query: string, excludeUserId: number) {
  try {
    const q = `%${query.trim()}%`;
    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        bannerUrl: users.bannerUrl,
        bio: users.bio,
        status: users.status,
        isPublic: users.isPublic,
        accentColor: users.accentColor,
      })
      .from(users)
      .where(
        and(
          sql`${users.id} != ${excludeUserId}`,
          or(ilike(users.username, q), ilike(users.displayName, q), ilike(users.email, q)),
        ),
      )
      .limit(20);
    return rows;
  } catch (error) {
    wrapDbError('searchUsers', error);
  }
}

export async function getFriendships(userId: number) {
  try {
    const rows = await db
      .select({
        id: friendships.id,
        requesterId: friendships.requesterId,
        addresseeId: friendships.addresseeId,
        status: friendships.status,
        createdAt: friendships.createdAt,
      })
      .from(friendships)
      .where(or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)))
      .orderBy(desc(friendships.createdAt));

    if (rows.length === 0) return [];
    const friendIds = Array.from(
      new Set(rows.map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId))),
    );
    const friendsRows = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        bannerUrl: users.bannerUrl,
        bio: users.bio,
        status: users.status,
        isPublic: users.isPublic,
        accentColor: users.accentColor,
      })
      .from(users)
      .where(inArray(users.id, friendIds));

    const map = new Map(friendsRows.map((u) => [u.id, u]));
    return rows
      .map((r) => {
        const fid = r.requesterId === userId ? r.addresseeId : r.requesterId;
        const friend = map.get(fid);
        if (!friend) return null;
        return {
          id: r.id,
          status: r.status,
          direction: r.requesterId === userId ? 'outgoing' : 'incoming',
          friend,
          createdAt: r.createdAt.toISOString(),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  } catch (error) {
    wrapDbError('getFriendships', error);
  }
}

export async function sendFriendRequest(requesterId: number, identifier: string) {
  try {
    const clean = identifier.trim().replace(/^@/, '').toLowerCase();
    const [target] = await db
      .select()
      .from(users)
      .where(or(ilike(users.username, clean), ilike(users.email, clean)))
      .limit(1);

    if (!target) {
      throw new Error('Usuário não encontrado. Verifique o @username ou e-mail.');
    }
    if (target.id === requesterId) {
      throw new Error('Você não pode adicionar a si mesmo.');
    }

    const existing = await db
      .select()
      .from(friendships)
      .where(
        or(
          and(eq(friendships.requesterId, requesterId), eq(friendships.addresseeId, target.id)),
          and(eq(friendships.requesterId, target.id), eq(friendships.addresseeId, requesterId)),
        ),
      )
      .limit(1);

    if (existing[0]) {
      if (existing[0].status === 'accepted') throw new Error('Vocês já são amigos.');
      if (existing[0].status === 'blocked') throw new Error('Não é possível enviar solicitação.');
      if (existing[0].requesterId === target.id) {
        const [accepted] = await db
          .update(friendships)
          .set({ status: 'accepted' })
          .where(eq(friendships.id, existing[0].id))
          .returning();
        return { friendship: accepted, targetUserId: target.id, autoAccepted: true };
      }
      throw new Error('Solicitação já enviada.');
    }

    const [created] = await db
      .insert(friendships)
      .values({ requesterId, addresseeId: target.id, status: 'pending' })
      .returning();

    const [requester] = await db
      .select({ displayName: users.displayName, username: users.username })
      .from(users)
      .where(eq(users.id, requesterId))
      .limit(1);

    await db.insert(notifications).values({
      userId: target.id,
      type: 'friend_request',
      title: 'Nova solicitação de amizade',
      body: `${requester?.displayName || 'Alguém'} (@${requester?.username || ''}) quer se conectar com você.`,
      metadataJson: JSON.stringify({ friendshipId: created.id, fromUserId: requesterId }),
    });

    return { friendship: created, targetUserId: target.id, autoAccepted: false };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Usuário') ||
        error.message.includes('Vocês') ||
        error.message.includes('Não é possível') ||
        error.message.includes('Solicitação') ||
        error.message.includes('si mesmo'))
    ) {
      throw error;
    }
    wrapDbError('sendFriendRequest', error);
  }
}

export async function respondFriendRequest(userId: number, friendshipId: number, action: 'accept' | 'reject' | 'block') {
  try {
    const [row] = await db
      .select()
      .from(friendships)
      .where(eq(friendships.id, friendshipId))
      .limit(1);
    if (!row) throw new Error('Solicitação não encontrada.');
    if (row.requesterId !== userId && row.addresseeId !== userId) {
      throw new Error('Sem permissão para alterar esta relação.');
    }

    if (action === 'reject') {
      await db.delete(friendships).where(eq(friendships.id, friendshipId));
      return { deleted: true };
    }
    if (action === 'accept') {
      if (row.addresseeId !== userId) throw new Error('Apenas o destinatário pode aceitar.');
      const [updated] = await db
        .update(friendships)
        .set({ status: 'accepted' })
        .where(eq(friendships.id, friendshipId))
        .returning();
      return { friendship: updated };
    }
    const [blocked] = await db
      .update(friendships)
      .set({ status: 'blocked', requesterId: userId, addresseeId: row.requesterId === userId ? row.addresseeId : row.requesterId })
      .where(eq(friendships.id, friendshipId))
      .returning();
    return { friendship: blocked };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('não encontrada') ||
        error.message.includes('permissão') ||
        error.message.includes('destinatário'))
    ) {
      throw error;
    }
    wrapDbError('respondFriendRequest', error);
  }
}

export async function createReport(reporterId: number, targetUserId: number, reason: string) {
  try {
    const [created] = await db
      .insert(reports)
      .values({ reporterId, targetUserId, reason: reason.trim().slice(0, 500) })
      .returning();
    return created;
  } catch (error) {
    wrapDbError('createReport', error);
  }
}

export async function getUserServers(userId: number) {
  try {
    const rows = await db
      .select({
        id: servers.id,
        name: servers.name,
        description: servers.description,
        iconUrl: servers.iconUrl,
        bannerUrl: servers.bannerUrl,
        ownerId: servers.ownerId,
        inviteCode: servers.inviteCode,
        isPublic: servers.isPublic,
        maxMembers: servers.maxMembers,
        createdAt: servers.createdAt,
        role: serverMembers.role,
      })
      .from(serverMembers)
      .innerJoin(servers, eq(serverMembers.serverId, servers.id))
      .where(eq(serverMembers.userId, userId))
      .orderBy(asc(servers.createdAt));

    if (rows.length === 0) return [];
    const serverIds = rows.map((r) => r.id);
    const counts = await db
      .select({
        serverId: serverMembers.serverId,
        count: sql<number>`count(*)::int`,
      })
      .from(serverMembers)
      .where(inArray(serverMembers.serverId, serverIds))
      .groupBy(serverMembers.serverId);

    const countMap = new Map(counts.map((c) => [c.serverId, c.count]));
    return rows.map((r) => ({
      ...r,
      memberCount: countMap.get(r.id) ?? 1,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('getUserServers', error);
  }
}

export async function createServer(
  ownerId: number,
  params: { name: string; description?: string; isPublic?: boolean; bannerUrl?: string },
) {
  try {
    const inviteCode = generateInviteCode();
    const [created] = await db
      .insert(servers)
      .values({
        name: params.name.trim().slice(0, 60),
        description: (params.description || '').trim().slice(0, 240),
        bannerUrl: params.bannerUrl || STARTER_BANNER_GAMING,
        ownerId,
        inviteCode,
        isPublic: params.isPublic ?? true,
        maxMembers: 500,
      })
      .returning();

    await db.insert(serverMembers).values({
      serverId: created.id,
      userId: ownerId,
      role: 'owner',
    });

    await db.insert(channels).values([
      { serverId: created.id, category: 'Texto', name: 'geral', type: 'text', description: 'Canal principal de mensagens', position: 0 },
      { serverId: created.id, category: 'Voz', name: 'Sala Principal', type: 'voice', description: 'Chamada ilimitada em grupo', maxParticipants: 0, position: 1 },
      { serverId: created.id, category: 'Vídeo & Tela', name: 'Transmissão ao Vivo', type: 'video', description: 'Vídeo e compartilhamento de tela HD', maxParticipants: 0, position: 2 },
    ]);

    return {
      ...created,
      role: 'owner' as const,
      memberCount: 1,
      createdAt: created.createdAt.toISOString(),
    };
  } catch (error) {
    wrapDbError('createServer', error);
  }
}

export async function joinServerByInvite(userId: number, inviteCode: string) {
  try {
    const clean = inviteCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const [srv] = await db
      .select()
      .from(servers)
      .where(eq(servers.inviteCode, clean))
      .limit(1);
    if (!srv) throw new Error('Código de convite inválido ou expirado.');

    await db
      .insert(serverMembers)
      .values({ serverId: srv.id, userId, role: 'member' })
      .onConflictDoNothing();

    return srv;
  } catch (error) {
    if (error instanceof Error && error.message.includes('convite')) throw error;
    wrapDbError('joinServerByInvite', error);
  }
}

export async function getPublicServers() {
  try {
    return await db
      .select({
        id: servers.id,
        name: servers.name,
        description: servers.description,
        bannerUrl: servers.bannerUrl,
        inviteCode: servers.inviteCode,
        isPublic: servers.isPublic,
        maxMembers: servers.maxMembers,
      })
      .from(servers)
      .where(eq(servers.isPublic, true))
      .limit(20);
  } catch (error) {
    wrapDbError('getPublicServers', error);
  }
}

export async function getServerDetails(serverId: number, userId: number) {
  try {
    const [membership] = await db
      .select()
      .from(serverMembers)
      .where(and(eq(serverMembers.serverId, serverId), eq(serverMembers.userId, userId)))
      .limit(1);
    if (!membership) throw new Error('Você não faz parte deste servidor.');

    const chRows = await db
      .select()
      .from(channels)
      .where(eq(channels.serverId, serverId))
      .orderBy(asc(channels.position), asc(channels.id));

    const memRows = await db
      .select({
        id: serverMembers.id,
        role: serverMembers.role,
        joinedAt: serverMembers.joinedAt,
        user: {
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          bannerUrl: users.bannerUrl,
          bio: users.bio,
          status: users.status,
          isPublic: users.isPublic,
          accentColor: users.accentColor,
        },
      })
      .from(serverMembers)
      .innerJoin(users, eq(serverMembers.userId, users.id))
      .where(eq(serverMembers.serverId, serverId))
      .orderBy(asc(serverMembers.joinedAt));

    const evRows = await db
      .select({
        id: communityEvents.id,
        serverId: communityEvents.serverId,
        creatorId: communityEvents.creatorId,
        creatorName: users.displayName,
        title: communityEvents.title,
        description: communityEvents.description,
        startsAt: communityEvents.startsAt,
        location: communityEvents.location,
        rsvpJson: communityEvents.rsvpJson,
      })
      .from(communityEvents)
      .innerJoin(users, eq(communityEvents.creatorId, users.id))
      .where(eq(communityEvents.serverId, serverId))
      .orderBy(asc(communityEvents.startsAt));

    return {
      role: membership.role,
      channels: chRows,
      members: memRows.map((m) => ({
        ...m,
        joinedAt: m.joinedAt.toISOString(),
      })),
      events: evRows.map((e) => ({
        id: e.id,
        serverId: e.serverId,
        creatorId: e.creatorId,
        creatorName: e.creatorName,
        title: e.title,
        description: e.description,
        startsAt: e.startsAt,
        location: e.location,
        rsvpUserIds: safeJsonParse<number[]>(e.rsvpJson, []),
      })),
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('não faz parte')) throw error;
    wrapDbError('getServerDetails', error);
  }
}

export async function createChannel(
  userId: number,
  serverId: number,
  params: {
    name: string;
    type: 'text' | 'voice' | 'video';
    category?: string;
    description?: string;
    isPrivate?: boolean;
    isTemporary?: boolean;
    maxParticipants?: number;
  },
) {
  try {
    const [membership] = await db
      .select()
      .from(serverMembers)
      .where(and(eq(serverMembers.serverId, serverId), eq(serverMembers.userId, userId)))
      .limit(1);
    if (!membership || !['owner', 'admin', 'mod'].includes(membership.role)) {
      throw new Error('Apenas administradores ou moderadores podem criar canais.');
    }

    const cleanName =
      params.type === 'text'
        ? params.name.trim().toLowerCase().replace(/\s+/g, '-').slice(0, 40)
        : params.name.trim().slice(0, 40);

    const [created] = await db
      .insert(channels)
      .values({
        serverId,
        category: (params.category || (params.type === 'text' ? 'Texto' : 'Salas')).trim().slice(0, 30),
        name: cleanName || 'novo-canal',
        type: params.type,
        description: (params.description || '').slice(0, 160),
        isPrivate: Boolean(params.isPrivate),
        isTemporary: Boolean(params.isTemporary),
        maxParticipants: Math.max(0, Number(params.maxParticipants || 0)),
        position: 99,
      })
      .returning();

    return created;
  } catch (error) {
    if (error instanceof Error && error.message.includes('administradores')) throw error;
    wrapDbError('createChannel', error);
  }
}

export async function deleteChannel(userId: number, serverId: number, channelId: number) {
  try {
    const [membership] = await db
      .select()
      .from(serverMembers)
      .where(and(eq(serverMembers.serverId, serverId), eq(serverMembers.userId, userId)))
      .limit(1);
    if (!membership || !['owner', 'admin', 'mod'].includes(membership.role)) {
      throw new Error('Apenas administradores ou moderadores podem remover canais.');
    }
    const [deleted] = await db
      .delete(channels)
      .where(and(eq(channels.id, channelId), eq(channels.serverId, serverId)))
      .returning();
    if (!deleted) throw new Error('Canal não encontrado.');
    return deleted;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('administradores') || error.message.includes('não encontrado'))) {
      throw error;
    }
    wrapDbError('deleteChannel', error);
  }
}

export async function updateMemberRole(actorId: number, serverId: number, targetUserId: number, role: string) {
  try {
    const [actor] = await db
      .select()
      .from(serverMembers)
      .where(and(eq(serverMembers.serverId, serverId), eq(serverMembers.userId, actorId)))
      .limit(1);
    if (!actor || !['owner', 'admin'].includes(actor.role)) {
      throw new Error('Sem permissão para alterar cargos.');
    }
    if (!['admin', 'mod', 'member'].includes(role)) {
      throw new Error('Cargo inválido.');
    }
    const [updated] = await db
      .update(serverMembers)
      .set({ role })
      .where(and(eq(serverMembers.serverId, serverId), eq(serverMembers.userId, targetUserId)))
      .returning();
    return updated;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('permissão') || error.message.includes('Cargo'))) {
      throw error;
    }
    wrapDbError('updateMemberRole', error);
  }
}

export async function getUserConversations(userId: number) {
  try {
    const myMemberships = await db
      .select({
        conversationId: conversationMembers.conversationId,
        lastReadMessageId: conversationMembers.lastReadMessageId,
      })
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, userId));

    if (myMemberships.length === 0) return [];
    const convIds = myMemberships.map((m) => m.conversationId);
    const readMap = new Map(myMemberships.map((m) => [m.conversationId, m.lastReadMessageId]));

    const convRows = await db
      .select()
      .from(conversations)
      .where(inArray(conversations.id, convIds))
      .orderBy(desc(conversations.createdAt));

    const allMemRows = await db
      .select({
        conversationId: conversationMembers.conversationId,
        user: {
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          bannerUrl: users.bannerUrl,
          bio: users.bio,
          status: users.status,
          isPublic: users.isPublic,
          accentColor: users.accentColor,
        },
      })
      .from(conversationMembers)
      .innerJoin(users, eq(conversationMembers.userId, users.id))
      .where(inArray(conversationMembers.conversationId, convIds));

    const results = [];
    for (const conv of convRows) {
      const members = allMemRows.filter((m) => m.conversationId === conv.id).map((m) => m.user);
      const [lastMsg] = await db
        .select({
          id: messages.id,
          content: messages.content,
          attachmentType: messages.attachmentType,
          createdAt: messages.createdAt,
          authorName: users.displayName,
        })
        .from(messages)
        .innerJoin(users, eq(messages.authorId, users.id))
        .where(and(eq(messages.conversationId, conv.id), eq(messages.isDeleted, false)))
        .orderBy(desc(messages.createdAt))
        .limit(1);

      results.push({
        id: conv.id,
        name: conv.name,
        isGroup: conv.isGroup,
        members,
        lastMessage: lastMsg
          ? {
              ...lastMsg,
              createdAt: lastMsg.createdAt.toISOString(),
            }
          : null,
        lastReadMessageId: readMap.get(conv.id) ?? 0,
        createdAt: conv.createdAt.toISOString(),
      });
    }
    return results.sort((a, b) => {
      const tA = a.lastMessage ? Date.parse(a.lastMessage.createdAt) : Date.parse(a.createdAt);
      const tB = b.lastMessage ? Date.parse(b.lastMessage.createdAt) : Date.parse(b.createdAt);
      return tB - tA;
    });
  } catch (error) {
    wrapDbError('getUserConversations', error);
  }
}

export async function createOrGetConversation(
  creatorId: number,
  memberUserIds: number[],
  params: { isGroup?: boolean; name?: string },
) {
  try {
    const uniqueIds = Array.from(new Set([creatorId, ...memberUserIds]));
    const isGroup = Boolean(params.isGroup) || uniqueIds.length > 2;

    if (!isGroup && uniqueIds.length === 2) {
      const otherId = uniqueIds.find((id) => id !== creatorId)!;
      const myConvs = await db
        .select({ conversationId: conversationMembers.conversationId })
        .from(conversationMembers)
        .innerJoin(conversations, eq(conversationMembers.conversationId, conversations.id))
        .where(and(eq(conversationMembers.userId, creatorId), eq(conversations.isGroup, false)));

      for (const c of myConvs) {
        const mems = await db
          .select({ userId: conversationMembers.userId })
          .from(conversationMembers)
          .where(eq(conversationMembers.conversationId, c.conversationId));
        if (mems.length === 2 && mems.some((m) => m.userId === otherId)) {
          const all = await getUserConversations(creatorId);
          return all.find((x) => x.id === c.conversationId) ?? null;
        }
      }
    }

    const [created] = await db
      .insert(conversations)
      .values({
        name: isGroup ? (params.name || 'Grupo Privado').trim().slice(0, 60) : '',
        isGroup,
        creatorId,
      })
      .returning();

    for (const uid of uniqueIds) {
      await db
        .insert(conversationMembers)
        .values({ conversationId: created.id, userId: uid })
        .onConflictDoNothing();
    }

    const all = await getUserConversations(creatorId);
    return all.find((x) => x.id === created.id) ?? null;
  } catch (error) {
    wrapDbError('createOrGetConversation', error);
  }
}

export async function userCanAccessChannel(userId: number, channelId: number): Promise<boolean> {
  const [ch] = await db.select().from(channels).where(eq(channels.id, channelId)).limit(1);
  if (!ch) return false;
  const [mem] = await db
    .select()
    .from(serverMembers)
    .where(and(eq(serverMembers.serverId, ch.serverId), eq(serverMembers.userId, userId)))
    .limit(1);
  return Boolean(mem);
}

export async function userCanAccessConversation(userId: number, conversationId: number): Promise<boolean> {
  const [mem] = await db
    .select()
    .from(conversationMembers)
    .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, userId)))
    .limit(1);
  return Boolean(mem);
}

export async function getMessages(params: {
  channelId?: number;
  conversationId?: number;
  search?: string;
}) {
  try {
    const conds = [];
    if (params.channelId) conds.push(eq(messages.channelId, params.channelId));
    if (params.conversationId) conds.push(eq(messages.conversationId, params.conversationId));
    if (params.search && params.search.trim()) {
      conds.push(ilike(messages.content, `%${params.search.trim()}%`));
    }

    const rows = await db
      .select({
        id: messages.id,
        channelId: messages.channelId,
        conversationId: messages.conversationId,
        authorId: messages.authorId,
        content: messages.content,
        replyToId: messages.replyToId,
        attachmentUrl: messages.attachmentUrl,
        attachmentType: messages.attachmentType,
        attachmentName: messages.attachmentName,
        isPinned: messages.isPinned,
        isEdited: messages.isEdited,
        isDeleted: messages.isDeleted,
        createdAt: messages.createdAt,
        updatedAt: messages.updatedAt,
        author: {
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          status: users.status,
          accentColor: users.accentColor,
        },
      })
      .from(messages)
      .innerJoin(users, eq(messages.authorId, users.id))
      .where(and(...conds))
      .orderBy(asc(messages.createdAt))
      .limit(150);

    if (rows.length === 0) return [];
    const msgIds = rows.map((r) => r.id);

    const reactionsRows = await db
      .select()
      .from(messageReactions)
      .where(inArray(messageReactions.messageId, msgIds));

    const pollRows = await db
      .select()
      .from(polls)
      .where(inArray(polls.messageId, msgIds));

    const rowMap = new Map(rows.map((r) => [r.id, r]));
    const pollMap = new Map(
      pollRows.map((p) => [
        p.messageId!,
        {
          id: p.id,
          question: p.question,
          options: safeJsonParse<string[]>(p.optionsJson, []),
          votes: safeJsonParse<Record<string, number[]>>(p.votesJson, {}),
        },
      ]),
    );

    return rows.map((r) => {
      const grouped = new Map<string, number[]>();
      for (const rx of reactionsRows.filter((x) => x.messageId === r.id)) {
        const list = grouped.get(rx.emoji) || [];
        list.push(rx.userId);
        grouped.set(rx.emoji, list);
      }
      const replyTarget = r.replyToId ? rowMap.get(r.replyToId) : null;

      return {
        ...r,
        replyPreview: replyTarget
          ? {
              id: replyTarget.id,
              authorName: replyTarget.author.displayName,
              content: replyTarget.isDeleted ? 'Mensagem apagada' : replyTarget.content,
            }
          : null,
        poll: pollMap.get(r.id) || null,
        reactions: Array.from(grouped.entries()).map(([emoji, userIds]) => ({
          emoji,
          count: userIds.length,
          userIds,
        })),
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      };
    });
  } catch (error) {
    wrapDbError('getMessages', error);
  }
}

export async function createMessage(params: {
  authorId: number;
  channelId?: number | null;
  conversationId?: number | null;
  content: string;
  replyToId?: number | null;
  attachmentUrl?: string | null;
  attachmentType?: string | null;
  attachmentName?: string | null;
  poll?: { question: string; options: string[] } | null;
}) {
  try {
    const [created] = await db
      .insert(messages)
      .values({
        authorId: params.authorId,
        channelId: params.channelId ?? null,
        conversationId: params.conversationId ?? null,
        content: params.content.slice(0, 4000),
        replyToId: params.replyToId ?? null,
        attachmentUrl: params.attachmentUrl ?? null,
        attachmentType: params.attachmentType ?? (params.poll ? 'poll' : null),
        attachmentName: params.attachmentName ?? null,
      })
      .returning();

    let createdPoll = null;
    if (params.poll && params.poll.question.trim() && params.poll.options.length >= 2) {
      const [p] = await db
        .insert(polls)
        .values({
          messageId: created.id,
          channelId: params.channelId ?? null,
          conversationId: params.conversationId ?? null,
          authorId: params.authorId,
          question: params.poll.question.trim().slice(0, 200),
          optionsJson: JSON.stringify(params.poll.options.map((o) => o.trim().slice(0, 80)).filter(Boolean)),
          votesJson: '{}',
        })
        .returning();
      createdPoll = {
        id: p.id,
        question: p.question,
        options: safeJsonParse<string[]>(p.optionsJson, []),
        votes: {},
      };
    }

    const [author] = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        status: users.status,
        accentColor: users.accentColor,
      })
      .from(users)
      .where(eq(users.id, params.authorId))
      .limit(1);

    let replyPreview = null;
    if (created.replyToId) {
      const [rt] = await db
        .select({ id: messages.id, content: messages.content, isDeleted: messages.isDeleted, authorName: users.displayName })
        .from(messages)
        .innerJoin(users, eq(messages.authorId, users.id))
        .where(eq(messages.id, created.replyToId))
        .limit(1);
      if (rt) {
        replyPreview = {
          id: rt.id,
          authorName: rt.authorName,
          content: rt.isDeleted ? 'Mensagem apagada' : rt.content,
        };
      }
    }

    return {
      ...created,
      author,
      replyPreview,
      poll: createdPoll,
      reactions: [],
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  } catch (error) {
    wrapDbError('createMessage', error);
  }
}

export async function editMessage(messageId: number, userId: number, content: string) {
  try {
    const [existing] = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
    if (!existing) throw new Error('Mensagem não encontrada.');
    if (existing.authorId !== userId) throw new Error('Você só pode editar suas próprias mensagens.');
    const [updated] = await db
      .update(messages)
      .set({ content: content.slice(0, 4000), isEdited: true, updatedAt: new Date() })
      .where(eq(messages.id, messageId))
      .returning();
    return updated;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('não encontrada') || error.message.includes('próprias'))) {
      throw error;
    }
    wrapDbError('editMessage', error);
  }
}

export async function deleteMessage(messageId: number, userId: number) {
  try {
    const [existing] = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
    if (!existing) throw new Error('Mensagem não encontrada.');
    if (existing.authorId !== userId) throw new Error('Você só pode apagar suas próprias mensagens.');
    const [updated] = await db
      .update(messages)
      .set({ content: '', attachmentUrl: null, attachmentType: null, isDeleted: true, updatedAt: new Date() })
      .where(eq(messages.id, messageId))
      .returning();
    return updated;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('não encontrada') || error.message.includes('próprias'))) {
      throw error;
    }
    wrapDbError('deleteMessage', error);
  }
}

export async function togglePinMessage(messageId: number) {
  try {
    const [existing] = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
    if (!existing) throw new Error('Mensagem não encontrada.');
    const [updated] = await db
      .update(messages)
      .set({ isPinned: !existing.isPinned, updatedAt: new Date() })
      .where(eq(messages.id, messageId))
      .returning();
    return updated;
  } catch (error) {
    wrapDbError('togglePinMessage', error);
  }
}

export async function toggleReaction(messageId: number, userId: number, emoji: string) {
  try {
    const cleanEmoji = emoji.trim().slice(0, 8);
    const [existing] = await db
      .select()
      .from(messageReactions)
      .where(
        and(
          eq(messageReactions.messageId, messageId),
          eq(messageReactions.userId, userId),
          eq(messageReactions.emoji, cleanEmoji),
        ),
      )
      .limit(1);

    if (existing) {
      await db.delete(messageReactions).where(eq(messageReactions.id, existing.id));
    } else {
      await db.insert(messageReactions).values({ messageId, userId, emoji: cleanEmoji }).onConflictDoNothing();
    }

    const all = await db
      .select()
      .from(messageReactions)
      .where(eq(messageReactions.messageId, messageId));

    const grouped = new Map<string, number[]>();
    for (const rx of all) {
      const list = grouped.get(rx.emoji) || [];
      list.push(rx.userId);
      grouped.set(rx.emoji, list);
    }

    const [msg] = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
    return {
      messageId,
      channelId: msg?.channelId ?? null,
      conversationId: msg?.conversationId ?? null,
      reactions: Array.from(grouped.entries()).map(([e, userIds]) => ({
        emoji: e,
        count: userIds.length,
        userIds,
      })),
    };
  } catch (error) {
    wrapDbError('toggleReaction', error);
  }
}

export async function votePoll(pollId: number, userId: number, optionIndex: number) {
  try {
    const [poll] = await db.select().from(polls).where(eq(polls.id, pollId)).limit(1);
    if (!poll) throw new Error('Enquete não encontrada.');
    const votes = safeJsonParse<Record<string, number[]>>(poll.votesJson, {});
    const key = String(optionIndex);
    // Remove previous vote from this user so each vote toggles cleanly
    for (const k of Object.keys(votes)) {
      votes[k] = (votes[k] || []).filter((id) => id !== userId);
    }
    votes[key] = [...(votes[key] || []), userId];
    const [updated] = await db
      .update(polls)
      .set({ votesJson: JSON.stringify(votes) })
      .where(eq(polls.id, pollId))
      .returning();

    return {
      id: updated.id,
      messageId: updated.messageId,
      channelId: updated.channelId,
      conversationId: updated.conversationId,
      question: updated.question,
      options: safeJsonParse<string[]>(updated.optionsJson, []),
      votes,
    };
  } catch (error) {
    wrapDbError('votePoll', error);
  }
}

export async function createEvent(
  creatorId: number,
  serverId: number,
  params: { title: string; description?: string; startsAt: string; location?: string },
) {
  try {
    const [created] = await db
      .insert(communityEvents)
      .values({
        serverId,
        creatorId,
        title: params.title.trim().slice(0, 80),
        description: (params.description || '').trim().slice(0, 300),
        startsAt: params.startsAt,
        location: (params.location || 'Sala Principal').trim().slice(0, 60),
        rsvpJson: JSON.stringify([creatorId]),
      })
      .returning();
    const [creator] = await db
      .select({ displayName: users.displayName })
      .from(users)
      .where(eq(users.id, creatorId))
      .limit(1);
    return {
      ...created,
      creatorName: creator?.displayName || 'Membro',
      rsvpUserIds: [creatorId],
    };
  } catch (error) {
    wrapDbError('createEvent', error);
  }
}

export async function toggleEventRsvp(eventId: number, userId: number) {
  try {
    const [ev] = await db.select().from(communityEvents).where(eq(communityEvents.id, eventId)).limit(1);
    if (!ev) throw new Error('Evento não encontrado.');
    const current = safeJsonParse<number[]>(ev.rsvpJson, []);
    const next = current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId];
    await db
      .update(communityEvents)
      .set({ rsvpJson: JSON.stringify(next) })
      .where(eq(communityEvents.id, eventId));
    return { eventId, rsvpUserIds: next };
  } catch (error) {
    wrapDbError('toggleEventRsvp', error);
  }
}

export async function getNotifications(userId: number) {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    return rows.map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      body: r.body,
      isRead: r.isRead,
      metadata: safeJsonParse<Record<string, unknown>>(r.metadataJson, {}),
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('getNotifications', error);
  }
}

export async function markNotificationsRead(userId: number, notificationId?: number) {
  try {
    if (notificationId) {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)));
    } else {
      await db.update(notifications).set({ isRead: true }).where(eq(notifications.userId, userId));
    }
    return { ok: true };
  } catch (error) {
    wrapDbError('markNotificationsRead', error);
  }
}

export async function getCallHistory(limit = 20) {
  try {
    const rows = await db
      .select({
        id: callHistory.id,
        roomKey: callHistory.roomKey,
        title: callHistory.title,
        mode: callHistory.mode,
        participantCount: callHistory.participantCount,
        startedAt: callHistory.startedAt,
        endedAt: callHistory.endedAt,
        startedByName: users.displayName,
      })
      .from(callHistory)
      .innerJoin(users, eq(callHistory.startedById, users.id))
      .orderBy(desc(callHistory.startedAt))
      .limit(limit);

    return rows.map((r) => ({
      ...r,
      startedAt: r.startedAt.toISOString(),
      endedAt: r.endedAt ? r.endedAt.toISOString() : null,
    }));
  } catch (error) {
    wrapDbError('getCallHistory', error);
  }
}

export async function recordCallStart(userId: number, roomKey: string, title: string, mode: 'voice' | 'video' | 'screen') {
  try {
    const [created] = await db
      .insert(callHistory)
      .values({ roomKey, title, startedById: userId, mode, participantCount: 1 })
      .returning();
    return created;
  } catch (error) {
    console.error('recordCallStart error:', error);
    return null;
  }
}

export async function markConversationRead(userId: number, conversationId: number, messageId: number) {
  try {
    await db
      .update(conversationMembers)
      .set({ lastReadMessageId: messageId })
      .where(
        and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, userId)),
      );
    return { ok: true };
  } catch (error) {
    console.error('markConversationRead error:', error);
    return { ok: false };
  }
}

export async function getUpcomingEventsForUser(userId: number) {
  try {
    const memberships = await db
      .select({ serverId: serverMembers.serverId })
      .from(serverMembers)
      .where(eq(serverMembers.userId, userId));
    if (memberships.length === 0) return [];
    const serverIds = memberships.map((m) => m.serverId);

    const rows = await db
      .select({
        id: communityEvents.id,
        serverId: communityEvents.serverId,
        serverName: servers.name,
        creatorId: communityEvents.creatorId,
        creatorName: users.displayName,
        title: communityEvents.title,
        description: communityEvents.description,
        startsAt: communityEvents.startsAt,
        location: communityEvents.location,
        rsvpJson: communityEvents.rsvpJson,
      })
      .from(communityEvents)
      .innerJoin(servers, eq(communityEvents.serverId, servers.id))
      .innerJoin(users, eq(communityEvents.creatorId, users.id))
      .where(inArray(communityEvents.serverId, serverIds))
      .orderBy(asc(communityEvents.startsAt))
      .limit(10);

    return rows.map((e) => ({
      id: e.id,
      serverId: e.serverId,
      serverName: e.serverName,
      creatorId: e.creatorId,
      creatorName: e.creatorName,
      title: e.title,
      description: e.description,
      startsAt: e.startsAt,
      location: e.location,
      rsvpUserIds: safeJsonParse<number[]>(e.rsvpJson, []),
    }));
  } catch (error) {
    wrapDbError('getUpcomingEventsForUser', error);
  }
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
