import React, { useState } from 'react';
import { LogOut, Save } from 'lucide-react';
import { authFetch, logOut } from '../lib/firebase.ts';
import type { NexusUser, UserStatus } from '../types/nexus.ts';
import { Avatar } from './Avatar.tsx';

interface ProfileViewProps {
  user: NexusUser;
  onUpdated: (u: NexusUser) => void;
  onToast: (msg: string) => void;
}

const AVATAR_PRESETS = [
  '/src/assets/images/avatar_user_one_1798745608991.jpg',
  '/src/assets/images/avatar_user_two_1798745608865.jpg',
  '/src/assets/images/avatar_user_three_1798745609138.jpg',
];

const BANNER_PRESETS = [
  '/src/assets/images/server_banner_gaming_1798745608991.jpg',
  '/src/assets/images/server_banner_studio_1798745612052.jpg',
  '/src/assets/images/nexus_auth_hero_1798745608361.jpg',
];

const ACCENTS = ['#4F7DF3', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#06B6D4'];

const STATUS_OPTIONS: Array<{ value: UserStatus; label: string; color: string }> = [
  { value: 'online', label: 'Online', color: 'bg-emerald-500' },
  { value: 'idle', label: 'Ausente', color: 'bg-amber-400' },
  { value: 'dnd', label: 'Ocupado', color: 'bg-rose-500' },
  { value: 'invisible', label: 'Invisível', color: 'bg-slate-500' },
];

export const ProfileView: React.FC<ProfileViewProps> = ({ user, onUpdated, onToast }) => {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [username, setUsername] = useState(user.username);
  const [bio, setBio] = useState(user.bio);
  const [phone, setPhone] = useState(user.phone || '');
  const [status, setStatus] = useState<UserStatus>(user.status);
  const [isPublic, setIsPublic] = useState(user.isPublic);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const [bannerUrl, setBannerUrl] = useState(user.bannerUrl);
  const [accentColor, setAccentColor] = useState(user.accentColor || '#4F7DF3');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName,
          username,
          bio,
          phone,
          status,
          isPublic,
          avatarUrl,
          bannerUrl,
          accentColor,
        }),
      });
      const data = (await res.json()) as { user?: NexusUser; error?: string };
      if (!res.ok || !data.user) {
        onToast(data.error || 'Erro ao salvar perfil.');
      } else {
        onUpdated(data.user);
        onToast('Perfil atualizado!');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6 pb-24 lg:pb-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-bold text-white">Perfil</h1>
        <button
          type="button"
          onClick={() => void logOut()}
          className="h-10 px-4 rounded-xl bg-[#181F2D] text-xs font-semibold text-rose-400 inline-flex items-center gap-2 hover:bg-rose-500/15"
        >
          <LogOut className="h-4 w-4" />
          <span>Sair da conta</span>
        </button>
      </div>

      {/* Live Preview Card */}
      <div className="overflow-hidden rounded-3xl border border-white/[0.08] bg-[#121722]">
        <div className="relative h-36 bg-[#181F2D]">
          {bannerUrl && (
            <img
              src={bannerUrl}
              alt="Banner do perfil"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#121722] via-transparent to-transparent" />
        </div>
        <div className="px-5 pb-5 -mt-10 relative flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-end gap-4">
            <Avatar
              src={avatarUrl}
              name={displayName}
              accentColor={accentColor}
              status={status}
              showStatus
              size="xl"
              className="ring-4 ring-[#121722] rounded-full"
            />
            <div className="pb-1">
              <h2 className="font-display text-xl font-bold text-white">{displayName || 'Usuário'}</h2>
              <p className="text-xs text-slate-400">
                @{username} · {isPublic ? 'Perfil público' : 'Perfil privado'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Form */}
      <form onSubmit={handleSave} className="rounded-3xl border border-white/[0.07] bg-[#121722] p-5 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-medium text-slate-400">Nome de exibição</span>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl bg-[#181F2D] px-3.5 text-sm text-white"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-400">Nome de usuário exclusivo</span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl bg-[#181F2D] px-3.5 text-sm font-mono text-white"
            />
          </label>
        </div>

        <label className="block">
          <span className="text-xs font-medium text-slate-400">Biografia</span>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            rows={2}
            className="mt-1.5 w-full rounded-xl bg-[#181F2D] p-3 text-sm text-white"
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-medium text-slate-400">Telefone (opcional)</span>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+55 11 99999-9999"
              className="mt-1.5 h-11 w-full rounded-xl bg-[#181F2D] px-3.5 text-sm text-white"
            />
          </label>
          <div>
            <span className="text-xs font-medium text-slate-400">Status</span>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatus(opt.value)}
                  className={`flex h-9 items-center gap-2 rounded-xl px-2.5 text-xs font-medium border ${
                    status === opt.value
                      ? 'border-[#4F7DF3] bg-[#4F7DF3]/15 text-white'
                      : 'border-transparent bg-[#181F2D] text-slate-300'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${opt.color}`} />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Avatar presets */}
        <div>
          <span className="text-xs font-medium text-slate-400">Foto de perfil</span>
          <div className="mt-2 flex items-center gap-3">
            {AVATAR_PRESETS.map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setAvatarUrl(src)}
                className={`rounded-full p-0.5 transition ${
                  avatarUrl === src ? 'ring-2 ring-[#4F7DF3]' : 'opacity-70 hover:opacity-100'
                }`}
              >
                <img src={src} alt="Avatar" referrerPolicy="no-referrer" className="h-12 w-12 rounded-full object-cover" />
              </button>
            ))}
          </div>
        </div>

        {/* Banner presets */}
        <div>
          <span className="text-xs font-medium text-slate-400">Banner</span>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {BANNER_PRESETS.map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setBannerUrl(src)}
                className={`overflow-hidden rounded-xl border transition ${
                  bannerUrl === src ? 'border-[#4F7DF3]' : 'border-white/[0.07] opacity-70 hover:opacity-100'
                }`}
              >
                <img src={src} alt="Banner" referrerPolicy="no-referrer" className="h-16 w-full object-cover" />
              </button>
            ))}
          </div>
        </div>

        {/* Accent & Visibility */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/[0.06]">
          <div className="flex items-center gap-2">
            {ACCENTS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setAccentColor(hex)}
                aria-label={`Cor ${hex}`}
                className={`h-7 w-7 rounded-full transition ${
                  accentColor === hex ? 'ring-2 ring-white ring-offset-2 ring-offset-[#121722]' : ''
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="h-4 w-4 accent-[#4F7DF3]"
            />
            Perfil público
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="h-12 w-full rounded-xl bg-[#4F7DF3] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 hover:bg-[#3f6de3] disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          <span>{saving ? 'Salvando...' : 'Salvar alterações'}</span>
        </button>
      </form>
    </div>
  );
};
