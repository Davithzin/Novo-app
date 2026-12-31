import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Bell,
  Calendar,
  Check,
  Compass,
  Home,
  MessageSquare,
  MonitorUp,
  Phone,
  Plus,
  Search,
  Settings,
  User as UserIcon,
  Users,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { auth, authFetch, getIdToken } from './lib/firebase.ts';
import { useOnlineStatus } from './hooks/usePWAInstall.ts';
import { useWebRTC } from './hooks/useWebRTC.ts';
import type {
  ActiveCallRoom,
  CallHistoryEntry,
  NavTab,
  NexusConversation,
  NexusEvent,
  NexusFriendship,
  NexusNotification,
  NexusServer,
  NexusUser,
  RtcSettings,
} from './types/nexus.ts';
import { Avatar } from './components/Avatar.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { ChatPanel } from './components/ChatPanel.tsx';
import { CallStage } from './components/CallStage.tsx';
import { ServersView } from './components/ServersView.tsx';
import { FriendsView } from './components/FriendsView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { SettingsView } from './components/SettingsView.tsx';

const DEFAULT_SETTINGS: RtcSettings = {
  audioInputId: '',
  audioOutputId: '',
  videoInputId: '',
  screenResolution: '1080p',
  screenFps: 30,
  noiseSuppression: true,
  echoCancellation: true,
  dataSaver: false,
  lowLatency: true,
};

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<NexusUser | null>(null);
  const [tab, setTab] = useState<NavTab>('home');
  const [toast, setToast] = useState<string | null>(null);

  const [servers, setServers] = useState<NexusServer[]>([]);
  const [discoverServers, setDiscoverServers] = useState<
    Array<{
      id: number;
      name: string;
      description: string;
      bannerUrl: string;
      inviteCode: string;
      isPublic: boolean;
    }>
  >([]);
  const [selectedServerId, setSelectedServerId] = useState<number | null>(null);
  const [conversations, setConversations] = useState<NexusConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [friendships, setFriendships] = useState<NexusFriendship[]>([]);
  const [notifications, setNotifications] = useState<NexusNotification[]>([]);
  const [events, setEvents] = useState<Array<NexusEvent & { serverName?: string }>>([]);
  const [callHistory, setCallHistory] = useState<CallHistoryEntry[]>([]);
  const [activeCallRooms, setActiveCallRooms] = useState<ActiveCallRoom[]>([]);
  const [callExpanded, setCallExpanded] = useState(true);
  const [customRoomTitle, setCustomRoomTitle] = useState('');

  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatIsGroup, setNewChatIsGroup] = useState(false);
  const [newChatName, setNewChatName] = useState('');
  const [newChatQuery, setNewChatQuery] = useState('');
  const [newChatResults, setNewChatResults] = useState<NexusUser[]>([]);
  const [newChatSelectedIds, setNewChatSelectedIds] = useState<number[]>([]);
  const [newChatLoading, setNewChatLoading] = useState(false);
  const [creatingChat, setCreatingChat] = useState(false);

  const [settings, setSettings] = useState<RtcSettings>(() => {
    try {
      const saved = localStorage.getItem('nexus_rtc_settings');
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [incomingWsEvent, setIncomingWsEvent] = useState<{ seq: number; data: Record<string, unknown> } | null>(null);
  const wsSeqRef = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const rtcHandlerRef = useRef<(msg: Record<string, unknown>) => void>(() => undefined);
  const isOnline = useOnlineStatus();

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const updateSettings = useCallback((next: RtcSettings) => {
    setSettings(next);
    try {
      localStorage.setItem('nexus_rtc_settings', JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const rtc = useWebRTC({ sendWs, settings, onError: showToast });
  rtcHandlerRef.current = (msg) => {
    void rtc.handleSignaling(msg);
  };

  const refreshServers = useCallback(async () => {
    const res = await authFetch('/api/servers');
    if (res.ok) {
      const data = (await res.json()) as {
        servers: NexusServer[];
        discover?: Array<{
          id: number;
          name: string;
          description: string;
          bannerUrl: string;
          inviteCode: string;
          isPublic: boolean;
        }>;
      };
      setServers(data.servers || []);
      setDiscoverServers(data.discover || []);
      setSelectedServerId((prev) => prev ?? data.servers?.[0]?.id ?? null);
    }
  }, []);

  const refreshFriends = useCallback(async () => {
    const res = await authFetch('/api/friends');
    if (res.ok) {
      const data = (await res.json()) as { friendships: NexusFriendship[] };
      setFriendships(data.friendships || []);
    }
  }, []);

  const refreshConversations = useCallback(async () => {
    const res = await authFetch('/api/conversations');
    if (res.ok) {
      const data = (await res.json()) as { conversations: NexusConversation[] };
      setConversations(data.conversations || []);
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    const res = await authFetch('/api/notifications');
    if (res.ok) {
      const data = (await res.json()) as { notifications: NexusNotification[] };
      setNotifications(data.notifications || []);
    }
  }, []);

  const refreshEvents = useCallback(async () => {
    const res = await authFetch('/api/events');
    if (res.ok) {
      const data = (await res.json()) as { events: Array<NexusEvent & { serverName?: string }> };
      setEvents(data.events || []);
    }
  }, []);

  const refreshCallHistory = useCallback(async () => {
    const res = await authFetch('/api/calls/history');
    if (res.ok) {
      const data = (await res.json()) as { history: CallHistoryEntry[] };
      setCallHistory(data.history || []);
    }
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setCurrentUser(null);
        setAuthReady(true);
        wsRef.current?.close();
        wsRef.current = null;
        return;
      }
      try {
        const res = await authFetch('/api/me');
        if (res.ok) {
          const data = (await res.json()) as { user: NexusUser };
          setCurrentUser(data.user);
        } else {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          showToast(err.error || 'Erro ao carregar sua conta.');
        }
      } catch (err) {
        console.error('Failed to load profile:', err);
        showToast('Erro de rede ao carregar sua conta.');
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [showToast]);

  // Load domain data + WebSocket connection after user loads
  useEffect(() => {
    if (!currentUser) return;
    void Promise.all([
      refreshServers(),
      refreshFriends(),
      refreshConversations(),
      refreshNotifications(),
      refreshEvents(),
      refreshCallHistory(),
      rtc.loadRtcConfig(),
    ]);

    let closed = false;
    let reconnectTimer: number | null = null;

    const connectWs = async () => {
      if (closed) return;
      try {
        const token = await getIdToken();
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
        wsRef.current = ws;

        ws.onopen = () => {
          ws.send(JSON.stringify({ type: 'auth', token }));
        };

        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
            const type = String(msg.type || '');
            if (type === 'auth:ok' || type === 'rtc:rooms') {
              if (Array.isArray(msg.rooms)) setActiveCallRooms(msg.rooms as ActiveCallRoom[]);
            }
            if (type === 'notification:refresh') {
              void refreshNotifications();
              void refreshFriends();
            }
            if (type.startsWith('rtc:') && type !== 'rtc:rooms') {
              rtcHandlerRef.current(msg);
            }
            wsSeqRef.current += 1;
            setIncomingWsEvent({ seq: wsSeqRef.current, data: msg });
          } catch {
            // ignore malformed frames
          }
        };

        ws.onclose = () => {
          if (!closed) {
            reconnectTimer = window.setTimeout(() => void connectWs(), 2500);
          }
        };
      } catch {
        if (!closed) reconnectTimer = window.setTimeout(() => void connectWs(), 4000);
      }
    };

    void connectWs();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [
    currentUser?.id,
    refreshCallHistory,
    refreshConversations,
    refreshEvents,
    refreshFriends,
    refreshNotifications,
    refreshServers,
  ]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications],
  );

  useEffect(() => {
    if (!showNewChat) return;
    const trimmed = newChatQuery.trim();
    if (!trimmed) {
      setNewChatResults([]);
      setNewChatLoading(false);
      return;
    }
    let cancelled = false;
    setNewChatLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await authFetch(`/api/users/search?q=${encodeURIComponent(trimmed)}`);
        if (!cancelled && res.ok) {
          const data = (await res.json()) as { users: NexusUser[] };
          setNewChatResults(data.users || []);
        }
      } finally {
        if (!cancelled) setNewChatLoading(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showNewChat, newChatQuery]);

  const candidateUsers = useMemo(() => {
    const map = new Map<number, NexusUser>();
    for (const f of friendships) {
      if (f.status === 'accepted') {
        map.set(f.friend.id, f.friend);
      }
    }
    for (const u of newChatResults) {
      if (u.id !== currentUser?.id) {
        map.set(u.id, u);
      }
    }
    return Array.from(map.values());
  }, [friendships, newChatResults, currentUser?.id]);

  const closeNewChatModal = () => {
    setShowNewChat(false);
    setNewChatIsGroup(false);
    setNewChatName('');
    setNewChatQuery('');
    setNewChatResults([]);
    setNewChatSelectedIds([]);
  };

  const toggleNewChatUser = (userId: number) => {
    setNewChatSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const handleCreateConversation = async () => {
    if (newChatSelectedIds.length === 0 || creatingChat) return;
    setCreatingChat(true);
    try {
      const isGroup = newChatIsGroup || newChatSelectedIds.length > 1;
      const res = await authFetch('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({
          memberIds: newChatSelectedIds,
          isGroup,
          name: isGroup ? newChatName.trim() || 'Grupo Privado' : undefined,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { conversation: NexusConversation };
        await refreshConversations();
        setActiveConvId(data.conversation.id);
        setTab('messages');
        closeNewChatModal();
        showToast(isGroup ? 'Grupo privado criado!' : 'Conversa aberta!');
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(err.error || 'Erro ao criar conversa.');
      }
    } finally {
      setCreatingChat(false);
    }
  };

  const openDmWithUser = async (userId: number) => {
    const res = await authFetch('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ memberIds: [userId], isGroup: false }),
    });
    if (res.ok) {
      const data = (await res.json()) as { conversation: NexusConversation };
      await refreshConversations();
      setActiveConvId(data.conversation.id);
      setTab('messages');
    }
  };

  const handleJoinCall = async (roomKey: string, title: string, mode: 'voice' | 'video' | 'screen') => {
    setCallExpanded(true);
    await rtc.joinCall(roomKey, title, mode);
    void refreshCallHistory();
  };

  const markAllRead = async () => {
    await authFetch('/api/notifications/read', { method: 'POST', body: JSON.stringify({}) });
    await refreshNotifications();
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0E14] text-slate-400 text-sm">
        Carregando NEXUS...
      </div>
    );
  }

  if (!currentUser) {
    return <LoginScreen />;
  }

  const activeConversation = conversations.find((c) => c.id === activeConvId) || null;

  const navItems: Array<{ id: NavTab; label: string; icon: typeof Home; badge?: number }> = [
    { id: 'home', label: 'Início', icon: Home },
    { id: 'messages', label: 'Mensagens', icon: MessageSquare },
    { id: 'servers', label: 'Servidores', icon: Compass },
    { id: 'calls', label: 'Chamadas', icon: Phone, badge: activeCallRooms.length || undefined },
    { id: 'friends', label: 'Amigos', icon: Users },
    { id: 'notifications', label: 'Alertas', icon: Bell, badge: unreadCount || undefined },
    { id: 'profile', label: 'Perfil', icon: UserIcon },
    { id: 'settings', label: 'Ajustes', icon: Settings },
  ];

  const mobileTabs = navItems.slice(0, 5);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#0B0E14] text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-white/[0.07] bg-[#0F131C]">
        <div className="flex h-16 items-center gap-3 px-5 border-b border-white/[0.06]">
          <img src="/icon.svg" alt="NEXUS" className="h-8 w-8 rounded-lg" />
          <span className="font-display text-lg font-bold tracking-tight text-white">NEXUS</span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex h-11 w-full items-center justify-between rounded-xl px-3.5 text-sm font-medium transition whitespace-nowrap ${
                  active
                    ? 'bg-[#4F7DF3]/15 text-white'
                    : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`h-[18px] w-[18px] ${active ? 'text-[#4F7DF3]' : ''}`} />
                  <span>{item.label}</span>
                </span>
                {item.badge ? (
                  <span className="font-mono text-[11px] tabular-nums text-[#7DA2FF]">{item.badge}</span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => setTab('profile')}
          className="flex items-center gap-3 border-t border-white/[0.06] p-3.5 text-left hover:bg-white/[0.04]"
        >
          <Avatar
            src={currentUser.avatarUrl}
            name={currentUser.displayName}
            accentColor={currentUser.accentColor}
            status={currentUser.status}
            showStatus
            size="sm"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{currentUser.displayName}</p>
            <p className="truncate text-[11px] text-slate-400">@{currentUser.username}</p>
          </div>
        </button>
      </aside>

      {/* Main Content Area */}
      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Compact Mobile Top Bar */}
        <header className="flex lg:hidden h-13 shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#0F131C]/95 px-4 pt-safe backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="NEXUS" className="h-7 w-7 rounded-lg" />
            <span className="font-display text-base font-bold text-white">NEXUS</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab('notifications')}
              aria-label="Notificações"
              className="relative flex h-10 w-10 items-center justify-center rounded-xl text-slate-300"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#4F7DF3]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              aria-label="Configurações"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-300"
            >
              <Settings className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => setTab('profile')} aria-label="Perfil" className="ml-1">
              <Avatar
                src={currentUser.avatarUrl}
                name={currentUser.displayName}
                accentColor={currentUser.accentColor}
                status={currentUser.status}
                showStatus
                size="xs"
              />
            </button>
          </div>
        </header>

        {!isOnline && (
          <div className="bg-amber-500/20 border-b border-amber-500/30 px-4 py-1.5 text-center text-xs text-amber-200">
            Sem conexão com a internet — tentando reconectar automaticamente.
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* HOME TAB */}
          {tab === 'home' && (
            <div className="mx-auto max-w-5xl space-y-8 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                    Olá, {currentUser.displayName.split(' ')[0]}
                  </h1>
                  <p className="mt-1 text-sm text-slate-400">
                    Chamadas ilimitadas e compartilhamento de tela em qualquer rede.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleJoinCall(`instant-${Date.now()}`, 'Sala Rápida NEXUS', 'video')
                  }
                  className="h-11 px-5 rounded-xl bg-[#4F7DF3] hover:bg-[#3f6de3] text-sm font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <Video className="h-4 w-4" />
                  <span>Iniciar chamada</span>
                </button>
              </div>

              {/* Quick Actions */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  {
                    label: 'Voz ilimitada',
                    sub: 'Entrar agora',
                    icon: Volume2,
                    action: () => void handleJoinCall('nexus-voz-aberta', 'Sala Aberta de Voz', 'voice'),
                  },
                  {
                    label: 'Compartilhar tela',
                    sub: 'Até 1440p / 60 FPS',
                    icon: MonitorUp,
                    action: () => void handleJoinCall('nexus-tela-hd', 'Transmissão de Tela', 'screen'),
                  },
                  {
                    label: 'Servidores',
                    sub: `${servers.length} comunidades`,
                    icon: Compass,
                    action: () => setTab('servers'),
                  },
                  {
                    label: 'Mensagens',
                    sub: `${conversations.length} conversas`,
                    icon: MessageSquare,
                    action: () => setTab('messages'),
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.label}
                      type="button"
                      onClick={card.action}
                      className="flex flex-col items-start gap-2 rounded-2xl border border-white/[0.07] bg-[#121722] p-4 text-left hover:bg-[#181F2D] transition"
                    >
                      <Icon className="h-5 w-5 text-[#4F7DF3]" />
                      <div>
                        <p className="text-sm font-semibold text-white">{card.label}</p>
                        <p className="text-xs text-slate-400">{card.sub}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Live Voice/Video Rooms */}
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-display text-lg font-semibold text-white">Salas ativas agora</h2>
                  <button
                    type="button"
                    onClick={() => setTab('calls')}
                    className="text-xs font-medium text-[#7DA2FF] hover:underline"
                  >
                    Ver chamadas
                  </button>
                </div>
                {activeCallRooms.length === 0 ? (
                  <div className="rounded-3xl border border-white/[0.07] bg-[#121722] p-6 text-center">
                    <p className="text-sm text-slate-300">Nenhuma sala aberta neste instante.</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Abra uma chamada de voz, vídeo ou transmissão de tela para convidar pessoas de qualquer rede.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {activeCallRooms.map((room) => (
                      <div
                        key={room.roomKey}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#121722] p-4"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-white">{room.title}</p>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {room.participants.length} na sala · {room.mode}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleJoinCall(room.roomKey, room.title, room.mode)}
                          className="h-9 px-4 rounded-xl bg-emerald-500/20 text-emerald-300 text-xs font-semibold whitespace-nowrap"
                        >
                          Entrar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Servers preview */}
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-display text-lg font-semibold text-white">Suas comunidades</h2>
                  <button
                    type="button"
                    onClick={() => setTab('servers')}
                    className="text-xs font-medium text-[#7DA2FF] hover:underline"
                  >
                    Abrir servidores
                  </button>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {servers.map((srv) => (
                    <button
                      key={srv.id}
                      type="button"
                      onClick={() => {
                        setSelectedServerId(srv.id);
                        setTab('servers');
                      }}
                      className="group overflow-hidden rounded-3xl border border-white/[0.07] bg-[#121722] text-left hover:border-white/[0.15] transition"
                    >
                      <div className="relative h-28 bg-[#181F2D]">
                        {srv.bannerUrl && (
                          <img
                            src={srv.bannerUrl}
                            alt={srv.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#121722] via-transparent to-transparent" />
                      </div>
                      <div className="p-4">
                        <h3 className="font-display text-base font-semibold text-white">{srv.name}</h3>
                        <p className="mt-1 text-xs text-slate-400 line-clamp-2">{srv.description}</p>
                        <p className="mt-2 text-xs text-slate-500">
                          {srv.memberCount} membro(s) · Convite {srv.inviteCode}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              {/* Upcoming Events */}
              {events.length > 0 && (
                <section>
                  <h2 className="font-display text-lg font-semibold text-white mb-3">Próximos eventos</h2>
                  <div className="space-y-2.5">
                    {events.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.07] bg-[#121722] px-4 py-3.5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Calendar className="h-5 w-5 text-[#4F7DF3] shrink-0" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-white">{ev.title}</p>
                            <p className="text-xs text-slate-400">
                              {new Date(ev.startsAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} ·{' '}
                              {ev.serverName || ev.location}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs text-slate-400 shrink-0 tabular-nums">
                          {ev.rsvpUserIds.length} confirmado(s)
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* MESSAGES TAB */}
          {tab === 'messages' && (
            <div className="flex h-full min-h-0 overflow-hidden">
              <div
                className={`${
                  activeConversation ? 'hidden lg:flex' : 'flex'
                } w-full lg:w-80 shrink-0 flex-col border-r border-white/[0.07] bg-[#10141E]`}
              >
                <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3.5">
                  <h1 className="font-display text-lg font-bold text-white">Mensagens</h1>
                  <button
                    type="button"
                    onClick={() => setShowNewChat(true)}
                    title="Nova conversa ou grupo"
                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#181F2D] text-slate-200 hover:bg-white/[0.1]"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-2 space-y-1 pb-20 lg:pb-4">
                  {conversations.length === 0 ? (
                    <div className="p-6 text-center text-sm text-slate-400">
                      Nenhuma conversa direta ainda. Adicione amigos para conversar em privado.
                    </div>
                  ) : (
                    conversations.map((c) => {
                      const other = c.members.find((m) => m.id !== currentUser.id);
                      const label = c.isGroup ? c.name : other?.displayName || 'Conversa';
                      const active = activeConvId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setActiveConvId(c.id)}
                          className={`flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition ${
                            active ? 'bg-[#4F7DF3]/15' : 'hover:bg-white/[0.05]'
                          }`}
                        >
                          <Avatar
                            src={other?.avatarUrl}
                            name={label}
                            accentColor={other?.accentColor}
                            status={other?.online ? other.status : 'offline'}
                            showStatus={!c.isGroup}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-white">{label}</p>
                            <p className="truncate text-xs text-slate-400">
                              {c.lastMessage
                                ? c.lastMessage.content || `Anexo (${c.lastMessage.attachmentType})`
                                : 'Conversa iniciada'}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className={`${activeConversation ? 'flex' : 'hidden lg:flex'} min-w-0 flex-1 flex-col`}>
                {activeConversation ? (
                  <ChatPanel
                    currentUser={currentUser}
                    conversationId={activeConversation.id}
                    title={
                      activeConversation.isGroup
                        ? activeConversation.name
                        : activeConversation.members.find((m) => m.id !== currentUser.id)?.displayName || 'Conversa'
                    }
                    subtitle={
                      activeConversation.isGroup
                        ? `${activeConversation.members.length} participantes`
                        : 'Conversa privada · Criptografia em trânsito'
                    }
                    onBack={() => setActiveConvId(null)}
                    onStartCall={(mode) =>
                      void handleJoinCall(`dm:${activeConversation.id}`, 'Chamada privada', mode)
                    }
                    conversations={conversations}
                    incomingWsEvent={incomingWsEvent}
                    sendWs={sendWs}
                    onToast={showToast}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center p-8 text-center text-sm text-slate-400">
                    Selecione uma conversa ou inicie um chat privado na aba Amigos.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SERVERS TAB */}
          {tab === 'servers' && (
            <div className="h-full min-h-0">
              <ServersView
                currentUser={currentUser}
                servers={servers}
                discoverServers={discoverServers}
                activeCallRooms={activeCallRooms}
                conversations={conversations}
                incomingWsEvent={incomingWsEvent}
                sendWs={sendWs}
                onRefreshServers={refreshServers}
                onJoinCall={(key, title, mode) => void handleJoinCall(key, title, mode)}
                onToast={showToast}
                selectedServerId={selectedServerId}
                onSelectServer={setSelectedServerId}
              />
            </div>
          )}

          {/* CALLS TAB */}
          {tab === 'calls' && (
            <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 pb-24 lg:pb-10">
              <div>
                <h1 className="font-display text-2xl font-bold text-white">Chamadas e Tela</h1>
                <p className="mt-1 text-sm text-slate-400">
                  Entre em qualquer sala ou crie uma chamada sem limite de minutos entre Wi-Fi e dados móveis.
                </p>
              </div>

              <div className="rounded-3xl border border-white/[0.07] bg-[#121722] p-5 space-y-4">
                <h2 className="font-display text-base font-semibold text-white">Criar ou entrar em sala</h2>
                <input
                  value={customRoomTitle}
                  onChange={(e) => setCustomRoomTitle(e.target.value)}
                  placeholder="Nome da sala (ex: Jogatina Sexta, Reunião Projeto)"
                  className="h-12 w-full rounded-xl bg-[#181F2D] px-4 text-sm text-white placeholder-slate-500"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const title = customRoomTitle.trim() || 'Sala de Voz';
                      void handleJoinCall(`room:${title.toLowerCase().replace(/\s+/g, '-')}`, title, 'voice');
                    }}
                    className="h-12 rounded-xl bg-[#181F2D] hover:bg-white/[0.1] text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
                  >
                    <Phone className="h-4 w-4 text-emerald-400" />
                    <span>Voz</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const title = customRoomTitle.trim() || 'Chamada de Vídeo';
                      void handleJoinCall(`room:${title.toLowerCase().replace(/\s+/g, '-')}`, title, 'video');
                    }}
                    className="h-12 rounded-xl bg-[#4F7DF3] hover:bg-[#3f6de3] text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
                  >
                    <Video className="h-4 w-4" />
                    <span>Vídeo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const title = customRoomTitle.trim() || 'Compartilhar Tela';
                      void handleJoinCall(`room:${title.toLowerCase().replace(/\s+/g, '-')}`, title, 'screen');
                    }}
                    className="h-12 rounded-xl bg-[#181F2D] hover:bg-white/[0.1] text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
                  >
                    <MonitorUp className="h-4 w-4 text-[#7DA2FF]" />
                    <span>Transmitir tela</span>
                  </button>
                </div>
              </div>

              <section className="space-y-3">
                <h2 className="font-display text-base font-semibold text-white">
                  Salas ativas ({activeCallRooms.length})
                </h2>
                {activeCallRooms.length === 0 ? (
                  <p className="text-sm text-slate-500">Nenhuma chamada ativa no momento.</p>
                ) : (
                  <div className="space-y-2.5">
                    {activeCallRooms.map((room) => (
                      <div
                        key={room.roomKey}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#121722] p-4"
                      >
                        <div>
                          <p className="text-sm font-semibold text-white">{room.title}</p>
                          <p className="text-xs text-slate-400">
                            {room.participants.length} participante(s) · {room.mode}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleJoinCall(room.roomKey, room.title, room.mode)}
                          className="h-10 px-4 rounded-xl bg-emerald-500 text-xs font-semibold text-slate-950 whitespace-nowrap"
                        >
                          Entrar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-3">
                <h2 className="font-display text-base font-semibold text-white">Histórico recente</h2>
                {callHistory.length === 0 ? (
                  <p className="text-sm text-slate-500">Nenhuma chamada registrada ainda.</p>
                ) : (
                  <div className="divide-y divide-white/[0.06] rounded-3xl border border-white/[0.07] bg-[#121722]">
                    {callHistory.map((h) => (
                      <div key={h.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
                        <div>
                          <p className="text-sm font-medium text-white">{h.title}</p>
                          <p className="text-xs text-slate-400">
                            Iniciada por {h.startedByName} · {new Date(h.startedAt).toLocaleString('pt-BR')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleJoinCall(h.roomKey, h.title, h.mode)}
                          className="h-9 px-3 rounded-xl bg-[#181F2D] text-xs text-slate-200 hover:text-white whitespace-nowrap"
                        >
                          Reabrir
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* FRIENDS TAB */}
          {tab === 'friends' && (
            <FriendsView
              friendships={friendships}
              onRefresh={refreshFriends}
              onOpenDm={(uid) => void openDmWithUser(uid)}
              onCallUser={(user) =>
                void handleJoinCall(`dm-call-${[currentUser.id, user.id].sort().join('-')}`, `Chamada com ${user.displayName}`, 'video')
              }
              onToast={showToast}
            />
          )}

          {/* NOTIFICATIONS TAB */}
          {tab === 'notifications' && (
            <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6 pb-24 lg:pb-10">
              <div className="flex items-center justify-between gap-4">
                <h1 className="font-display text-2xl font-bold text-white">Notificações</h1>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void markAllRead()}
                    className="h-9 px-3 rounded-xl bg-[#181F2D] text-xs font-medium text-slate-200"
                  >
                    Marcar todas como lidas
                  </button>
                )}
              </div>
              {notifications.length === 0 ? (
                <div className="rounded-3xl border border-white/[0.07] bg-[#121722] p-10 text-center text-sm text-slate-400">
                  Você não tem notificações no momento.
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06] rounded-3xl border border-white/[0.07] bg-[#121722] overflow-hidden">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`px-4 py-4 ${n.isRead ? 'opacity-70' : 'bg-[#4F7DF3]/[0.05]'}`}
                    >
                      <p className="text-sm font-semibold text-white">{n.title}</p>
                      <p className="mt-0.5 text-xs text-slate-400">{n.body}</p>
                      <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                        {new Date(n.createdAt).toLocaleString('pt-BR')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PROFILE TAB */}
          {tab === 'profile' && (
            <ProfileView user={currentUser} onUpdated={setCurrentUser} onToast={showToast} />
          )}

          {/* SETTINGS TAB */}
          {tab === 'settings' && (
            <SettingsView
              settings={settings}
              onChange={updateSettings}
              turnConfigured={rtc.turnConfigured}
              livekitConfigured={rtc.livekitConfigured}
            />
          )}
        </div>

        {/* Mobile Thumb-Zone Bottom Navigation */}
        <nav className="grid lg:hidden grid-cols-5 h-16 shrink-0 items-center border-t border-white/[0.07] bg-[#0F131C]/95 pb-safe backdrop-blur-md">
          {mobileTabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center justify-center min-h-[44px] gap-0.5 text-[10px] font-medium transition ${
                  active ? 'text-[#4F7DF3]' : 'text-slate-400'
                }`}
              >
                <Icon className="h-[21px] w-[21px]" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </main>

      {/* Active WebRTC Call Overlay / Floating Bar */}
      {rtc.activeRoom && (
        <CallStage
          currentUser={currentUser}
          roomKey={rtc.activeRoom.roomKey}
          roomTitle={rtc.activeRoom.title}
          joinedAt={rtc.activeRoom.joinedAt}
          localStream={rtc.localStream}
          screenStream={rtc.screenStream}
          remotePeers={rtc.remotePeers}
          micOn={rtc.micOn}
          camOn={rtc.camOn}
          screenOn={rtc.screenOn}
          speaking={rtc.speaking}
          turnConfigured={rtc.turnConfigured}
          connectionState={rtc.connectionState}
          peerVolumes={rtc.peerVolumes}
          settings={settings}
          expanded={callExpanded}
          sendWs={sendWs}
          incomingWsEvent={incomingWsEvent}
          onToggleExpand={() => setCallExpanded((e) => !e)}
          onToggleMic={rtc.toggleMic}
          onToggleCam={() => void rtc.toggleCam()}
          onFlipCamera={() => void rtc.flipCamera()}
          onStartScreenShare={(res, fps) => void rtc.startScreenShare(res, fps)}
          onStopScreenShare={rtc.stopScreenShare}
          onSetPeerVolume={rtc.setPeerVolume}
          onLeave={rtc.leaveCall}
        />
      )}

      {/* New DM / Private Group Modal */}
      {showNewChat && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={closeNewChatModal}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-white/[0.08] bg-[#121722] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">
                {newChatIsGroup || newChatSelectedIds.length > 1
                  ? 'Novo grupo privado'
                  : 'Nova conversa'}
              </h2>
              <button
                type="button"
                onClick={closeNewChatModal}
                aria-label="Fechar"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-xl bg-[#181F2D] p-1">
              <button
                type="button"
                onClick={() => setNewChatIsGroup(false)}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold transition ${
                  !newChatIsGroup && newChatSelectedIds.length <= 1
                    ? 'bg-[#4F7DF3] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Direta
              </button>
              <button
                type="button"
                onClick={() => setNewChatIsGroup(true)}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold transition ${
                  newChatIsGroup || newChatSelectedIds.length > 1
                    ? 'bg-[#4F7DF3] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Grupo privado
              </button>
            </div>

            {(newChatIsGroup || newChatSelectedIds.length > 1) && (
              <input
                value={newChatName}
                onChange={(e) => setNewChatName(e.target.value)}
                placeholder="Nome do grupo (ex: Galera do Game)"
                className="h-11 w-full rounded-xl bg-[#181F2D] px-3.5 text-sm text-white placeholder-slate-500"
              />
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                value={newChatQuery}
                onChange={(e) => setNewChatQuery(e.target.value)}
                placeholder="Buscar por nome ou @usuário..."
                className="h-11 w-full rounded-xl bg-[#181F2D] pl-10 pr-3.5 text-sm text-white placeholder-slate-500"
              />
            </div>

            <div className="max-h-60 overflow-y-auto space-y-1 pr-1">
              {newChatLoading && (
                <p className="py-4 text-center text-xs text-slate-400">Buscando pessoas...</p>
              )}
              {!newChatLoading && candidateUsers.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-500">
                  {newChatQuery.trim()
                    ? 'Nenhum usuário encontrado.'
                    : 'Adicione amigos ou busque pelo @usuário acima.'}
                </p>
              )}
              {candidateUsers.map((u) => {
                const selected = newChatSelectedIds.includes(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => toggleNewChatUser(u.id)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                      selected ? 'bg-[#4F7DF3]/20' : 'hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar
                        src={u.avatarUrl}
                        name={u.displayName}
                        accentColor={u.accentColor}
                        status={u.online ? u.status : 'offline'}
                        showStatus
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">{u.displayName}</p>
                        <p className="truncate text-xs text-slate-400">@{u.username}</p>
                      </div>
                    </div>
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition ${
                        selected
                          ? 'border-[#4F7DF3] bg-[#4F7DF3] text-white'
                          : 'border-white/[0.15] text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={newChatSelectedIds.length === 0 || creatingChat}
              onClick={() => void handleCreateConversation()}
              className="h-11 w-full rounded-xl bg-[#4F7DF3] text-sm font-semibold text-white transition hover:bg-[#3f6de3] disabled:opacity-40"
            >
              {creatingChat
                ? 'Criando...'
                : newChatIsGroup || newChatSelectedIds.length > 1
                  ? `Criar grupo (${newChatSelectedIds.length})`
                  : 'Abrir conversa'}
            </button>
          </div>
        </div>
      )}

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] rounded-xl border border-white/[0.12] bg-[#181F2D]/95 px-4 py-2.5 text-xs font-medium text-white shadow-2xl backdrop-blur-md">
          {toast}
        </div>
      )}
    </div>
  );
}
