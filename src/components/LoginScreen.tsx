import React, { useEffect, useState } from 'react';
import { Shield, MonitorUp, Radio, Globe, ArrowRight, ExternalLink } from 'lucide-react';
import {
  formatFirebaseAuthError,
  handleGoogleRedirectResult,
  signInWithGoogle,
} from '../lib/firebase.ts';

const HERO_IMG = '/src/assets/images/nexus_auth_hero_1798745608361.jpg';

export const LoginScreen: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showOpenTab, setShowOpenTab] = useState(false);

  useEffect(() => {
    void handleGoogleRedirectResult().catch((err) => {
      console.error('Google redirect sign-in error:', err);
      setError(formatFirebaseAuthError(err));
      setShowOpenTab(true);
    });
  }, []);

  const handleGoogleSignIn = async () => {
    setError('');
    setShowOpenTab(false);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Google sign-in error:', err);
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
      setError(formatFirebaseAuthError(err));
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/unauthorized-domain' ||
        (typeof window !== 'undefined' && window.self !== window.top)
      ) {
        setShowOpenTab(true);
      }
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
            Reúna amigos, servidores e comunidades em um aplicativo feito para celular e desktop. Sem limite de
            minutos, sem travas de qualidade e pronto para conectar pessoas em Wi-Fi ou dados móveis.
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
              <span>Conexão entre redes diferentes com STUN/TURN e reconexão automática</span>
            </div>
            <div className="flex items-center gap-3">
              <Shield className="h-4 w-4 text-[#4F7DF3] shrink-0" />
              <span>Conta protegida, perfis públicos ou privados e controle de bloqueio</span>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-3 max-w-sm">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="h-12 px-5 rounded-xl bg-[#4F7DF3] hover:bg-[#3f6de3] active:scale-[0.99] transition text-white font-semibold text-sm flex items-center justify-center gap-2.5 disabled:opacity-60 whitespace-nowrap"
            >
              {loading ? (
                <span>Conectando...</span>
              ) : (
                <>
                  <span>Entrar com Google</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
            {error && <p className="text-xs leading-relaxed text-rose-400">{error}</p>}
            {showOpenTab && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 px-4 rounded-xl bg-[#181F2D] hover:bg-white/[0.1] transition text-slate-200 font-medium text-xs inline-flex items-center justify-center gap-2 w-fit"
              >
                <span>Abrir em nova guia para entrar</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <p className="text-xs text-slate-500">
              Ao entrar, sua conta exclusiva é criada automaticamente com perfil personalizável, @username e acesso aos servidores abertos.
            </p>
          </div>
        </div>

        <div className="text-xs text-slate-500">
          NEXUS · Comunicação direta · Sem assinaturas para chamadas ou tela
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
