import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  SwitchCamera,
  Tv,
  Video,
  VideoOff,
  Volume2,
  Wifi,
} from 'lucide-react';
import type { NexusUser, RtcSettings } from '../types/nexus.ts';
import { Avatar } from './Avatar.tsx';
import { WatchTogetherPanel } from './WatchTogetherPanel.tsx';

interface RemotePeerView {
  userId: number;
  displayName: string;
  avatarUrl: string;
  accentColor: string;
  stream: MediaStream;
  connectionState: RTCPeerConnectionState;
  rttMs: number | null;
}

interface CallStageProps {
  currentUser: NexusUser;
  roomKey: string;
  roomTitle: string;
  joinedAt: number;
  localStream: MediaStream | null;
  screenStream: MediaStream | null;
  remotePeers: RemotePeerView[];
  micOn: boolean;
  camOn: boolean;
  screenOn: boolean;
  speaking: boolean;
  turnConfigured: boolean;
  connectionState: string;
  peerVolumes: Record<number, number>;
  settings: RtcSettings;
  expanded: boolean;
  sendWs: (payload: Record<string, unknown>) => void;
  incomingWsEvent: { seq: number; data: Record<string, unknown> } | null;
  onToggleExpand: () => void;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onFlipCamera: () => void;
  onStartScreenShare: (res: '720p' | '1080p' | '1440p', fps: 15 | 30 | 60) => void;
  onStopScreenShare: () => void;
  onSetPeerVolume: (userId: number, volume: number) => void;
  onLeave: () => void;
}

const VideoTile: React.FC<{
  stream: MediaStream;
  muted?: boolean;
  volume?: number;
  sinkId?: string;
  className?: string;
}> = ({ stream, muted = false, volume = 1, sinkId, className = '' }) => {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    el.volume = Math.max(0, Math.min(1, volume));
    if (!muted && sinkId && 'setSinkId' in el) {
      const sinkEl = el as HTMLVideoElement & { setSinkId?: (id: string) => Promise<void> };
      sinkEl.setSinkId?.(sinkId).catch(() => undefined);
    }
  }, [stream, volume, sinkId, muted]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`h-full w-full object-cover ${className}`}
    />
  );
};

export const CallStage: React.FC<CallStageProps> = ({
  currentUser,
  roomKey,
  roomTitle,
  joinedAt,
  localStream,
  screenStream,
  remotePeers,
  micOn,
  camOn,
  screenOn,
  speaking,
  turnConfigured,
  connectionState,
  peerVolumes,
  settings,
  expanded,
  sendWs,
  incomingWsEvent,
  onToggleExpand,
  onToggleMic,
  onToggleCam,
  onFlipCamera,
  onStartScreenShare,
  onStopScreenShare,
  onSetPeerVolume,
  onLeave,
}) => {
  const [elapsed, setElapsed] = useState(0);
  const [shareRes, setShareRes] = useState<'720p' | '1080p' | '1440p'>(settings.screenResolution);
  const [shareFps, setShareFps] = useState<15 | 30 | 60>(settings.screenFps);
  const [showSharePicker, setShowSharePicker] = useState(false);
  const [watchOpen, setWatchOpen] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - joinedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [joinedAt]);

  const formatDuration = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  if (!expanded) {
    return (
      <div className="fixed bottom-[68px] lg:bottom-4 left-3 right-3 lg:left-auto lg:right-4 lg:w-96 z-40 flex items-center justify-between gap-2 rounded-2xl border border-white/[0.1] bg-[#121722]/95 px-3.5 py-2.5 shadow-2xl backdrop-blur-md">
        <button type="button" onClick={onToggleExpand} className="min-w-0 flex-1 text-left">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate text-sm font-semibold text-white">{roomTitle}</span>
          </div>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
            {formatDuration(elapsed)} · {remotePeers.length + 1} na sala · Sem limite
          </p>
        </button>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleMic}
            className={`flex h-9 w-9 items-center justify-center rounded-xl ${
              micOn ? 'bg-[#181F2D] text-white' : 'bg-rose-500/20 text-rose-400'
            }`}
          >
            {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleExpand}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#181F2D] text-slate-200"
            title="Expandir chamada"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500 text-white"
            title="Sair"
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  const avgRtt = remotePeers.find((p) => p.rttMs !== null)?.rttMs;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#080A0F]">
      {/* Call Header */}
      <div className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0F141E] px-4 sm:px-6 pt-safe">
        <div className="min-w-0">
          <h2 className="truncate font-display text-base font-semibold text-white">{roomTitle}</h2>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-mono tabular-nums text-emerald-400">{formatDuration(elapsed)}</span>
            <span aria-hidden="true">·</span>
            <span>{remotePeers.length + 1} participante(s)</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Wifi className="h-3.5 w-3.5 text-emerald-400" />
              {avgRtt ? `${avgRtt} ms` : connectionState === 'connected' ? 'WebRTC ativo' : 'Reconectando'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline text-xs text-slate-400">
            {turnConfigured ? 'STUN/TURN global' : 'STUN cross-network'}
          </span>
          <button
            type="button"
            onClick={onToggleExpand}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#181F2D] text-slate-200 hover:bg-white/[0.1]"
            title="Minimizar chamada"
          >
            <Minimize2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Stage */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col gap-4">
        {watchOpen && (
          <WatchTogetherPanel
            roomKey={roomKey}
            sendWs={sendWs}
            incomingWsEvent={incomingWsEvent}
            onClose={() => setWatchOpen(false)}
          />
        )}

        {screenOn && screenStream && (
          <div className="relative aspect-video max-h-[56vh] w-full overflow-hidden rounded-3xl border border-white/[0.09] bg-black">
            <VideoTile stream={screenStream} muted className="object-contain" />
            <div className="absolute left-4 bottom-4 rounded-xl bg-black/75 px-3 py-1.5 text-xs text-white backdrop-blur-sm">
              Sua tela · {shareRes} · {shareFps} FPS · Sem limite de tempo
            </div>
          </div>
        )}

        <div className="grid flex-1 gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 auto-rows-[minmax(200px,1fr)]">
          {/* Local tile */}
          <div
            className={`relative overflow-hidden rounded-3xl bg-[#121722] border transition ${
              speaking ? 'border-emerald-400' : 'border-white/[0.08]'
            }`}
          >
            {camOn && localStream && localStream.getVideoTracks().length > 0 ? (
              <VideoTile stream={localStream} muted className="scale-x-[-1]" />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center p-6">
                <Avatar
                  src={currentUser.avatarUrl}
                  name={currentUser.displayName}
                  accentColor={currentUser.accentColor}
                  size="xl"
                  speaking={speaking}
                />
                <p className="mt-3 text-sm font-medium text-white">{currentUser.displayName} (Você)</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  {micOn ? (speaking ? 'Falando...' : 'Microfone ativo') : 'Silenciado'}
                </p>
              </div>
            )}
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between">
              <span className="rounded-lg bg-black/65 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
                Você
              </span>
              {!micOn && (
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/85 text-white">
                  <MicOff className="h-3.5 w-3.5" />
                </span>
              )}
            </div>
          </div>

          {/* Remote peers */}
          {remotePeers.map((peer) => {
            const hasVideo = peer.stream.getVideoTracks().some((t) => t.enabled);
            const vol = peerVolumes[peer.userId] ?? 1;
            return (
              <div
                key={peer.userId}
                className="relative overflow-hidden rounded-3xl bg-[#121722] border border-white/[0.08]"
              >
                {hasVideo ? (
                  <VideoTile stream={peer.stream} volume={vol} sinkId={settings.audioOutputId} />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center p-6">
                    <VideoTile
                      stream={peer.stream}
                      volume={vol}
                      sinkId={settings.audioOutputId}
                      className="hidden"
                    />
                    <Avatar
                      src={peer.avatarUrl}
                      name={peer.displayName}
                      accentColor={peer.accentColor}
                      size="xl"
                    />
                    <p className="mt-3 text-sm font-medium text-white">{peer.displayName}</p>
                    <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
                      {peer.rttMs ? `${peer.rttMs} ms` : peer.connectionState}
                    </p>
                  </div>
                )}
                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                  <span className="rounded-lg bg-black/65 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm truncate">
                    {peer.displayName}
                  </span>
                  <div className="flex items-center gap-1.5 rounded-lg bg-black/65 px-2 py-1 backdrop-blur-sm">
                    <Volume2 className="h-3.5 w-3.5 text-slate-300" />
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={vol}
                      onChange={(e) => onSetPeerVolume(peer.userId, Number(e.target.value))}
                      className="w-16 accent-[#4F7DF3]"
                      aria-label={`Volume de ${peer.displayName}`}
                    />
                  </div>
                </div>
              </div>
            );
          })}

          {remotePeers.length === 0 && (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/[0.1] bg-[#0F141E]/60 p-8 text-center">
              <p className="font-display text-base font-semibold text-white">Sala pronta para qualquer rede</p>
              <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-400">
                Convide amigos para entrar nesta sala usando Wi-Fi ou dados móveis. Não há limite de tempo nem de
                compartilhamento de tela.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Screen share quality drawer */}
      {showSharePicker && !screenOn && (
        <div className="mx-auto mb-3 flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-white/[0.1] bg-[#121722] px-4 py-3">
          <div className="flex items-center gap-1">
            {(['720p', '1080p', '1440p'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setShareRes(r)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                  shareRes === r ? 'bg-[#4F7DF3] text-white' : 'bg-[#181F2D] text-slate-300'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            {([15, 30, 60] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setShareFps(f)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium font-mono tabular-nums ${
                  shareFps === f ? 'bg-[#4F7DF3] text-white' : 'bg-[#181F2D] text-slate-300'
                }`}
              >
                {f} FPS
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setShowSharePicker(false);
              onStartScreenShare(shareRes, shareFps);
            }}
            className="rounded-xl bg-[#4F7DF3] px-4 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
          >
            Iniciar transmissão
          </button>
        </div>
      )}

      {/* Controls Bar */}
      <div className="shrink-0 border-t border-white/[0.07] bg-[#0F141E] px-4 py-4 pb-safe">
        <div className="mx-auto flex max-w-xl items-center justify-center gap-3">
          <button
            type="button"
            onClick={onToggleMic}
            title={micOn ? 'Desativar microfone' : 'Ativar microfone'}
            className={`flex h-13 w-13 items-center justify-center rounded-2xl transition ${
              micOn ? 'bg-[#181F2D] text-white hover:bg-white/[0.12]' : 'bg-rose-500/20 text-rose-400'
            }`}
          >
            {micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={onToggleCam}
            title={camOn ? 'Desativar câmera' : 'Ativar câmera'}
            className={`flex h-13 w-13 items-center justify-center rounded-2xl transition ${
              camOn ? 'bg-[#181F2D] text-white hover:bg-white/[0.12]' : 'bg-[#181F2D] text-slate-400'
            }`}
          >
            {camOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={onFlipCamera}
            title="Alternar câmera frontal/traseira"
            className="flex h-13 w-13 items-center justify-center rounded-2xl bg-[#181F2D] text-slate-200 hover:bg-white/[0.12]"
          >
            <SwitchCamera className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => (screenOn ? onStopScreenShare() : setShowSharePicker((s) => !s))}
            title={screenOn ? 'Parar compartilhamento' : 'Compartilhar tela'}
            className={`flex h-13 w-13 items-center justify-center rounded-2xl transition ${
              screenOn ? 'bg-[#4F7DF3] text-white' : 'bg-[#181F2D] text-slate-200 hover:bg-white/[0.12]'
            }`}
          >
            {screenOn ? <MonitorOff className="h-5 w-5" /> : <MonitorUp className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={() => setWatchOpen((w) => !w)}
            title="Assistir vídeo juntos"
            className={`flex h-13 w-13 items-center justify-center rounded-2xl transition ${
              watchOpen ? 'bg-[#4F7DF3] text-white' : 'bg-[#181F2D] text-slate-200 hover:bg-white/[0.12]'
            }`}
          >
            <Tv className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onLeave}
            title="Encerrar chamada"
            className="flex h-13 px-5 items-center justify-center gap-2 rounded-2xl bg-rose-500 text-sm font-semibold text-white hover:bg-rose-600 whitespace-nowrap"
          >
            <PhoneOff className="h-5 w-5" />
            <span className="hidden sm:inline">Sair</span>
          </button>
        </div>
      </div>
    </div>
  );
};
