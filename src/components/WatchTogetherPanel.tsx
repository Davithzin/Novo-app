import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Link2, X, Tv } from 'lucide-react';

interface WatchTogetherPanelProps {
  roomKey: string;
  sendWs: (payload: Record<string, unknown>) => void;
  incomingWsEvent: { seq: number; data: Record<string, unknown> } | null;
  onClose: () => void;
}

export const WatchTogetherPanel: React.FC<WatchTogetherPanelProps> = ({
  roomKey,
  sendWs,
  incomingWsEvent,
  onClose,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [playing, setPlaying] = useState(false);
  const [lastActor, setLastActor] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isRemoteRef = useRef(false);

  useEffect(() => {
    if (!incomingWsEvent) return;
    const ev = incomingWsEvent.data;
    if (String(ev.type || '') !== 'watch:sync' || String(ev.roomKey || '') !== roomKey) return;

    const action = String(ev.action || '');
    const nextUrl = typeof ev.url === 'string' ? ev.url : '';
    const time = typeof ev.time === 'number' ? ev.time : 0;
    const actor = String(ev.displayName || '');
    if (actor) setLastActor(actor);

    isRemoteRef.current = true;
    const el = videoRef.current;

    if (action === 'load' && nextUrl) {
      setVideoUrl(nextUrl);
      setPlaying(false);
    } else if (action === 'play' && el) {
      if (Math.abs(el.currentTime - time) > 1.2) el.currentTime = time;
      el.play().catch(() => undefined);
      setPlaying(true);
    } else if (action === 'pause' && el) {
      if (Math.abs(el.currentTime - time) > 1.2) el.currentTime = time;
      el.pause();
      setPlaying(false);
    } else if (action === 'seek' && el) {
      el.currentTime = time;
    }

    window.setTimeout(() => {
      isRemoteRef.current = false;
    }, 250);
  }, [incomingWsEvent, roomKey]);

  const loadVideo = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = urlInput.trim();
    if (!clean) return;
    if (!clean.startsWith('http://') && !clean.startsWith('https://') && !clean.startsWith('/api/uploads/')) {
      return;
    }
    setVideoUrl(clean);
    setPlaying(false);
    sendWs({ type: 'watch:sync', roomKey, action: 'load', url: clean, time: 0 });
  };

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => undefined);
      setPlaying(true);
      sendWs({ type: 'watch:sync', roomKey, action: 'play', url: videoUrl, time: el.currentTime });
    } else {
      el.pause();
      setPlaying(false);
      sendWs({ type: 'watch:sync', roomKey, action: 'pause', url: videoUrl, time: el.currentTime });
    }
  };

  return (
    <div className="rounded-3xl border border-white/[0.1] bg-[#10141E] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Tv className="h-4 w-4 text-[#4F7DF3] shrink-0" />
          <h3 className="font-display text-sm font-semibold text-white truncate">Assistir juntos</h3>
          {lastActor && (
            <span className="hidden sm:inline text-[11px] text-slate-400 truncate">
              · sincronizado por {lastActor}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white"
          aria-label="Fechar player compartilhado"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <form onSubmit={loadVideo} className="flex gap-2">
        <div className="relative flex-1 min-w-0">
          <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Cole o link direto (.mp4 / .webm) ou /api/uploads/..."
            className="h-10 w-full rounded-xl bg-[#181F2D] pl-9 pr-3 text-xs text-white placeholder-slate-500"
          />
        </div>
        <button
          type="submit"
          className="h-10 px-4 rounded-xl bg-[#4F7DF3] text-xs font-semibold text-white whitespace-nowrap"
        >
          Carregar
        </button>
      </form>

      {videoUrl ? (
        <div className="space-y-2">
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            onPlay={() => {
              if (!isRemoteRef.current && videoRef.current) {
                setPlaying(true);
                sendWs({
                  type: 'watch:sync',
                  roomKey,
                  action: 'play',
                  url: videoUrl,
                  time: videoRef.current.currentTime,
                });
              }
            }}
            onPause={() => {
              if (!isRemoteRef.current && videoRef.current) {
                setPlaying(false);
                sendWs({
                  type: 'watch:sync',
                  roomKey,
                  action: 'pause',
                  url: videoUrl,
                  time: videoRef.current.currentTime,
                });
              }
            }}
            onSeeked={() => {
              if (!isRemoteRef.current && videoRef.current) {
                sendWs({
                  type: 'watch:sync',
                  roomKey,
                  action: 'seek',
                  url: videoUrl,
                  time: videoRef.current.currentTime,
                });
              }
            }}
            className="aspect-video w-full rounded-2xl bg-black border border-white/[0.08]"
          />
          <div className="flex items-center justify-between text-xs text-slate-400">
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#181F2D] px-3 text-white hover:bg-white/[0.1]"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{playing ? 'Pausar para todos' : 'Reproduzir para todos'}</span>
            </button>
            <span>Play, pausa e avanço sincronizados em tempo real</span>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-white/[0.09] py-8 text-center text-xs text-slate-400">
          Compartilhe um vídeo direto para assistir sincronizado com todos na sala.
        </div>
      )}
    </div>
  );
};
