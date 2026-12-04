import { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import type { ReactNode } from 'react';
import type { RoomView } from './client/online';
import { PlayerAvatar } from './PlayerAvatar';
import { tokenColors, tokens } from './game/tokens';

type Props = { room: RoomView; send: (message: string) => Promise<boolean>; controls?: ReactNode; canChat?: boolean; compact?: boolean; active?: boolean };

export function RoomChat({ room, send, controls, canChat = true, compact = false, active = true }: Props) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const latestMessage = room.chat.at(-1)?.id;
  const colors = tokenColors(room.seats);
  useEffect(() => { const list = end.current?.parentElement; if (active && list) list.scrollTop = list.scrollHeight; }, [latestMessage, active]);
  return <section className="panel chat-panel" aria-label="Room chat">
    {!compact && <div className="chat-heading"><h2>Chat</h2>{controls}</div>}
    <div className="chat-messages" role="log">{room.chat.length === 0 ? <p className="muted">No messages yet.</p> : room.chat.map((message) => (
      <div className={`chat-message${message.seatId === room.yourSeatId ? ' mine' : ''}`} key={message.id}>
        <PlayerAvatar color={colors.get(message.seatId) ?? tokens[0].color} />
        <div className="chat-bubble"><strong>{message.name}</strong><p>{message.text}</p></div>
      </div>
    ))}<div ref={end} /></div>
    {canChat ? <form className="chat-compose" onSubmit={async (event) => { event.preventDefault(); const message = text.trim(); if (!message || sending) return; setSending(true); if (await send(message)) setText(''); setSending(false); }}>
      <label className="sr-only" htmlFor="chat-message">Message</label><input id="chat-message" maxLength={300} value={text} onChange={(event) => setText(event.target.value)} placeholder="Message…" /><button type="submit" aria-label="Send message" disabled={!text.trim() || sending}><Send size={18} /></button>
    </form> : <p className="chat-locked">Choose a token to chat.</p>}
  </section>;
}
