import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart2,
  Check,
  Forward,
  Mic,
  Paperclip,
  Pencil,
  Phone,
  Pin,
  Reply,
  Search,
  Send,
  Smile,
  Square,
  Trash2,
  Tv,
  Video,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { NexusConversation, NexusMessage, NexusUser } from '../types/nexus.ts';
import { Avatar } from './Avatar.tsx';
import { WatchTogetherPanel } from './WatchTogetherPanel.tsx';

interface ChatPanelProps {
  currentUser: NexusUser;
  channelId?: number;
  conversationId?: number;
  title: string;
  subtitle?: string;
  onBack?: () => void;
  onStartCall: (mode: 'voice' | 'video' | 'screen') => void;
  conversations: NexusConversation[];
  incomingWsEvent: { seq: number; data: Record<string, unknown> } | null;
  sendWs: (payload: Record<string, unknown>) => void;
  onToast: (msg: string) => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '🔥', '😂', '👏', '🎮'];
const EMOJI_GRID = [
  '😀', '😂', '😍', '😎', '🤩', '🥳', '🤔', '😅',
  '😭', '😡', '👍', '👎', '👏', '🙌', '🙏', '🔥',
  '❤️', '💙', '✨', '🎉', '🎮', '🎧', '🎤', '🚀',
];
const STICKERS = [
  'GGWP 🏆',
  'Tô on! 🟢',
  'Bora call? 🎧',
  'Olha a tela 🖥️',
  'Boa noite 🌙',
  'Show demais 🔥',
];

export const ChatPanel: React.FC<ChatPanelProps> = ({
  currentUser,
  channelId,
  conversationId,
  title,
  subtitle,
  onBack,
  onStartCall,
  conversations,
  incomingWsEvent,
  sendWs,
  onToast,
}) => {
  const roomKey = channelId ? `channel:${channelId}` : conversationId ? `conv:${conversationId}` : '';
  const [messages, setMessages] = useState<NexusMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showPinned, setShowPinned] = useState(false);
  const [replyTo, setReplyTo] = useState<NexusMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<NexusMessage | null>(null);
  const [forwardMsg, setForwardMsg] = useState<NexusMessage | null>(null);
  const [emojiMenuFor, setEmojiMenuFor] = useState<number | null>(null);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['Sim', 'Não']);
  const [typingUsers, setTypingUsers] = useState<Record<number, string>>({});
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [watchOpen, setWatchOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  const loadMessages = async (q?: string) => {
    if (!channelId && !conversationId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (channelId) qs.set('channelId', String(channelId));
      if (conversationId) qs.set('conversationId', String(conversationId));
      if (q && q.trim()) qs.set('search', q.trim());
      const res = await authFetch(`/api/messages?${qs.toString()}`);
      if (!res.ok) throw new Error('Falha ao carregar mensagens');
      const data = (await res.json()) as { messages: NexusMessage[] };
      setMessages(data.messages || []);
    } catch {
      onToast('Não foi possível carregar as mensagens.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setMessages([]);
    setReplyTo(null);
    setEditingMsg(null);
    setTypingUsers({});
    void loadMessages();
    if (roomKey) sendWs({ type: 'room:join', roomKey });
    return () => {
      if (roomKey) sendWs({ type: 'typing:stop', roomKey });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomKey]);

  useEffect(() => {
    if (!incomingWsEvent) return;
    const ev = incomingWsEvent.data;
    if (ev.roomKey && ev.roomKey !== roomKey) return;
    const type = String(ev.type || '');

    if (type === 'message:new' && ev.message) {
      const newMsg = ev.message as NexusMessage;
      setMessages((prev) => (prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]));
      setTimeout(() => listEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
    } else if (type === 'message:edit') {
      const id = Number(ev.messageId);
      const content = String(ev.content || '');
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, content, isEdited: true } : m)));
    } else if (type === 'message:delete') {
      const id = Number(ev.messageId);
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, isDeleted: true, content: '', attachmentUrl: null } : m)),
      );
    } else if (type === 'message:pin') {
      const id = Number(ev.messageId);
      const isPinned = Boolean(ev.isPinned);
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, isPinned } : m)));
    } else if (type === 'message:react') {
      const id = Number(ev.messageId);
      const reactions = (ev.reactions as NexusMessage['reactions']) || [];
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, reactions } : m)));
    } else if (type === 'poll:update') {
      const id = Number(ev.messageId);
      const poll = ev.poll as NexusMessage['poll'];
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, poll } : m)));
    } else if (type === 'typing:start') {
      const uid = Number(ev.userId);
      if (uid === currentUser.id) return;
      setTypingUsers((prev) => ({ ...prev, [uid]: String(ev.displayName || 'Alguém') }));
    } else if (type === 'typing:stop') {
      const uid = Number(ev.userId);
      setTypingUsers((prev) => {
        const copy = { ...prev };
        delete copy[uid];
        return copy;
      });
    }
  }, [incomingWsEvent, roomKey, currentUser.id]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [messages.length, loading]);

  const pinnedMessages = useMemo(() => messages.filter((m) => m.isPinned && !m.isDeleted), [messages]);

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!roomKey) return;
    sendWs({ type: 'typing:start', roomKey });
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      sendWs({ type: 'typing:stop', roomKey });
    }, 1800);
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;
    setSending(true);
    if (!editingMsg && content.startsWith('/')) {
      const [cmd, ...restParts] = content.split(/\s+/);
      const rest = restParts.join(' ').trim();
      if (cmd === '/ajuda') {
        onToast('Comandos: /enquete Pergunta | A | B · /moeda · /dado [N] · /chamar');
        setDraft('');
        setSending(false);
        return;
      }
      if (cmd === '/chamar') {
        setDraft('');
        setSending(false);
        onStartCall('video');
        return;
      }
      if (cmd === '/moeda') {
        const result = Math.random() < 0.5 ? 'Cara' : 'Coroa';
        await authFetch('/api/messages', {
          method: 'POST',
          body: JSON.stringify({
            channelId: channelId ?? null,
            conversationId: conversationId ?? null,
            content: `🪙 Resultado da moeda: ${result}`,
          }),
        });
        setDraft('');
        setSending(false);
        return;
      }
      if (cmd === '/dado') {
        const sides = Math.max(2, Math.min(1000, Number(rest) || 6));
        const rolled = Math.floor(Math.random() * sides) + 1;
        await authFetch('/api/messages', {
          method: 'POST',
          body: JSON.stringify({
            channelId: channelId ?? null,
            conversationId: conversationId ?? null,
            content: `🎲 Rolou d${sides}: ${rolled}`,
          }),
        });
        setDraft('');
        setSending(false);
        return;
      }
      if (cmd === '/enquete') {
        const pieces = rest.split('|').map((p) => p.trim()).filter(Boolean);
        if (pieces.length < 3) {
          onToast('Use: /enquete Pergunta | Opção 1 | Opção 2');
          setSending(false);
          return;
        }
        await authFetch('/api/messages', {
          method: 'POST',
          body: JSON.stringify({
            channelId: channelId ?? null,
            conversationId: conversationId ?? null,
            content: '',
            poll: { question: pieces[0], options: pieces.slice(1, 6) },
          }),
        });
        setDraft('');
        setSending(false);
        return;
      }
    }
    try {
      if (editingMsg) {
        const res = await authFetch(`/api/messages/${editingMsg.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ content }),
        });
        if (!res.ok) throw new Error();
        setEditingMsg(null);
      } else {
        const res = await authFetch('/api/messages', {
          method: 'POST',
          body: JSON.stringify({
            channelId: channelId ?? null,
            conversationId: conversationId ?? null,
            content,
            replyToId: replyTo?.id ?? null,
          }),
        });
        if (!res.ok) throw new Error();
        setReplyTo(null);
      }
      setDraft('');
      sendWs({ type: 'typing:stop', roomKey });
    } catch {
      onToast('Erro ao enviar mensagem.');
    } finally {
      setSending(false);
    }
  };

  const sendSticker = async (label: string) => {
    setEmojiPickerOpen(false);
    await authFetch('/api/messages', {
      method: 'POST',
      body: JSON.stringify({
        channelId: channelId ?? null,
        conversationId: conversationId ?? null,
        content: label,
      }),
    });
  };

  const handleFileUpload = async (file: File) => {
    if (file.size > 100 * 1024 * 1024) {
      onToast('Limite técnico de 100 MB por arquivo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result || '');
        const upRes = await authFetch('/api/uploads', {
          method: 'POST',
          body: JSON.stringify({ dataUrl, fileName: file.name }),
        });
        if (!upRes.ok) {
          const err = (await upRes.json()) as { error?: string };
          onToast(err.error || 'Falha no envio do arquivo.');
          return;
        }
        const uploaded = (await upRes.json()) as { url: string; attachmentType: string; fileName: string };
        await authFetch('/api/messages', {
          method: 'POST',
          body: JSON.stringify({
            channelId: channelId ?? null,
            conversationId: conversationId ?? null,
            content: draft.trim(),
            attachmentUrl: uploaded.url,
            attachmentType: uploaded.attachmentType,
            attachmentName: uploaded.fileName,
            replyToId: replyTo?.id ?? null,
          }),
        });
        setDraft('');
        setReplyTo(null);
      } catch {
        onToast('Erro ao enviar anexo.');
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleVoiceRecording = async () => {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      if (recTimerRef.current) {
        window.clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        for (const t of stream.getTracks()) t.stop();
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const file = new File([blob], `audio-${Date.now()}.webm`, { type: blob.type });
        void handleFileUpload(file);
        setRecSeconds(0);
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      setRecSeconds(0);
      recTimerRef.current = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch {
      onToast('Permissão de microfone necessária para gravar áudio.');
    }
  };

  const handleReact = async (messageId: number, emoji: string) => {
    setEmojiMenuFor(null);
    await authFetch(`/api/messages/${messageId}/react`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    });
  };

  const handlePin = async (messageId: number) => {
    await authFetch(`/api/messages/${messageId}/pin`, { method: 'POST' });
  };

  const handleDelete = async (messageId: number) => {
    await authFetch(`/api/messages/${messageId}`, { method: 'DELETE' });
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || opts.length < 2) {
      onToast('Adicione uma pergunta e ao menos 2 opções.');
      return;
    }
    await authFetch('/api/messages', {
      method: 'POST',
      body: JSON.stringify({
        channelId: channelId ?? null,
        conversationId: conversationId ?? null,
        content: '',
        poll: { question: pollQuestion.trim(), options: opts },
      }),
    });
    setPollModalOpen(false);
    setPollQuestion('');
    setPollOptions(['Sim', 'Não']);
  };

  const handleVote = async (pollId: number, idx: number) => {
    await authFetch(`/api/polls/${pollId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionIndex: idx }),
    });
  };

  const handleForwardTo = async (convId: number) => {
    if (!forwardMsg) return;
    await authFetch('/api/messages', {
      method: 'POST',
      body: JSON.stringify({
        conversationId: convId,
        content: forwardMsg.content || `[Anexo: ${forwardMsg.attachmentName || 'arquivo'}]`,
        attachmentUrl: forwardMsg.attachmentUrl,
        attachmentType: forwardMsg.attachmentType,
        attachmentName: forwardMsg.attachmentName,
      }),
    });
    setForwardMsg(null);
    onToast('Mensagem encaminhada.');
  };

  const typingList = Object.values(typingUsers);

  return (
    <div className="flex h-full flex-col bg-[#0B0E14]">
      {/* Chat Header */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] bg-[#121722]/90 px-3 sm:px-5 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Voltar"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-300 hover:bg-white/[0.06]"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div className="min-w-0">
            <h2 className="truncate font-display text-[15px] font-semibold text-white">{title}</h2>
            {subtitle && <p className="truncate text-xs text-slate-400">{subtitle}</p>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onStartCall('voice')}
            title="Chamada de voz"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 hover:bg-white/[0.07] hover:text-white"
          >
            <Phone className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => onStartCall('video')}
            title="Chamada de vídeo"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 hover:bg-white/[0.07] hover:text-white"
          >
            <Video className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => setWatchOpen((w) => !w)}
            title="Assistir juntos"
            className={`flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/[0.07] ${
              watchOpen ? 'text-[#4F7DF3]' : 'text-slate-300'
            }`}
          >
            <Tv className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => setShowPinned((p) => !p)}
            title="Mensagens fixadas"
            className={`flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/[0.07] ${
              showPinned ? 'text-[#4F7DF3]' : 'text-slate-300'
            }`}
          >
            <Pin className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => setSearchOpen((s) => !s)}
            title="Pesquisar na conversa"
            className={`flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/[0.07] ${
              searchOpen ? 'text-[#4F7DF3]' : 'text-slate-300'
            }`}
          >
            <Search className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>

      {/* Watch Together panel */}
      {watchOpen && roomKey && (
        <div className="border-b border-white/[0.07] bg-[#0B0E14] px-3 py-3 sm:px-5">
          <WatchTogetherPanel
            roomKey={roomKey}
            sendWs={sendWs}
            incomingWsEvent={incomingWsEvent}
            onClose={() => setWatchOpen(false)}
          />
        </div>
      )}

      {/* Search bar */}
      {searchOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadMessages(searchQuery);
          }}
          className="flex items-center gap-2 border-b border-white/[0.07] bg-[#121722] px-4 py-2"
        >
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pesquisar mensagens..."
            className="w-full bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                void loadMessages('');
              }}
              className="text-xs text-slate-400 hover:text-white whitespace-nowrap"
            >
              Limpar
            </button>
          )}
        </form>
      )}

      {/* Pinned messages panel */}
      {showPinned && (
        <div className="border-b border-white/[0.07] bg-[#121722] px-4 py-3 max-h-48 overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-300">
              Mensagens fixadas · {pinnedMessages.length}
            </span>
            <button type="button" onClick={() => setShowPinned(false)} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          {pinnedMessages.length === 0 ? (
            <p className="text-xs text-slate-500">Nenhuma mensagem fixada neste canal.</p>
          ) : (
            <div className="space-y-2">
              {pinnedMessages.map((pm) => (
                <div key={pm.id} className="rounded-xl bg-[#181F2D] px-3 py-2 text-xs">
                  <span className="font-semibold text-white">{pm.author.displayName}</span>
                  <p className="mt-0.5 text-slate-300 line-clamp-2">{pm.content || pm.attachmentName}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Messages feed */}
      <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-5 space-y-4">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Carregando histórico...</div>
        ) : messages.length === 0 ? (
          <div className="py-14 text-center">
            <p className="font-display text-base font-semibold text-white">Comece a conversa</p>
            <p className="mt-1 text-sm text-slate-400">
              Envie texto, fotos, vídeos, áudios, arquivos ou crie uma enquete.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.authorId === currentUser.id;
            const time = new Date(m.createdAt).toLocaleTimeString('pt-BR', {
              hour: '2-digit',
              minute: '2-digit',
            });
            return (
              <div key={m.id} className="group flex items-start gap-3">
                <Avatar
                  src={m.author.avatarUrl}
                  name={m.author.displayName}
                  accentColor={m.author.accentColor}
                  size="sm"
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-sm font-semibold text-white">{m.author.displayName}</span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">{time}</span>
                    {m.isPinned && <span className="text-[11px] text-[#4F7DF3]">Fixada</span>}
                    {m.isEdited && !m.isDeleted && <span className="text-[11px] text-slate-500">Editada</span>}
                    {isMine && !m.isDeleted && (
                      <Check className="h-3.5 w-3.5 text-[#4F7DF3] inline-block self-center" aria-label="Enviada" />
                    )}
                  </div>

                  {m.replyPreview && !m.isDeleted && (
                    <div className="mt-1 mb-1 rounded-lg bg-white/[0.04] px-2.5 py-1 text-xs text-slate-400 truncate max-w-md">
                      Respondendo a <span className="text-slate-200 font-medium">{m.replyPreview.authorName}</span>:{' '}
                      {m.replyPreview.content}
                    </div>
                  )}

                  {m.isDeleted ? (
                    <p className="mt-0.5 text-sm italic text-slate-500">Mensagem apagada.</p>
                  ) : (
                    <>
                      {m.content && (
                        <p className="mt-0.5 text-[14.5px] leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
                          {m.content}
                        </p>
                      )}

                      {m.attachmentUrl && m.attachmentType === 'image' && (
                        <img
                          src={m.attachmentUrl}
                          alt={m.attachmentName || 'Imagem enviada'}
                          referrerPolicy="no-referrer"
                          className="mt-2 max-h-72 rounded-2xl object-cover border border-white/[0.08]"
                        />
                      )}
                      {m.attachmentUrl && m.attachmentType === 'video' && (
                        <video
                          src={m.attachmentUrl}
                          controls
                          className="mt-2 max-h-72 rounded-2xl border border-white/[0.08] bg-black"
                        />
                      )}
                      {m.attachmentUrl && m.attachmentType === 'audio' && (
                        <div className="mt-2 max-w-xs rounded-2xl bg-[#181F2D] px-3 py-2">
                          <audio src={m.attachmentUrl} controls className="w-full h-9" />
                        </div>
                      )}
                      {m.attachmentUrl && m.attachmentType === 'file' && (
                        <a
                          href={m.attachmentUrl}
                          download={m.attachmentName || 'arquivo'}
                          className="mt-2 inline-flex items-center gap-2 rounded-xl bg-[#181F2D] px-3 py-2 text-xs text-[#7DA2FF] hover:bg-[#1e2738]"
                        >
                          <Paperclip className="h-3.5 w-3.5" />
                          <span className="truncate max-w-[220px]">{m.attachmentName || 'Baixar arquivo'}</span>
                        </a>
                      )}

                      {m.poll && (
                        <div className="mt-2 max-w-sm rounded-2xl bg-[#121722] border border-white/[0.08] p-3.5">
                          <p className="text-sm font-semibold text-white">{m.poll.question}</p>
                          <div className="mt-3 space-y-2">
                            {m.poll.options.map((opt, idx) => {
                              const voters = m.poll?.votes[String(idx)] || [];
                              const total = Object.values(m.poll?.votes || {}).reduce((acc, a) => acc + a.length, 0);
                              const pct = total > 0 ? Math.round((voters.length / total) * 100) : 0;
                              const voted = voters.includes(currentUser.id);
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => handleVote(m.poll!.id, idx)}
                                  className={`relative w-full overflow-hidden rounded-xl border px-3 py-2 text-left text-xs transition ${
                                    voted
                                      ? 'border-[#4F7DF3] text-white'
                                      : 'border-white/[0.08] text-slate-300 hover:border-white/20'
                                  }`}
                                >
                                  <div
                                    className="absolute inset-y-0 left-0 bg-[#4F7DF3]/20 transition-all"
                                    style={{ width: `${pct}%` }}
                                  />
                                  <div className="relative flex items-center justify-between gap-2">
                                    <span>{opt}</span>
                                    <span className="font-mono tabular-nums text-slate-300">{pct}%</span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {m.reactions.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {m.reactions.map((rx) => {
                            const active = rx.userIds.includes(currentUser.id);
                            return (
                              <button
                                key={rx.emoji}
                                type="button"
                                onClick={() => handleReact(m.id, rx.emoji)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs transition ${
                                  active
                                    ? 'border-[#4F7DF3] bg-[#4F7DF3]/15 text-white'
                                    : 'border-white/[0.08] bg-[#181F2D] text-slate-300 hover:border-white/20'
                                }`}
                              >
                                <span>{rx.emoji}</span>
                                <span className="font-mono tabular-nums text-[11px]">{rx.count}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}

                  {/* Quick hover/tap actions */}
                  {!m.isDeleted && (
                    <div className="mt-1 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => setEmojiMenuFor(emojiMenuFor === m.id ? null : m.id)}
                        className="rounded-lg px-2 py-1 text-[11px] text-slate-400 hover:bg-white/[0.06] hover:text-white"
                      >
                        Reagir
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReplyTo(m);
                          setEditingMsg(null);
                        }}
                        className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white"
                        title="Responder"
                      >
                        <Reply className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setForwardMsg(m)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white"
                        title="Encaminhar"
                      >
                        <Forward className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePin(m.id)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white"
                        title="Fixar"
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      {isMine && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsg(m);
                              setDraft(m.content);
                              setReplyTo(null);
                            }}
                            className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white"
                            title="Editar"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(m.id)}
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                            title="Apagar"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {emojiMenuFor === m.id && (
                    <div className="mt-1 inline-flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#181F2D] p-1">
                      {QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => handleReact(m.id, em)}
                          className="h-8 w-8 rounded-lg text-base hover:bg-white/[0.08]"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* Typing indicator */}
      {typingList.length > 0 && (
        <div className="px-4 py-1 text-xs text-slate-400">
          {typingList.join(', ')} {typingList.length === 1 ? 'está digitando...' : 'estão digitando...'}
        </div>
      )}

      {/* Reply / Edit Banner */}
      {(replyTo || editingMsg) && (
        <div className="flex items-center justify-between gap-2 border-t border-white/[0.07] bg-[#121722] px-4 py-2 text-xs text-slate-300">
          <span className="truncate">
            {editingMsg
              ? `Editando mensagem`
              : `Respondendo a ${replyTo?.author.displayName}: ${replyTo?.content || 'anexo'}`}
          </span>
          <button
            type="button"
            onClick={() => {
              setReplyTo(null);
              setEditingMsg(null);
              setDraft('');
            }}
            className="text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Emoji & Sticker picker */}
      {emojiPickerOpen && (
        <div className="border-t border-white/[0.07] bg-[#121722] px-4 py-3 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {STICKERS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => void sendSticker(st)}
                className="rounded-xl bg-[#181F2D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#4F7DF3]/25"
              >
                {st}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-8 gap-1">
            {EMOJI_GRID.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setDraft((d) => `${d}${em}`)}
                className="flex h-9 items-center justify-center rounded-lg text-lg hover:bg-white/[0.08]"
              >
                {em}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500">
            Comandos: /ajuda · /enquete Pergunta | A | B · /moeda · /dado 20 · /chamar
          </p>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className="shrink-0 border-t border-white/[0.07] bg-[#121722] px-3 py-2.5 sm:px-4 pb-safe"
      >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFileUpload(f);
            e.target.value = '';
          }}
        />
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Enviar foto, vídeo ou arquivo (até 100 MB)"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-white/[0.06] hover:text-white"
          >
            <Paperclip className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setEmojiPickerOpen((o) => !o)}
            title="Emojis, figurinhas e comandos"
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-white/[0.06] ${
              emojiPickerOpen ? 'text-[#4F7DF3]' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Smile className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setPollModalOpen(true)}
            title="Criar enquete"
            className="hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-white/[0.06] hover:text-white"
          >
            <BarChart2 className="h-5 w-5" />
          </button>
          <input
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value)}
            placeholder={
              recording ? `Gravando áudio (${recSeconds}s)...` : 'Mensagem ou /ajuda para comandos...'
            }
            disabled={recording}
            className="h-11 min-w-0 flex-1 rounded-xl bg-[#181F2D] px-3.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#4F7DF3]/50"
          />
          <button
            type="button"
            onClick={toggleVoiceRecording}
            title={recording ? 'Parar e enviar áudio' : 'Gravar mensagem de voz'}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${
              recording
                ? 'bg-rose-500 text-white'
                : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            {recording ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
          </button>
          <button
            type="submit"
            disabled={!draft.trim() || sending || recording}
            aria-label="Enviar"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#4F7DF3] text-white hover:bg-[#3f6de3] disabled:opacity-40"
          >
            <Send className="h-[18px] w-[18px]" />
          </button>
        </div>
      </form>

      {/* Poll Modal */}
      {pollModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreatePoll}
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#121722] border border-white/[0.08] p-5"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-semibold text-white">Nova enquete</h3>
              <button type="button" onClick={() => setPollModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Pergunta da enquete"
              className="w-full rounded-xl bg-[#181F2D] px-3.5 py-3 text-sm text-white placeholder-slate-500"
            />
            <div className="mt-3 space-y-2">
              {pollOptions.map((opt, idx) => (
                <input
                  key={idx}
                  value={opt}
                  onChange={(e) => {
                    const copy = [...pollOptions];
                    copy[idx] = e.target.value;
                    setPollOptions(copy);
                  }}
                  placeholder={`Opção ${idx + 1}`}
                  className="w-full rounded-xl bg-[#181F2D] px-3.5 py-2.5 text-sm text-white placeholder-slate-500"
                />
              ))}
            </div>
            {pollOptions.length < 5 && (
              <button
                type="button"
                onClick={() => setPollOptions([...pollOptions, ''])}
                className="mt-2 text-xs font-medium text-[#7DA2FF] hover:underline"
              >
                + Adicionar opção
              </button>
            )}
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setPollModalOpen(false)}
                className="h-11 flex-1 rounded-xl bg-[#181F2D] text-sm font-medium text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="h-11 flex-1 rounded-xl bg-[#4F7DF3] text-sm font-semibold text-white"
              >
                Publicar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Forward Modal */}
      {forwardMsg && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#121722] border border-white/[0.08] p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-base font-semibold text-white">Encaminhar para</h3>
              <button type="button" onClick={() => setForwardMsg(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            {conversations.length === 0 ? (
              <p className="text-sm text-slate-400 py-4">Você ainda não possui conversas diretas abertas.</p>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {conversations.map((c) => {
                  const other = c.members.find((m) => m.id !== currentUser.id);
                  const label = c.isGroup ? c.name : other?.displayName || 'Conversa';
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleForwardTo(c.id)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-slate-200 hover:bg-white/[0.06]"
                    >
                      <Avatar src={other?.avatarUrl} name={label} size="xs" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
