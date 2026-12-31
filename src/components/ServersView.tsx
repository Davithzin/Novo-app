import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Compass,
  Copy,
  Hash,
  Lock,
  Plus,
  Trash2,
  Users,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  ActiveCallRoom,
  NexusChannel,
  NexusConversation,
  NexusEvent,
  NexusServer,
  NexusServerMember,
  NexusUser,
} from '../types/nexus.ts';
import { Avatar } from './Avatar.tsx';
import { ChatPanel } from './ChatPanel.tsx';

interface DiscoverServer {
  id: number;
  name: string;
  description: string;
  bannerUrl: string;
  inviteCode: string;
  isPublic: boolean;
}

interface ServersViewProps {
  currentUser: NexusUser;
  servers: NexusServer[];
  discoverServers: DiscoverServer[];
  activeCallRooms: ActiveCallRoom[];
  conversations: NexusConversation[];
  incomingWsEvent: { seq: number; data: Record<string, unknown> } | null;
  sendWs: (payload: Record<string, unknown>) => void;
  onRefreshServers: () => Promise<void>;
  onJoinCall: (roomKey: string, title: string, mode: 'voice' | 'video' | 'screen') => void;
  onToast: (msg: string) => void;
  selectedServerId: number | null;
  onSelectServer: (id: number | null) => void;
}

export const ServersView: React.FC<ServersViewProps> = ({
  currentUser,
  servers,
  discoverServers,
  activeCallRooms,
  conversations,
  incomingWsEvent,
  sendWs,
  onRefreshServers,
  onJoinCall,
  onToast,
  selectedServerId,
  onSelectServer,
}) => {
  const [channels, setChannels] = useState<NexusChannel[]>([]);
  const [members, setMembers] = useState<NexusServerMember[]>([]);
  const [events, setEvents] = useState<NexusEvent[]>([]);
  const [myRole, setMyRole] = useState<string>('member');
  const [selectedChannel, setSelectedChannel] = useState<NexusChannel | null>(null);
  const [rightTab, setRightTab] = useState<'none' | 'members' | 'events'>('none');

  const [createServerOpen, setCreateServerOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const [createChannelOpen, setCreateChannelOpen] = useState(false);
  const [createEventOpen, setCreateEventOpen] = useState(false);

  const [srvName, setSrvName] = useState('');
  const [srvDesc, setSrvDesc] = useState('');
  const [srvPublic, setSrvPublic] = useState(true);
  const [inviteInput, setInviteInput] = useState('');

  const [chName, setChName] = useState('');
  const [chType, setChType] = useState<'text' | 'voice' | 'video'>('text');
  const [chCategory, setChCategory] = useState('');
  const [chPrivate, setChPrivate] = useState(false);
  const [chTemp, setChTemp] = useState(false);

  const [evTitle, setEvTitle] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evDate, setEvDate] = useState('');
  const [evLocation, setEvLocation] = useState('Sala Principal');

  const activeServer = useMemo(
    () => servers.find((s) => s.id === selectedServerId) || servers[0] || null,
    [servers, selectedServerId],
  );

  const loadServerDetails = async (srvId: number) => {
    try {
      const res = await authFetch(`/api/servers/${srvId}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        role: string;
        channels: NexusChannel[];
        members: NexusServerMember[];
        events: NexusEvent[];
      };
      setMyRole(data.role);
      setChannels(data.channels);
      setMembers(data.members);
      setEvents(data.events);
      const firstText = data.channels.find((c) => c.type === 'text') || null;
      setSelectedChannel((prev) =>
        prev && data.channels.some((c) => c.id === prev.id) ? prev : firstText,
      );
    } catch {
      onToast('Não foi possível carregar os canais.');
    }
  };

  useEffect(() => {
    if (activeServer) {
      void loadServerDetails(activeServer.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeServer?.id]);

  const groupedChannels = useMemo(() => {
    const map = new Map<string, NexusChannel[]>();
    for (const c of channels) {
      const list = map.get(c.category) || [];
      list.push(c);
      map.set(c.category, list);
    }
    return Array.from(map.entries());
  }, [channels]);

  const handleCreateServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (srvName.trim().length < 2) return;
    const res = await authFetch('/api/servers', {
      method: 'POST',
      body: JSON.stringify({ name: srvName, description: srvDesc, isPublic: srvPublic }),
    });
    if (!res.ok) {
      onToast('Erro ao criar servidor.');
      return;
    }
    const data = (await res.json()) as { server: NexusServer };
    await onRefreshServers();
    onSelectServer(data.server.id);
    setCreateServerOpen(false);
    setSrvName('');
    setSrvDesc('');
    onToast(`Servidor "${data.server.name}" criado.`);
  };

  const handleJoinByInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInput.trim()) return;
    const res = await authFetch('/api/servers/join', {
      method: 'POST',
      body: JSON.stringify({ inviteCode: inviteInput }),
    });
    const data = (await res.json()) as { server?: NexusServer; error?: string };
    if (!res.ok) {
      onToast(data.error || 'Código inválido.');
      return;
    }
    await onRefreshServers();
    if (data.server) onSelectServer(data.server.id);
    setJoinOpen(false);
    setInviteInput('');
    onToast(`Você entrou em ${data.server?.name || 'servidor'}.`);
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeServer || !chName.trim()) return;
    const res = await authFetch(`/api/servers/${activeServer.id}/channels`, {
      method: 'POST',
      body: JSON.stringify({
        name: chName,
        type: chType,
        category: chCategory || undefined,
        isPrivate: chPrivate,
        isTemporary: chTemp,
      }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      onToast(err.error || 'Erro ao criar canal.');
      return;
    }
    await loadServerDetails(activeServer.id);
    setCreateChannelOpen(false);
    setChName('');
    setChCategory('');
    setChPrivate(false);
    setChTemp(false);
    onToast('Canal criado.');
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeServer || !evTitle.trim()) return;
    const res = await authFetch(`/api/servers/${activeServer.id}/events`, {
      method: 'POST',
      body: JSON.stringify({
        title: evTitle,
        description: evDesc,
        startsAt: evDate ? new Date(evDate).toISOString() : new Date(Date.now() + 86400000).toISOString(),
        location: evLocation,
      }),
    });
    if (!res.ok) {
      onToast('Erro ao agendar evento.');
      return;
    }
    await loadServerDetails(activeServer.id);
    setCreateEventOpen(false);
    setEvTitle('');
    setEvDesc('');
    setEvDate('');
    onToast('Evento agendado!');
  };

  const handleRsvp = async (eventId: number) => {
    const res = await authFetch(`/api/events/${eventId}/rsvp`, { method: 'POST' });
    if (res.ok && activeServer) {
      await loadServerDetails(activeServer.id);
    }
  };

  const handleRoleChange = async (userId: number, role: string) => {
    if (!activeServer) return;
    const res = await authFetch(`/api/servers/${activeServer.id}/members/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    if (res.ok) {
      await loadServerDetails(activeServer.id);
      onToast('Cargo atualizado.');
    }
  };

  const copyInvite = () => {
    if (!activeServer) return;
    navigator.clipboard?.writeText(activeServer.inviteCode).catch(() => undefined);
    onToast(`Código ${activeServer.inviteCode} copiado!`);
  };

  const handleDeleteChannel = async (channelId: number, name: string) => {
    if (!activeServer) return;
    const res = await authFetch(`/api/servers/${activeServer.id}/channels/${channelId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await loadServerDetails(activeServer.id);
      onToast(`Canal "${name}" removido.`);
    } else {
      onToast('Não foi possível remover o canal.');
    }
  };

  const joinPublicServer = async (inviteCode: string) => {
    const res = await authFetch('/api/servers/join', {
      method: 'POST',
      body: JSON.stringify({ inviteCode }),
    });
    const data = (await res.json()) as { server?: NexusServer; error?: string };
    if (res.ok && data.server) {
      await onRefreshServers();
      onSelectServer(data.server.id);
      setDiscoverOpen(false);
      onToast(`Você entrou em ${data.server.name}.`);
    } else {
      onToast(data.error || 'Erro ao entrar.');
    }
  };

  const canManage = ['owner', 'admin', 'mod'].includes(myRole);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      {/* Server List + Channels */}
      <div
        className={`${
          mobileShowChat ? 'hidden lg:flex' : 'flex'
        } w-full lg:w-[310px] shrink-0 flex-col border-r border-white/[0.07] bg-[#10141E]`}
      >
        {/* Horizontal Server Selector */}
        <div className="flex items-center gap-2 overflow-x-auto border-b border-white/[0.07] px-3 py-3 shrink-0">
          {servers.map((srv) => {
            const active = activeServer?.id === srv.id;
            return (
              <button
                key={srv.id}
                type="button"
                onClick={() => {
                  onSelectServer(srv.id);
                  setMobileShowChat(false);
                }}
                title={srv.name}
                className={`h-11 px-3 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#4F7DF3] text-white'
                    : 'bg-[#181F2D] text-slate-300 hover:bg-white/[0.08]'
                }`}
              >
                {srv.name}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setCreateServerOpen(true)}
            title="Criar servidor"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#181F2D] text-slate-300 hover:bg-white/[0.1]"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* Active Server Banner */}
        {activeServer ? (
          <>
            <div className="relative h-28 shrink-0 overflow-hidden bg-[#181F2D]">
              {activeServer.bannerUrl && (
                <img
                  src={activeServer.bannerUrl}
                  alt={activeServer.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#10141E] via-[#10141E]/45 to-transparent" />
              <div className="absolute bottom-2.5 left-4 right-4 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="truncate font-display text-base font-bold text-white">{activeServer.name}</h2>
                  <p className="text-[11px] text-slate-300">
                    {activeServer.memberCount} membro(s) · {activeServer.isPublic ? 'Público' : 'Privado'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={copyInvite}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-black/60 px-2.5 text-[11px] font-mono text-slate-200 hover:bg-black/80"
                  title="Copiar código de convite"
                >
                  <Copy className="h-3 w-3" />
                  <span>{activeServer.inviteCode}</span>
                </button>
              </div>
            </div>

            {/* Quick actions row */}
            <div className="flex items-center gap-1.5 border-b border-white/[0.06] px-3 py-2 shrink-0">
              <button
                type="button"
                onClick={() => setJoinOpen(true)}
                className="h-8 flex-1 rounded-lg bg-[#181F2D] text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap"
              >
                Convite
              </button>
              <button
                type="button"
                onClick={() => setDiscoverOpen(true)}
                title="Descobrir servidores públicos"
                className="h-8 px-2.5 rounded-lg bg-[#181F2D] text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1"
              >
                <Compass className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRightTab(rightTab === 'members' ? 'none' : 'members')}
                className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 ${
                  rightTab === 'members' ? 'bg-[#4F7DF3] text-white' : 'bg-[#181F2D] text-slate-300'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>{members.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setRightTab(rightTab === 'events' ? 'none' : 'events')}
                className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 ${
                  rightTab === 'events' ? 'bg-[#4F7DF3] text-white' : 'bg-[#181F2D] text-slate-300'
                }`}
              >
                <Calendar className="h-3.5 w-3.5" />
                <span>{events.length}</span>
              </button>
            </div>

            {/* Channels list */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5 pb-20 lg:pb-6">
              {groupedChannels.map(([category, items]) => (
                <div key={category}>
                  <div className="mb-1.5 flex items-center justify-between px-2">
                    <span className="text-[11px] font-semibold text-slate-400">{category}</span>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => {
                          setChCategory(category);
                          setCreateChannelOpen(true);
                        }}
                        className="text-slate-500 hover:text-white"
                        title="Adicionar canal"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="space-y-0.5">
                    {items.map((ch) => {
                      const roomKey = `srv:${activeServer.id}:ch:${ch.id}`;
                      const liveRoom = activeCallRooms.find((r) => r.roomKey === roomKey);
                      const active = selectedChannel?.id === ch.id && ch.type === 'text';

                      return (
                        <div key={ch.id} className="group">
                          <button
                            type="button"
                            onClick={() => {
                              if (ch.type === 'text') {
                                setSelectedChannel(ch);
                                setMobileShowChat(true);
                              } else {
                                onJoinCall(roomKey, `${activeServer.name} · ${ch.name}`, ch.type);
                              }
                            }}
                            className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl px-2.5 text-left text-sm transition ${
                              active
                                ? 'bg-[#4F7DF3]/15 text-white font-medium'
                                : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {ch.type === 'text' ? (
                                <Hash className="h-4 w-4 shrink-0 text-slate-400" />
                              ) : ch.type === 'voice' ? (
                                <Volume2 className="h-4 w-4 shrink-0 text-emerald-400" />
                              ) : (
                                <Video className="h-4 w-4 shrink-0 text-[#4F7DF3]" />
                              )}
                              <span className="truncate">{ch.name}</span>
                              {ch.isPrivate && <Lock className="h-3 w-3 shrink-0 text-slate-500" />}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {liveRoom && (
                                <span className="font-mono text-[11px] tabular-nums text-emerald-400">
                                  {liveRoom.participants.length}
                                </span>
                              )}
                              {canManage && items.length > 1 && (
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleDeleteChannel(ch.id, ch.name);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.stopPropagation();
                                      void handleDeleteChannel(ch.id, ch.name);
                                    }
                                  }}
                                  className="opacity-0 group-hover:opacity-100 rounded p-1 text-slate-500 hover:text-rose-400"
                                  title="Remover canal"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </span>
                              )}
                            </div>
                          </button>
                          {liveRoom && liveRoom.participants.length > 0 && (
                            <div className="ml-8 mb-1.5 space-y-1">
                              {liveRoom.participants.map((p) => (
                                <div key={p.userId} className="flex items-center gap-2 text-xs text-slate-400">
                                  <Avatar src={p.avatarUrl} name={p.displayName} size="xs" speaking={p.speaking} />
                                  <span className="truncate">{p.displayName}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="p-6 text-center text-sm text-slate-400">
            Crie ou entre em um servidor para começar.
          </div>
        )}
      </div>

      {/* Main chat / details area */}
      <div className={`${mobileShowChat ? 'flex' : 'hidden lg:flex'} min-w-0 flex-1 flex-col bg-[#0B0E14]`}>
        {selectedChannel && activeServer ? (
          <ChatPanel
            currentUser={currentUser}
            channelId={selectedChannel.id}
            title={`#${selectedChannel.name}`}
            subtitle={`${activeServer.name} · ${selectedChannel.description || 'Canal de texto'}`}
            onBack={() => setMobileShowChat(false)}
            onStartCall={(mode) =>
              onJoinCall(`srv:${activeServer.id}:ch:${selectedChannel.id}`, `${activeServer.name} · ${selectedChannel.name}`, mode)
            }
            conversations={conversations}
            incomingWsEvent={incomingWsEvent}
            sendWs={sendWs}
            onToast={onToast}
          />
        ) : (
          <div className="flex h-full items-center justify-center p-8 text-center text-sm text-slate-400">
            Selecione um canal de texto para conversar ou toque em uma sala de voz/vídeo.
          </div>
        )}
      </div>

      {/* Right drawer / mobile slide-over (Members / Events) */}
      {rightTab !== 'none' && activeServer && (
        <div className="fixed inset-0 z-40 xl:static xl:inset-auto flex justify-end bg-black/60 xl:bg-transparent backdrop-blur-sm xl:backdrop-blur-none">
          <div className="flex h-full w-80 max-w-[90vw] xl:w-72 shrink-0 flex-col border-l border-white/[0.07] bg-[#10141E] p-4 overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-sm font-semibold text-white">
                {rightTab === 'members' ? `Membros (${members.length})` : 'Eventos agendados'}
              </h3>
              <button type="button" onClick={() => setRightTab('none')} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

          {rightTab === 'members' ? (
            <div className="space-y-3">
              {members.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar
                      src={m.user.avatarUrl}
                      name={m.user.displayName}
                      accentColor={m.user.accentColor}
                      size="sm"
                      status={m.user.online ? m.user.status : 'offline'}
                      showStatus
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">{m.user.displayName}</p>
                      <p className="text-[11px] text-slate-400">{m.role}</p>
                    </div>
                  </div>
                  {['owner', 'admin'].includes(myRole) && m.role !== 'owner' && m.user.id !== currentUser.id && (
                    <select
                      value={m.role}
                      onChange={(e) => handleRoleChange(m.user.id, e.target.value)}
                      className="rounded-lg bg-[#181F2D] px-2 py-1 text-[11px] text-slate-200"
                    >
                      <option value="member">member</option>
                      <option value="mod">mod</option>
                      <option value="admin">admin</option>
                    </select>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setCreateEventOpen(true)}
                className="w-full h-9 rounded-xl bg-[#4F7DF3] text-xs font-semibold text-white"
              >
                + Agendar evento
              </button>
              {events.length === 0 ? (
                <p className="text-xs text-slate-500">Nenhum evento agendado.</p>
              ) : (
                events.map((ev) => {
                  const going = ev.rsvpUserIds.includes(currentUser.id);
                  return (
                    <div key={ev.id} className="rounded-2xl bg-[#181F2D] p-3.5 space-y-1.5">
                      <p className="text-sm font-semibold text-white">{ev.title}</p>
                      <p className="text-[11px] text-slate-400">
                        {new Date(ev.startsAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · {ev.location}
                      </p>
                      {ev.description && <p className="text-xs text-slate-300">{ev.description}</p>}
                      <button
                        type="button"
                        onClick={() => handleRsvp(ev.id)}
                        className={`mt-1 h-8 w-full rounded-lg text-xs font-medium ${
                          going ? 'bg-emerald-500/20 text-emerald-300' : 'bg-[#4F7DF3]/20 text-[#86AAFF]'
                        }`}
                      >
                        {going ? `Confirmado (${ev.rsvpUserIds.length})` : `Confirmar presença (${ev.rsvpUserIds.length})`}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}
          </div>
        </div>
      )}

      {/* Discover Public Servers Modal */}
      {discoverOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#121722] border border-white/[0.08] p-5 space-y-4 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">Descobrir comunidades</h3>
              <button type="button" onClick={() => setDiscoverOpen(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            {discoverServers.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">Nenhum servidor público disponível.</p>
            ) : (
              <div className="space-y-3">
                {discoverServers.map((d) => {
                  const alreadyIn = servers.some((s) => s.id === d.id);
                  return (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-3 rounded-2xl bg-[#181F2D] p-3.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{d.name}</p>
                        <p className="mt-0.5 text-xs text-slate-400 line-clamp-2">{d.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          alreadyIn
                            ? (onSelectServer(d.id), setDiscoverOpen(false))
                            : void joinPublicServer(d.inviteCode)
                        }
                        className="h-9 px-4 rounded-xl bg-[#4F7DF3] text-xs font-semibold text-white whitespace-nowrap shrink-0"
                      >
                        {alreadyIn ? 'Abrir' : 'Entrar'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Server Modal */}
      {createServerOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateServer}
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#121722] border border-white/[0.08] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">Criar servidor</h3>
              <button type="button" onClick={() => setCreateServerOpen(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              value={srvName}
              onChange={(e) => setSrvName(e.target.value)}
              placeholder="Nome da comunidade"
              required
              className="h-11 w-full rounded-xl bg-[#181F2D] px-3.5 text-sm text-white placeholder-slate-500"
            />
            <textarea
              value={srvDesc}
              onChange={(e) => setSrvDesc(e.target.value)}
              placeholder="Descrição (opcional)"
              rows={2}
              className="w-full rounded-xl bg-[#181F2D] p-3 text-sm text-white placeholder-slate-500"
            />
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={srvPublic}
                onChange={(e) => setSrvPublic(e.target.checked)}
                className="h-4 w-4 accent-[#4F7DF3]"
              />
              Servidor público (visível para descoberta)
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setCreateServerOpen(false)} className="h-11 flex-1 rounded-xl bg-[#181F2D] text-sm text-slate-300">
                Cancelar
              </button>
              <button type="submit" className="h-11 flex-1 rounded-xl bg-[#4F7DF3] text-sm font-semibold text-white">
                Criar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Join Server Modal */}
      {joinOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm">
          <form
            onSubmit={handleJoinByInvite}
            className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#121722] border border-white/[0.08] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">Entrar por convite</h3>
              <button type="button" onClick={() => setJoinOpen(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value)}
              placeholder="Ex: NEXUSBR ou ESTUDIO"
              className="h-11 w-full rounded-xl bg-[#181F2D] px-3.5 text-sm font-mono uppercase text-white placeholder-slate-500"
            />
            <button type="submit" className="h-11 w-full rounded-xl bg-[#4F7DF3] text-sm font-semibold text-white">
              Entrar no servidor
            </button>
          </form>
        </div>
      )}

      {/* Create Channel Modal */}
      {createChannelOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateChannel}
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#121722] border border-white/[0.08] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">Novo canal</h3>
              <button type="button" onClick={() => setCreateChannelOpen(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['text', 'voice', 'video'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setChType(t)}
                  className={`h-10 rounded-xl text-xs font-semibold ${
                    chType === t ? 'bg-[#4F7DF3] text-white' : 'bg-[#181F2D] text-slate-300'
                  }`}
                >
                  {t === 'text' ? 'Texto' : t === 'voice' ? 'Voz' : 'Vídeo'}
                </button>
              ))}
            </div>
            <input
              value={chName}
              onChange={(e) => setChName(e.target.value)}
              placeholder="Nome do canal"
              required
              className="h-11 w-full rounded-xl bg-[#181F2D] px-3.5 text-sm text-white placeholder-slate-500"
            />
            <input
              value={chCategory}
              onChange={(e) => setChCategory(e.target.value)}
              placeholder="Categoria (ex: Salas de Voz)"
              className="h-11 w-full rounded-xl bg-[#181F2D] px-3.5 text-sm text-white placeholder-slate-500"
            />
            <div className="flex gap-4 text-xs text-slate-300">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={chPrivate} onChange={(e) => setChPrivate(e.target.checked)} className="accent-[#4F7DF3]" />
                Privado
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={chTemp} onChange={(e) => setChTemp(e.target.checked)} className="accent-[#4F7DF3]" />
                Sala temporária
              </label>
            </div>
            <button type="submit" className="h-11 w-full rounded-xl bg-[#4F7DF3] text-sm font-semibold text-white">
              Criar canal
            </button>
          </form>
        </div>
      )}

      {/* Create Event Modal */}
      {createEventOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateEvent}
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#121722] border border-white/[0.08] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">Agendar evento</h3>
              <button type="button" onClick={() => setCreateEventOpen(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              placeholder="Título do evento"
              required
              className="h-11 w-full rounded-xl bg-[#181F2D] px-3.5 text-sm text-white"
            />
            <input
              type="datetime-local"
              value={evDate}
              onChange={(e) => setEvDate(e.target.value)}
              className="h-11 w-full rounded-xl bg-[#181F2D] px-3.5 text-sm text-white"
            />
            <input
              value={evLocation}
              onChange={(e) => setEvLocation(e.target.value)}
              placeholder="Canal ou sala"
              className="h-11 w-full rounded-xl bg-[#181F2D] px-3.5 text-sm text-white"
            />
            <textarea
              value={evDesc}
              onChange={(e) => setEvDesc(e.target.value)}
              placeholder="Detalhes do evento"
              rows={2}
              className="w-full rounded-xl bg-[#181F2D] p-3 text-sm text-white"
            />
            <button type="submit" className="h-11 w-full rounded-xl bg-[#4F7DF3] text-sm font-semibold text-white">
              Publicar evento
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
