import React, { useState } from 'react';
import { Ban, Check, Flag, MessageSquare, Phone, UserPlus, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { NexusFriendship, NexusUser } from '../types/nexus.ts';
import { Avatar } from './Avatar.tsx';

interface FriendsViewProps {
  friendships: NexusFriendship[];
  onRefresh: () => Promise<void>;
  onOpenDm: (userId: number) => void;
  onCallUser: (user: NexusUser) => void;
  onToast: (msg: string) => void;
}

export const FriendsView: React.FC<FriendsViewProps> = ({
  friendships,
  onRefresh,
  onOpenDm,
  onCallUser,
  onToast,
}) => {
  const [tab, setTab] = useState<'all' | 'online' | 'pending' | 'blocked'>('all');
  const [identifier, setIdentifier] = useState('');
  const [sending, setSending] = useState(false);

  const accepted = friendships.filter((f) => f.status === 'accepted');
  const online = accepted.filter((f) => f.friend.online);
  const pending = friendships.filter((f) => f.status === 'pending');
  const blocked = friendships.filter((f) => f.status === 'blocked');

  const currentList =
    tab === 'all' ? accepted : tab === 'online' ? online : tab === 'pending' ? pending : blocked;

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) return;
    setSending(true);
    try {
      const res = await authFetch('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim() }),
      });
      const data = (await res.json()) as { error?: string; autoAccepted?: boolean };
      if (!res.ok) {
        onToast(data.error || 'Erro ao adicionar amigo.');
      } else {
        setIdentifier('');
        onToast(data.autoAccepted ? 'Agora vocês são amigos!' : 'Solicitação enviada.');
        await onRefresh();
      }
    } finally {
      setSending(false);
    }
  };

  const handleRespond = async (id: number, action: 'accept' | 'reject' | 'block') => {
    const res = await authFetch(`/api/friends/${id}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      await onRefresh();
      onToast(
        action === 'accept'
          ? 'Solicitação aceita.'
          : action === 'block'
            ? 'Usuário bloqueado.'
            : 'Removido.',
      );
    }
  };

  const handleReport = async (targetUserId: number, name: string) => {
    const res = await authFetch('/api/reports', {
      method: 'POST',
      body: JSON.stringify({ targetUserId, reason: `Denúncia enviada sobre ${name}` }),
    });
    if (res.ok) onToast('Denúncia registrada para moderação.');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6 pb-24 lg:pb-10">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Amigos</h1>
        <p className="mt-1 text-sm text-slate-400">
          Adicione pessoas pelo @username exclusivo ou e-mail e inicie conversas ou chamadas.
        </p>
      </div>

      <form onSubmit={handleAddFriend} className="flex gap-2">
        <input
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder="Ex: @joao_1234 ou email@dominio.com"
          className="h-12 min-w-0 flex-1 rounded-xl bg-[#121722] border border-white/[0.08] px-4 text-sm text-white placeholder-slate-500"
        />
        <button
          type="submit"
          disabled={sending || !identifier.trim()}
          className="h-12 px-5 rounded-xl bg-[#4F7DF3] text-sm font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-50"
        >
          <UserPlus className="h-4 w-4" />
          <span className="hidden sm:inline">Adicionar</span>
        </button>
      </form>

      <div className="flex gap-1 rounded-xl bg-[#121722] p-1 border border-white/[0.06] overflow-x-auto">
        {[
          { key: 'all' as const, label: `Todos (${accepted.length})` },
          { key: 'online' as const, label: `Online (${online.length})` },
          { key: 'pending' as const, label: `Pendentes (${pending.length})` },
          { key: 'blocked' as const, label: `Bloqueados (${blocked.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`h-9 flex-1 rounded-lg px-3 text-xs font-medium whitespace-nowrap transition ${
              tab === t.key ? 'bg-[#1E2738] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="divide-y divide-white/[0.06] rounded-3xl bg-[#121722] border border-white/[0.07] overflow-hidden">
        {currentList.length === 0 ? (
          <div className="py-14 px-6 text-center text-sm text-slate-400">
            Nenhum usuário nesta lista no momento.
          </div>
        ) : (
          currentList.map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar
                  src={f.friend.avatarUrl}
                  name={f.friend.displayName}
                  accentColor={f.friend.accentColor}
                  status={f.friend.online ? f.friend.status : 'offline'}
                  showStatus
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{f.friend.displayName}</p>
                  <p className="truncate text-xs text-slate-400">
                    @{f.friend.username} · {f.friend.online ? 'Online' : 'Offline'}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {tab === 'pending' && f.direction === 'incoming' && (
                  <button
                    type="button"
                    onClick={() => handleRespond(f.id, 'accept')}
                    title="Aceitar"
                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                )}
                {tab === 'pending' && (
                  <button
                    type="button"
                    onClick={() => handleRespond(f.id, 'reject')}
                    title="Recusar / Cancelar"
                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#181F2D] text-slate-300"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
                {(tab === 'all' || tab === 'online') && (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenDm(f.friend.id)}
                      title="Mensagem direta"
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#181F2D] text-slate-200 hover:bg-white/[0.1]"
                    >
                      <MessageSquare className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onCallUser(f.friend)}
                      title="Ligar"
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#181F2D] text-slate-200 hover:bg-white/[0.1]"
                    >
                      <Phone className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRespond(f.id, 'block')}
                      title="Bloquear"
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#181F2D] text-slate-400 hover:text-rose-400"
                    >
                      <Ban className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReport(f.friend.id, f.friend.displayName)}
                      title="Denunciar"
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#181F2D] text-slate-400 hover:text-amber-400"
                    >
                      <Flag className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRespond(f.id, 'reject')}
                      title="Remover amigo"
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#181F2D] text-slate-400 hover:text-rose-400"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </>
                )}
                {tab === 'blocked' && (
                  <button
                    type="button"
                    onClick={() => handleRespond(f.id, 'reject')}
                    className="h-9 px-3 rounded-xl bg-[#181F2D] text-xs text-slate-200"
                  >
                    Desbloquear
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
