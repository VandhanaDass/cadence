import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Gift,
  MessageSquare,
  Send,
  Sparkles,
} from 'lucide-react';
import { REACTION_PRESETS } from '@/services/socialService';
import type {
  ChatMessage,
  LiveReaction,
  PlayerTrack,
  RoomDedication,
  RoomMemberDetail,
} from '@/types';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';
import { Avatar } from '../ui/Avatar';

interface ChatPanelProps {
  roomLabel?: string;
  messages?: ChatMessage[];
  reactions?: LiveReaction[];
  dedications?: RoomDedication[];
  loadingMessages?: boolean;
  socialError?: string | null;
  currentUserId?: string | null;
  currentUserName?: string;
  members?: RoomMemberDetail[];
  catalog?: PlayerTrack[];
  activeTrackId?: string | null;
  onSendMessage?: (text: string) => Promise<void>;
  onSendReaction?: (emoji: string, trackId?: string | null) => Promise<void>;
  onSendDedication?: (toUserId: string | null, trackId: string, note: string) => Promise<void>;
  onClearError?: () => void;
  previewOnly?: boolean;
}

function formatClockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ChatPanel({
  roomLabel = 'Room Chat',
  messages = [],
  reactions = [],
  dedications = [],
  loadingMessages = false,
  socialError = null,
  currentUserId = null,
  currentUserName = 'Listener',
  members = [],
  catalog = [],
  activeTrackId = null,
  onSendMessage,
  onSendReaction,
  onSendDedication,
  onClearError,
  previewOnly = false,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'dedicate'>('chat');

  // Dedication form state
  const [dedTrackId, setDedTrackId] = useState(catalog[0]?.id ?? '');
  const [dedRecipientId, setDedRecipientId] = useState<string>('');
  const [dedNote, setDedNote] = useState('');
  const [dedSending, setDedSending] = useState(false);
  const [dedSuccess, setDedSuccess] = useState<string | null>(null);

  // Auto-scroll & unread counter
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isAtBottomRef = useRef(true);
  const prevMsgCountRef = useRef(messages.length);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!dedTrackId && catalog[0]?.id) {
      setDedTrackId(catalog[0].id);
    }
  }, [catalog, dedTrackId]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    if (messages.length > prevMsgCountRef.current) {
      if (isAtBottomRef.current) {
        if (typeof el.scrollTo === 'function') {
          el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
        } else {
          el.scrollTop = el.scrollHeight;
        }
        setUnreadCount(0);
      } else {
        setUnreadCount((c) => c + (messages.length - prevMsgCountRef.current));
      }
    }
    prevMsgCountRef.current = messages.length;
  }, [messages]);

  function handleScroll() {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distanceFromBottom < 48;
    isAtBottomRef.current = atBottom;
    if (atBottom && unreadCount > 0) {
      setUnreadCount(0);
    }
  }

  function scrollToBottom() {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    } else {
      el.scrollTop = el.scrollHeight;
    }
    isAtBottomRef.current = true;
    setUnreadCount(0);
  }

  async function handleSubmitMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!onSendMessage || !draft.trim() || sending) return;
    setSending(true);
    try {
      await onSendMessage(draft);
      setDraft('');
      scrollToBottom();
    } finally {
      setSending(false);
    }
  }

  async function handleSubmitDedication(e: React.FormEvent) {
    e.preventDefault();
    if (!onSendDedication || !dedTrackId || dedSending) return;
    setDedSending(true);
    setDedSuccess(null);
    try {
      await onSendDedication(dedRecipientId || null, dedTrackId, dedNote);
      setDedNote('');
      setDedSuccess('Song dedication sent to the room!');
      setTimeout(() => setDedSuccess(null), 2500);
    } finally {
      setDedSending(false);
    }
  }

  const selfId = currentUserId ?? `demo-${currentUserName}`;

  return (
    <section
      aria-label={roomLabel}
      className="glass-panel flex h-full max-h-[680px] flex-col rounded-3xl p-4 sm:p-5"
    >
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-violet-300" />
          <h2 className="font-display text-sm font-bold text-white">{roomLabel}</h2>
        </div>

        {!previewOnly ? (
          <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.03] p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                activeTab === 'chat'
                  ? 'bg-violet-600/35 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Chat {unreadCount > 0 ? `(${unreadCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dedicate')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                activeTab === 'dedicate'
                  ? 'bg-violet-600/35 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Gift className="h-3 w-3 text-fuchsia-300" />
              Dedicate ({dedications.length})
            </button>
          </div>
        ) : (
          <Badge variant="cyan">Preview</Badge>
        )}
      </div>

      {/* Temporary Live Reactions Banner */}
      {reactions.length > 0 && (
        <div
          aria-live="polite"
          className="mt-2.5 flex flex-wrap gap-1.5 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-2"
        >
          {reactions.map((rx) => (
            <span
              key={rx.id}
              className="inline-flex items-center gap-1 rounded-full border border-violet-400/25 bg-violet-500/15 px-2.5 py-0.5 text-[11px] text-white animate-pulse"
            >
              <span>{rx.emoji}</span>
              <span className="font-medium text-violet-200">{rx.senderName}</span>
            </span>
          ))}
        </div>
      )}

      {socialError && (
        <div
          role="alert"
          className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-950/25 px-3 py-2 text-[11px] text-rose-100"
        >
          <span className="flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
            {socialError}
          </span>
          {onClearError && (
            <button
              type="button"
              onClick={onClearError}
              className="text-rose-200 hover:text-white cursor-pointer"
            >
              &times;
            </button>
          )}
        </div>
      )}

      {previewOnly ? (
        <div className="flex flex-1 items-center justify-center py-10 text-center text-xs text-slate-400">
          Watch Party chat connects in Prompt 11.
        </div>
      ) : activeTab === 'dedicate' ? (
        <div className="flex-1 space-y-4 overflow-y-auto py-4">
          {/* Dedication Composer */}
          <form
            onSubmit={handleSubmitDedication}
            className="rounded-2xl border border-white/10 bg-[#080c19]/80 p-3.5 space-y-3"
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Sparkles className="h-3.5 w-3.5 text-fuchsia-300" />
              Dedicate a Song
            </p>

            {dedSuccess && (
              <p className="rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-[11px] text-emerald-200">
                {dedSuccess}
              </p>
            )}

            <div>
              <label htmlFor="ded-track" className="block text-[11px] text-slate-400">
                Track
              </label>
              <select
                id="ded-track"
                value={dedTrackId}
                onChange={(e) => setDedTrackId(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-white/10 bg-[#0b1022] px-2.5 text-xs text-white focus:outline-none"
              >
                {catalog.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} — {t.artist}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ded-recipient" className="block text-[11px] text-slate-400">
                Recipient
              </label>
              <select
                id="ded-recipient"
                value={dedRecipientId}
                onChange={(e) => setDedRecipientId(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-white/10 bg-[#0b1022] px-2.5 text-xs text-white focus:outline-none"
              >
                <option value="">Everyone in room</option>
                {members
                  .filter((m) => m.userId !== selfId)
                  .map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.displayName} (@{m.username})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label htmlFor="ded-note" className="block text-[11px] text-slate-400">
                Note (optional)
              </label>
              <input
                id="ded-note"
                type="text"
                maxLength={300}
                value={dedNote}
                onChange={(e) => setDedNote(e.target.value)}
                placeholder="Write a quick dedication..."
                className="mt-1 h-9 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none"
              />
            </div>

            <Button type="submit" variant="primary" size="sm" className="w-full" disabled={dedSending}>
              <Gift className="h-3.5 w-3.5" />
              {dedSending ? 'Sending...' : 'Send Dedication'}
            </Button>
          </form>

          {/* Received Dedications */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Room Dedications
            </p>
            {dedications.length === 0 ? (
              <p className="text-xs text-slate-500">No song dedications yet.</p>
            ) : (
              dedications.map((d) => (
                <div
                  key={d.id}
                  className="rounded-2xl border border-fuchsia-400/25 bg-gradient-to-br from-fuchsia-500/10 to-violet-600/10 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-fuchsia-200">
                      {d.fromName} &rarr; {d.toName}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {formatClockTime(d.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-white">
                    🎵 {d.trackTitle} <span className="font-normal text-slate-400">by {d.trackArtist}</span>
                  </p>
                  {d.note && <p className="text-xs text-slate-300 italic">&ldquo;{d.note}&rdquo;</p>}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Latest Dedication Pin if present */}
          {dedications[0] && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-2xl border border-fuchsia-400/25 bg-fuchsia-500/10 px-3 py-2 text-[11px]">
              <span className="truncate text-fuchsia-100">
                <strong className="text-white">{dedications[0].fromName}</strong> dedicated{' '}
                <strong>{dedications[0].trackTitle}</strong> to {dedications[0].toName}
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('dedicate')}
                className="shrink-0 font-semibold text-fuchsia-200 hover:text-white cursor-pointer"
              >
                View
              </button>
            </div>
          )}

          {/* Message Feed */}
          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            className="relative flex-1 space-y-3 overflow-y-auto py-4 pr-1"
          >
            {loadingMessages ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-12 w-3/4 rounded-2xl bg-white/[0.06]" />
                <div className="ml-auto h-12 w-2/3 rounded-2xl bg-violet-500/15" />
                <div className="h-12 w-4/5 rounded-2xl bg-white/[0.06]" />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                <p className="text-xs font-semibold text-slate-300">No messages yet</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Say hello or drop a reaction while listening together!
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                if (msg.type === 'system') {
                  return (
                    <div
                      key={msg.id}
                      className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-1.5 text-center text-[11px] text-slate-400"
                    >
                      {msg.content}{' '}
                      <span className="font-mono text-[10px] text-slate-500">
                        {formatClockTime(msg.createdAt)}
                      </span>
                    </div>
                  );
                }

                const isOwn = msg.userId === selfId;
                const initials = msg.senderName
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();

                return (
                  <div
                    key={msg.id}
                    className={`flex items-end gap-2 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}
                  >
                    {!isOwn && <Avatar initials={initials || 'US'} size="sm" />}
                    <div
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 ${
                        isOwn
                          ? 'rounded-br-sm bg-gradient-to-br from-violet-600/80 to-indigo-600/80 text-white'
                          : 'rounded-bl-sm border border-white/[0.08] bg-[#0a0f21]/90 text-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span
                          className={`text-[11px] font-semibold ${
                            isOwn ? 'text-violet-100' : 'text-violet-300'
                          }`}
                        >
                          {isOwn ? 'You' : msg.senderName}
                        </span>
                        <span className="font-mono text-[10px] opacity-65">
                          {formatClockTime(msg.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 break-words text-xs leading-relaxed">{msg.content}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={scrollToBottom}
              className="mb-2 inline-flex items-center justify-center gap-1 self-center rounded-full border border-violet-400/40 bg-violet-600/30 px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
            >
              <ArrowDown className="h-3 w-3" />
              {unreadCount} new {unreadCount === 1 ? 'message' : 'messages'}
            </button>
          )}

          {/* Quick Reactions Bar */}
          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-3 pb-2.5">
            {REACTION_PRESETS.map((rx) => (
              <button
                key={rx.emoji}
                type="button"
                onClick={() => void onSendReaction?.(rx.emoji, activeTrackId)}
                aria-label={`React ${rx.label}`}
                title={rx.label}
                className="flex h-8 items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-2 text-xs transition hover:scale-105 hover:bg-white/10 cursor-pointer"
              >
                <span>{rx.emoji}</span>
                <span className="hidden sm:inline text-[10px] text-slate-300">{rx.label}</span>
              </button>
            ))}
          </div>

          {/* Message Input */}
          <form onSubmit={handleSubmitMessage} className="flex items-center gap-2">
            <input
              type="text"
              maxLength={1000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Send a message to the room..."
              aria-label="Room chat message"
              className="h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400/50 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              aria-label="Send message"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white transition hover:brightness-110 disabled:opacity-40 cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </>
      )}
    </section>
  );
}
