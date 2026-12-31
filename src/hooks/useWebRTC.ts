import { useCallback, useEffect, useRef, useState } from 'react';
import { authFetch } from '../lib/firebase.ts';
import type { CallParticipant, RtcSettings } from '../types/nexus.ts';

interface RemoteStreamEntry {
  userId: number;
  displayName: string;
  avatarUrl: string;
  accentColor: string;
  stream: MediaStream;
  connectionState: RTCPeerConnectionState;
  rttMs: number | null;
}

interface UseWebRTCOptions {
  sendWs: (payload: Record<string, unknown>) => void;
  settings: RtcSettings;
  onError?: (msg: string) => void;
}

export function useWebRTC({ sendWs, settings, onError }: UseWebRTCOptions) {
  const [activeRoom, setActiveRoom] = useState<{
    roomKey: string;
    title: string;
    mode: 'voice' | 'video' | 'screen';
    joinedAt: number;
  } | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [remotePeers, setRemotePeers] = useState<RemoteStreamEntry[]>([]);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [turnConfigured, setTurnConfigured] = useState(false);
  const [peerVolumes, setPeerVolumes] = useState<Record<number, number>>({});
  const [connectionState, setConnectionState] = useState<string>('connected');

  const iceServersRef = useRef<RTCIceServer[]>([
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ]);
  const pcsRef = useRef<Map<number, RTCPeerConnection>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const roomKeyRef = useRef<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const vadIntervalRef = useRef<number | null>(null);
  const statsIntervalRef = useRef<number | null>(null);

  const loadRtcConfig = useCallback(async () => {
    try {
      const res = await authFetch('/api/rtc/config');
      if (!res.ok) return;
      const data = (await res.json()) as { iceServers: RTCIceServer[]; turnConfigured: boolean };
      if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
        iceServersRef.current = data.iceServers;
      }
      setTurnConfigured(Boolean(data.turnConfigured));
    } catch {
      // Keep default public STUN servers
    }
  }, []);

  const stopVad = useCallback(() => {
    if (vadIntervalRef.current) {
      window.clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setSpeaking(false);
  }, []);

  const startVad = useCallback(
    (stream: MediaStream) => {
      stopVad();
      try {
        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        const source = ctx.createMediaStreamSource(stream);
        source.connect(analyser);
        const buffer = new Uint8Array(analyser.frequencyBinCount);
        audioCtxRef.current = ctx;
        let lastSpeaking = false;

        vadIntervalRef.current = window.setInterval(() => {
          analyser.getByteFrequencyData(buffer);
          let sum = 0;
          for (let i = 0; i < buffer.length; i++) sum += buffer[i];
          const avg = sum / buffer.length;
          const isSpeaking = avg > 16;
          if (isSpeaking !== lastSpeaking) {
            lastSpeaking = isSpeaking;
            setSpeaking(isSpeaking);
            if (roomKeyRef.current) {
              sendWs({ type: 'rtc:media-state', speaking: isSpeaking });
            }
          }
        }, 180);
      } catch {
        // AudioContext unavailable in restricted environment
      }
    },
    [sendWs, stopVad],
  );

  const createPeerConnection = useCallback(
    (peer: { userId: number; displayName: string; avatarUrl: string; accentColor: string }) => {
      const existing = pcsRef.current.get(peer.userId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });

      const activeLocal = localStreamRef.current;
      if (activeLocal) {
        for (const track of activeLocal.getTracks()) {
          pc.addTrack(track, activeLocal);
        }
      }
      const activeScreen = screenStreamRef.current;
      if (activeScreen) {
        for (const track of activeScreen.getVideoTracks()) {
          pc.addTrack(track, activeScreen);
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate && roomKeyRef.current) {
          sendWs({
            type: 'rtc:ice-candidate',
            roomKey: roomKeyRef.current,
            targetUserId: peer.userId,
            candidate: ev.candidate,
          });
        }
      };

      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        if (!stream) return;
        setRemotePeers((prev) => {
          const idx = prev.findIndex((p) => p.userId === peer.userId);
          const entry: RemoteStreamEntry = {
            userId: peer.userId,
            displayName: peer.displayName,
            avatarUrl: peer.avatarUrl,
            accentColor: peer.accentColor,
            stream,
            connectionState: pc.connectionState,
            rttMs: idx >= 0 ? prev[idx].rttMs : null,
          };
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = entry;
            return copy;
          }
          return [...prev, entry];
        });
      };

      pc.onconnectionstatechange = () => {
        setConnectionState(pc.connectionState);
        setRemotePeers((prev) =>
          prev.map((p) => (p.userId === peer.userId ? { ...p, connectionState: pc.connectionState } : p)),
        );
        if (pc.connectionState === 'failed') {
          pc.restartIce();
        }
      };

      pcsRef.current.set(peer.userId, pc);
      return pc;
    },
    [sendWs],
  );

  const stopScreenShare = useCallback(() => {
    const ss = screenStreamRef.current;
    if (ss) {
      for (const track of ss.getTracks()) track.stop();
      screenStreamRef.current = null;
    }
    setScreenStream(null);
    setScreenOn(false);
    if (roomKeyRef.current) {
      sendWs({ type: 'rtc:media-state', screenOn: false });
    }
  }, [sendWs]);

  const leaveCall = useCallback(() => {
    stopVad();
    stopScreenShare();
    if (statsIntervalRef.current) {
      window.clearInterval(statsIntervalRef.current);
      statsIntervalRef.current = null;
    }
    for (const pc of pcsRef.current.values()) {
      pc.close();
    }
    pcsRef.current.clear();

    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) track.stop();
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemotePeers([]);
    roomKeyRef.current = null;
    setActiveRoom(null);
    setMicOn(true);
    setCamOn(false);
    setConnectionState('idle');
    sendWs({ type: 'rtc:leave' });
  }, [sendWs, stopScreenShare, stopVad]);

  const joinCall = useCallback(
    async (roomKey: string, title: string, mode: 'voice' | 'video' | 'screen') => {
      await loadRtcConfig();
      const wantVideo = mode === 'video' || mode === 'screen';
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: settings.audioInputId ? { ideal: settings.audioInputId } : undefined,
            echoCancellation: settings.echoCancellation,
            noiseSuppression: settings.noiseSuppression,
            autoGainControl: true,
          },
          video: wantVideo
            ? {
                deviceId: settings.videoInputId ? { ideal: settings.videoInputId } : undefined,
                facingMode,
                width: { ideal: settings.dataSaver ? 640 : 1280 },
                height: { ideal: settings.dataSaver ? 360 : 720 },
              }
            : false,
        });
      } catch {
        // Fallback: audio only if camera denied/unavailable
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: settings.echoCancellation,
              noiseSuppression: settings.noiseSuppression,
            },
            video: false,
          });
        } catch {
          onError?.('Permissão de microfone ou câmera não concedida. Você entrou como ouvinte.');
          stream = null;
        }
      }

      if (localStreamRef.current) {
        for (const t of localStreamRef.current.getTracks()) t.stop();
      }
      localStreamRef.current = stream;
      setLocalStream(stream);
      const hasAudio = Boolean(stream && stream.getAudioTracks().length > 0);
      const hasVideo = Boolean(stream && stream.getVideoTracks().length > 0);
      setMicOn(hasAudio);
      setCamOn(hasVideo);

      if (stream && hasAudio) {
        startVad(stream);
      }

      roomKeyRef.current = roomKey;
      setActiveRoom({ roomKey, title, mode, joinedAt: Date.now() });
      setConnectionState('connected');

      sendWs({
        type: 'rtc:join',
        roomKey,
        title,
        mode,
        micOn: hasAudio,
        camOn: hasVideo,
        screenOn: false,
      });

      if (statsIntervalRef.current) window.clearInterval(statsIntervalRef.current);
      statsIntervalRef.current = window.setInterval(async () => {
        for (const [uid, pc] of pcsRef.current.entries()) {
          try {
            const stats = await pc.getStats();
            let rtt: number | null = null;
            stats.forEach((report) => {
              if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.currentRoundTripTime) {
                rtt = Math.round(report.currentRoundTripTime * 1000);
              }
            });
            if (rtt !== null) {
              setRemotePeers((prev) => prev.map((p) => (p.userId === uid ? { ...p, rttMs: rtt } : p)));
            }
          } catch {
            // ignore
          }
        }
      }, 3000);
    },
    [facingMode, loadRtcConfig, onError, sendWs, settings, startVad],
  );

  const toggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) {
      onError?.('Microfone indisponível neste dispositivo.');
      return;
    }
    const next = !micOn;
    for (const t of stream.getAudioTracks()) t.enabled = next;
    setMicOn(next);
    sendWs({ type: 'rtc:media-state', micOn: next });
  }, [micOn, onError, sendWs]);

  const toggleCam = useCallback(async () => {
    let stream = localStreamRef.current;
    const next = !camOn;
    if (next) {
      try {
        const videoStream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: settings.videoInputId ? { ideal: settings.videoInputId } : undefined,
            facingMode,
            width: { ideal: settings.dataSaver ? 640 : 1280 },
            height: { ideal: settings.dataSaver ? 360 : 720 },
          },
        });
        const vTrack = videoStream.getVideoTracks()[0];
        if (!stream) {
          stream = new MediaStream([vTrack]);
          localStreamRef.current = stream;
        } else {
          for (const old of stream.getVideoTracks()) {
            old.stop();
            stream.removeTrack(old);
          }
          stream.addTrack(vTrack);
        }
        setLocalStream(new MediaStream(stream.getTracks()));
        for (const pc of pcsRef.current.values()) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) {
            await sender.replaceTrack(vTrack);
          } else {
            pc.addTrack(vTrack, stream);
          }
        }
        setCamOn(true);
        sendWs({ type: 'rtc:media-state', camOn: true });
      } catch {
        onError?.('Não foi possível ativar a câmera.');
      }
    } else {
      if (stream) {
        for (const t of stream.getVideoTracks()) {
          t.stop();
          stream.removeTrack(t);
        }
        setLocalStream(new MediaStream(stream.getTracks()));
      }
      setCamOn(false);
      sendWs({ type: 'rtc:media-state', camOn: false });
    }
  }, [camOn, facingMode, onError, sendWs, settings.dataSaver, settings.videoInputId]);

  const flipCamera = useCallback(async () => {
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    if (!camOn) return;
    try {
      const vs = await navigator.mediaDevices.getUserMedia({ video: { facingMode: nextMode } });
      const newTrack = vs.getVideoTracks()[0];
      const stream = localStreamRef.current;
      if (stream) {
        for (const old of stream.getVideoTracks()) {
          old.stop();
          stream.removeTrack(old);
        }
        stream.addTrack(newTrack);
        setLocalStream(new MediaStream(stream.getTracks()));
      }
      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(newTrack);
      }
    } catch {
      onError?.('Este dispositivo não possui outra câmera disponível.');
    }
  }, [camOn, facingMode, onError]);

  const startScreenShare = useCallback(
    async (resOverride?: '720p' | '1080p' | '1440p', fpsOverride?: 15 | 30 | 60) => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        onError?.('Compartilhamento de tela não é suportado neste navegador.');
        return;
      }
      const res = resOverride || settings.screenResolution;
      const fps = fpsOverride || settings.screenFps;
      const dims = res === '1440p' ? { width: 2560, height: 1440 } : res === '1080p' ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };

      try {
        const ss = await navigator.mediaDevices.getDisplayMedia({
          video: { width: { ideal: dims.width }, height: { ideal: dims.height }, frameRate: { ideal: fps } },
          audio: true,
        });
        screenStreamRef.current = ss;
        setScreenStream(ss);
        setScreenOn(true);
        sendWs({ type: 'rtc:media-state', screenOn: true });

        const [videoTrack] = ss.getVideoTracks();
        videoTrack.onended = () => {
          stopScreenShare();
        };

        for (const [peerId, pc] of pcsRef.current.entries()) {
          pc.addTrack(videoTrack, ss);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (roomKeyRef.current) {
            sendWs({ type: 'rtc:offer', roomKey: roomKeyRef.current, targetUserId: peerId, sdp: offer });
          }
        }
      } catch {
        onError?.('Compartilhamento de tela cancelado ou bloqueado.');
      }
    },
    [onError, sendWs, settings.screenFps, settings.screenResolution, stopScreenShare],
  );

  const handleSignaling = useCallback(
    async (msg: Record<string, unknown>) => {
      const type = String(msg.type || '');
      if (type === 'rtc:joined') {
        const peers = (msg.peers as Array<{ userId: number; displayName: string; avatarUrl: string; accentColor: string }>) || [];
        for (const peer of peers) {
          const pc = createPeerConnection(peer);
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWs({
              type: 'rtc:offer',
              roomKey: String(msg.roomKey),
              targetUserId: peer.userId,
              sdp: offer,
            });
          } catch {
            // ignore offer error
          }
        }
        return;
      }

      if (type === 'rtc:peer-joined') {
        const peer = msg.peer as CallParticipant;
        if (peer) createPeerConnection(peer);
        return;
      }

      if (type === 'rtc:peer-left') {
        const uid = Number(msg.userId);
        const pc = pcsRef.current.get(uid);
        if (pc) {
          pc.close();
          pcsRef.current.delete(uid);
        }
        setRemotePeers((prev) => prev.filter((p) => p.userId !== uid));
        return;
      }

      if (type === 'rtc:offer') {
        const fromId = Number(msg.fromUserId);
        const pc = createPeerConnection({
          userId: fromId,
          displayName: `Participante ${fromId}`,
          avatarUrl: '',
          accentColor: '#4F7DF3',
        });
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendWs({
            type: 'rtc:answer',
            roomKey: String(msg.roomKey),
            targetUserId: fromId,
            sdp: answer,
          });
        } catch {
          // ignore
        }
        return;
      }

      if (type === 'rtc:answer') {
        const fromId = Number(msg.fromUserId);
        const pc = pcsRef.current.get(fromId);
        if (pc) {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
          } catch {
            // ignore
          }
        }
        return;
      }

      if (type === 'rtc:ice-candidate') {
        const fromId = Number(msg.fromUserId);
        const pc = pcsRef.current.get(fromId);
        if (pc && msg.candidate) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate as RTCIceCandidateInit));
          } catch {
            // ignore
          }
        }
      }
    },
    [createPeerConnection, sendWs],
  );

  const setPeerVolume = useCallback((userId: number, volume: number) => {
    setPeerVolumes((prev) => ({ ...prev, [userId]: volume }));
  }, []);

  useEffect(() => {
    return () => {
      stopVad();
      if (statsIntervalRef.current) window.clearInterval(statsIntervalRef.current);
      for (const pc of pcsRef.current.values()) pc.close();
      pcsRef.current.clear();
      if (localStreamRef.current) {
        for (const t of localStreamRef.current.getTracks()) t.stop();
      }
      if (screenStreamRef.current) {
        for (const t of screenStreamRef.current.getTracks()) t.stop();
      }
    };
  }, [stopVad]);

  return {
    activeRoom,
    localStream,
    screenStream,
    remotePeers,
    micOn,
    camOn,
    screenOn,
    speaking,
    turnConfigured,
    peerVolumes,
    connectionState,
    joinCall,
    leaveCall,
    toggleMic,
    toggleCam,
    flipCamera,
    startScreenShare,
    stopScreenShare,
    handleSignaling,
    setPeerVolume,
  };
}
