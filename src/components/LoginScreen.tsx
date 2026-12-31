import React, { useState } from 'react';
import { Shield, MonitorUp, Radio, Globe, ArrowRight } from 'lucide-react';
import { enterNexus } from '../lib/firebase.ts';

const HERO_IMG = '/src/assets/images/nexus_auth_hero_1798745608361.jpg';

export const LoginScreen: React.FC = () => {
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleEnter = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      setError('Digite seu nome ou apelido (mínimo 2 letras).');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await enterNexus(trimmed);
    } catch (err) {
      console.error('Enter NEXUS error:', err);
      setError(err instanceof Error ? err.message : 'Não foi possível entrar. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 grid lg:grid-cols-2">
      <div className="flex flex-col justify-between px-6 py-10 sm:px-12 lg:px-16">
        <div className="flex items-center gap-3">
          <img src="/icon.svg" alt="NEXUS" className="h-9 w-9 rounded-xl" />
          <span className="font-display text-xl font-bold tracking-tight text-white">NEXUS</span>
        </div>

        <div className="my-12 max-w-lg">
          <h1
            className="font-display text-4xl sm:text-5xl font-bold leading-[1.08] tracking-tight text-white"
            style={{ textWrap: 'balance' }}
          >
            Conversa livre, chamadas sem limite e tela compartilhada em qualquer rede.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-slate-400">
            Reúna amigos, servidores e comunidades em um aplicativo feito para celular e desktop. Sem login de
            terceiros, sem limite de minutos e sem travas de qualidade.
          </p>

          <div className="mt-8 space-y-3 text-sm text-slate-300">
            <div className="flex items-center gap-3">
              <Radio className="h-4 w-4 text-[#4F7DF3] shrink-0" />
              <span>Voz e vídeo em tempo real via WebRTC sem limite de duração</span>
            </div>
            <div className="flex items-center gap-3">
              <MonitorUp className="h-4 w-4 text-[#4F7DF3] shrink-0" />
              <span>Compartilhamento de tela em 720p, 1080p ou 1440p até 60 FPS</span>
            </div>
            <div className="flex items-center gap-3">
              <Globe className="h-4 w-4 text-[#4F7DF3] shrink-0" />
              <span>Conexão entre redes diferentes com STUN/TURN, LiveKit e reconexão automática</span>
            </div>
            <div className="flex items-center gap-3">
              <Shield className="h-4 w-4 text-[#4F7DF3] shrink-0" />
              <span>Entrada instantânea — escolha seu nome e comece a conversar agora</span>
            </div>
          </div>

          <form onSubmit={handleEnter} className="mt-10 flex flex-col gap-3 max-w-sm">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-400">
                Seu nome ou apelido
              </span>
              <input
                type="text"
                autoFocus
                maxLength={50}
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Ex: Marcos, Ana, Player01"
                className="h-12 w-full rounded-xl border border-white/[0.08] bg-[#121722] px-4 text-sm text-white placeholder-slate-500 transition focus:border-[#4F7DF3] focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="h-12 px-5 rounded-xl bg-[#4F7DF3] hover:bg-[#3f6de3] active:scale-[0.99] transition text-white font-semibold text-sm flex items-center justify-center gap-2.5 disabled:opacity-60 whitespace-nowrap"
            >
              {loading ? (
                <span>Entrando...</span>
              ) : (
                <>
                  <span>Entrar no NEXUS</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
            {error && <p className="text-xs leading-relaxed text-rose-400">{error}</p>}
            <p className="text-xs text-slate-500">
              Não precisa de conta Google, e-mail ou senha. Seu perfil é criado na hora e você já pode entrar nos servidores e chamadas.
            </p>
          </form>
        </div>

        <div className="text-xs text-slate-500">
          NEXUS · Entrada direta · Sem assinaturas para chamadas ou tela
        </div>
      </div>

      <div className="relative hidden lg:block bg-[#121722] overflow-hidden">
        <img
          src={HERO_IMG}
          alt="Estúdio de áudio e smartphone moderno"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/35 to-transparent" />
        <div className="absolute bottom-12 left-12 right-12 max-w-md">
          <p className="text-xs font-medium text-slate-300">Arquitetura em tempo real</p>
          <p className="mt-2 font-display text-2xl font-semibold text-white leading-snug">
            Mensagens persistentes em PostgreSQL, salas em WebSocket e mídia WebRTC.
          </p>
        </div>
      </div>
    </div>
  );
};
