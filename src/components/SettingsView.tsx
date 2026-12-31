import React, { useEffect, useRef, useState } from 'react';
import { Camera, Download, Mic, ShieldCheck, Volume2 } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import type { RtcSettings } from '../types/nexus.ts';

interface SettingsViewProps {
  settings: RtcSettings;
  onChange: (next: RtcSettings) => void;
  turnConfigured: boolean;
  livekitConfigured?: boolean;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onChange,
  turnConfigured,
  livekitConfigured = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [micTesting, setMicTesting] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [camTesting, setCamTesting] = useState(false);
  const [testError, setTestError] = useState('');

  const camRef = useRef<HTMLVideoElement | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((list) => setDevices(list))
      .catch(() => undefined);
    return () => {
      stopMicTest();
      stopCamTest();
    };
  }, []);

  const stopMicTest = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (audioCtxRef.current) audioCtxRef.current.close().catch(() => undefined);
    if (micStreamRef.current) {
      for (const t of micStreamRef.current.getTracks()) t.stop();
      micStreamRef.current = null;
    }
    setMicTesting(false);
    setMicLevel(0);
  };

  const toggleMicTest = async () => {
    setTestError('');
    if (micTesting) {
      stopMicTest();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: settings.audioInputId ? { ideal: settings.audioInputId } : undefined,
          noiseSuppression: settings.noiseSuppression,
          echoCancellation: settings.echoCancellation,
        },
      });
      micStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      setMicTesting(true);
      const tick = () => {
        analyser.getByteFrequencyData(buf);
        const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
        setMicLevel(Math.min(100, Math.round((avg / 100) * 100)));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      setTestError('Não foi possível acessar o microfone para o teste.');
    }
  };

  const stopCamTest = () => {
    if (camStreamRef.current) {
      for (const t of camStreamRef.current.getTracks()) t.stop();
      camStreamRef.current = null;
    }
    setCamTesting(false);
  };

  const toggleCamTest = async () => {
    setTestError('');
    if (camTesting) {
      stopCamTest();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: settings.videoInputId ? { ideal: settings.videoInputId } : undefined },
      });
      camStreamRef.current = stream;
      setCamTesting(true);
      setTimeout(() => {
        if (camRef.current) camRef.current.srcObject = stream;
      }, 50);
    } catch {
      setTestError('Não foi possível acessar a câmera para o teste.');
    }
  };

  const audioInputs = devices.filter((d) => d.kind === 'audioinput');
  const audioOutputs = devices.filter((d) => d.kind === 'audiooutput');
  const videoInputs = devices.filter((d) => d.kind === 'videoinput');

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6 pb-24 lg:pb-10">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Configurações</h1>
        <p className="mt-1 text-sm text-slate-400">
          Ajuste dispositivos de áudio, câmera, qualidade de compartilhamento de tela e rede.
        </p>
      </div>

      {/* PWA install */}
      {!isInstalled && (isInstallable || isIOS) && (
        <section className="rounded-3xl bg-[#121722] border border-white/[0.07] p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">Instalar no celular ou desktop</h2>
            <p className="mt-1 text-xs text-slate-400">
              {isIOS
                ? 'No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início.'
                : 'Use o NEXUS em tela cheia como um aplicativo Android nativo.'}
            </p>
          </div>
          {isInstallable && (
            <button
              type="button"
              onClick={() => void install()}
              className="h-11 px-4 rounded-xl bg-[#4F7DF3] text-sm font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>Instalar NEXUS</span>
            </button>
          )}
        </section>
      )}

      {/* Audio & Video Devices */}
      <section className="rounded-3xl bg-[#121722] border border-white/[0.07] p-5 space-y-4">
        <h2 className="font-display text-base font-semibold text-white">Dispositivos de áudio e vídeo</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-1.5">
              <Mic className="h-3.5 w-3.5" /> Microfone
            </span>
            <select
              value={settings.audioInputId}
              onChange={(e) => onChange({ ...settings, audioInputId: e.target.value })}
              className="h-11 w-full rounded-xl bg-[#181F2D] px-3 text-sm text-white"
            >
              <option value="">Padrão do sistema</option>
              {audioInputs.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `Microfone ${i + 1}`}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-1.5">
              <Volume2 className="h-3.5 w-3.5" /> Saída de áudio
            </span>
            <select
              value={settings.audioOutputId}
              onChange={(e) => onChange({ ...settings, audioOutputId: e.target.value })}
              className="h-11 w-full rounded-xl bg-[#181F2D] px-3 text-sm text-white"
            >
              <option value="">Padrão / Alto-falante</option>
              {audioOutputs.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `Saída ${i + 1}`}
                </option>
              ))}
            </select>
          </label>

          <label className="block sm:col-span-2">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-1.5">
              <Camera className="h-3.5 w-3.5" /> Câmera
            </span>
            <select
              value={settings.videoInputId}
              onChange={(e) => onChange({ ...settings, videoInputId: e.target.value })}
              className="h-11 w-full rounded-xl bg-[#181F2D] px-3 text-sm text-white"
            >
              <option value="">Padrão do dispositivo</option>
              {videoInputs.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `Câmera ${i + 1}`}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Tests */}
        <div className="pt-2 border-t border-white/[0.06] space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleMicTest}
              className={`h-10 px-4 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                micTesting ? 'bg-rose-500 text-white' : 'bg-[#181F2D] text-slate-200 hover:bg-white/[0.09]'
              }`}
            >
              {micTesting ? 'Parar teste de microfone' : 'Testar microfone'}
            </button>
            <button
              type="button"
              onClick={toggleCamTest}
              className={`h-10 px-4 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                camTesting ? 'bg-rose-500 text-white' : 'bg-[#181F2D] text-slate-200 hover:bg-white/[0.09]'
              }`}
            >
              {camTesting ? 'Parar teste de câmera' : 'Testar câmera'}
            </button>
          </div>
          {micTesting && (
            <div className="h-3 w-full overflow-hidden rounded-full bg-[#181F2D]">
              <div
                className="h-full bg-emerald-500 transition-all duration-75"
                style={{ width: `${micLevel}%` }}
              />
            </div>
          )}
          {camTesting && (
            <video
              ref={camRef}
              autoPlay
              playsInline
              muted
              className="aspect-video w-full max-w-sm rounded-2xl bg-black object-cover scale-x-[-1]"
            />
          )}
          {testError && <p className="text-xs text-rose-400">{testError}</p>}
        </div>
      </section>

      {/* Screen share & performance */}
      <section className="rounded-3xl bg-[#121722] border border-white/[0.07] p-5 space-y-4">
        <h2 className="font-display text-base font-semibold text-white">Transmissão de tela e processamento</h2>
        <div className="flex flex-wrap gap-6">
          <div>
            <p className="text-xs text-slate-400 mb-2">Resolução padrão</p>
            <div className="flex gap-1.5">
              {(['720p', '1080p', '1440p'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onChange({ ...settings, screenResolution: r })}
                  className={`h-9 px-3 rounded-xl text-xs font-medium ${
                    settings.screenResolution === r ? 'bg-[#4F7DF3] text-white' : 'bg-[#181F2D] text-slate-300'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs text-slate-400 mb-2">Taxa de quadros</p>
            <div className="flex gap-1.5">
              {([15, 30, 60] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => onChange({ ...settings, screenFps: f })}
                  className={`h-9 px-3 rounded-xl text-xs font-medium font-mono tabular-nums ${
                    settings.screenFps === f ? 'bg-[#4F7DF3] text-white' : 'bg-[#181F2D] text-slate-300'
                  }`}
                >
                  {f} FPS
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-2 divide-y divide-white/[0.06]">
          {[
            {
              key: 'noiseSuppression' as const,
              title: 'Cancelamento de ruído',
              desc: 'Reduz sons de fundo como ventilador e trânsito.',
            },
            {
              key: 'echoCancellation' as const,
              title: 'Supressão de eco',
              desc: 'Evita retorno ao usar o alto-falante do celular.',
            },
            {
              key: 'dataSaver' as const,
              title: 'Modo economia de dados',
              desc: 'Reduz o consumo de vídeo em redes 4G e 5G.',
            },
            {
              key: 'lowLatency' as const,
              title: 'Modo baixa latência',
              desc: 'Prioriza resposta rápida para jogos e conversas ao vivo.',
            },
          ].map((item) => (
            <label key={item.key} className="flex items-center justify-between gap-4 py-3 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-white">{item.title}</p>
                <p className="text-xs text-slate-400">{item.desc}</p>
              </div>
              <input
                type="checkbox"
                checked={settings[item.key]}
                onChange={(e) => onChange({ ...settings, [item.key]: e.target.checked })}
                className="h-5 w-5 accent-[#4F7DF3] shrink-0"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Network Architecture summary */}
      <section className="rounded-3xl bg-[#121722] border border-white/[0.07] p-5">
        <div className="flex items-center gap-2 text-white">
          <ShieldCheck className="h-5 w-5 text-emerald-400" />
          <h2 className="font-display text-base font-semibold">Comunicação entre redes diferentes</h2>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          As chamadas utilizam WebRTC com servidores STUN públicos ({turnConfigured ? 'TURN global ativo' : 'STUN ativo — adicione TURN_URL para NAT simétrico estrito'})
          {' '}e {livekitConfigured ? 'SFU LiveKit ativo para grandes grupos sem limite' : 'modo SFU LiveKit pronto (adicione LIVEKIT_URL, LIVEKIT_API_KEY e LIVEKIT_API_SECRET)'},
          permitindo conexões entre Wi-Fi, 4G, 5G e operadoras diferentes sem exigir a mesma rede local e sem limites artificiais de minutos.
        </p>
      </section>
    </div>
  );
};
