import { useState, type FormEvent } from 'react';
import { Flag, LockKeyhole, Send } from 'lucide-react';

export interface CommunityMessage {
  id: string;
  author: string;
  role: string;
  body: string;
  timeLabel: string;
  isMine?: boolean;
}

export interface CommunityChatPanelProps {
  messages: readonly CommunityMessage[];
  verified: boolean;
  sending?: boolean;
  cooldownLabel?: string;
  onSend?: (message: string) => void;
  onReport?: (messageId: string) => void;
}

export function CommunityChatPanel({
  messages,
  verified,
  sending = false,
  cooldownLabel,
  onSend,
  onReport,
}: CommunityChatPanelProps) {
  const [draft, setDraft] = useState('');

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || message.length > 280 || !verified || !onSend) return;
    onSend(message);
    setDraft('');
  }

  return (
    <section className="ah-community-chat" aria-labelledby="community-chat-title">
      <header>
        <div>
          <small>All five city sessions</small>
          <h2 id="community-chat-title">Global community channel</h2>
        </div>
        <span className={verified ? 'is-open' : ''}>
          {verified ? 'Verified access' : 'Account gated'}
        </span>
      </header>
      <ol aria-live="polite">
        {messages.length ? (
          messages.map(message => (
            <li className={message.isMine ? 'is-mine' : ''} key={message.id}>
              <div>
                <strong>{message.author}</strong>
                <small>{message.role} · {message.timeLabel}</small>
              </div>
              <p>{message.body}</p>
              {message.isMine ? null : (
                <button
                  type="button"
                  onClick={() => onReport?.(message.id)}
                  aria-label={`Report message from ${message.author}`}
                >
                  <Flag size={13} /> Report
                </button>
              )}
            </li>
          ))
        ) : (
          <li className="is-empty">No dispatches yet. The first useful message sets the tone.</li>
        )}
      </ol>
      <form onSubmit={handleSubmit}>
        <label htmlFor="community-message">Dispatch to the city</label>
        <textarea
          id="community-message"
          maxLength={280}
          rows={3}
          value={draft}
          disabled={!verified || sending}
          placeholder={verified ? 'Share a useful city update…' : 'Verify your account and complete your profile to chat.'}
          onChange={event => setDraft(event.target.value)}
        />
        <div>
          <span>{cooldownLabel ?? `${draft.length} / 280`}</span>
          {verified ? (
            <button type="submit" disabled={!draft.trim() || sending || !onSend}>
              <Send size={14} /> {sending ? 'Sending…' : 'Send'}
            </button>
          ) : (
            <a href="/login?next=/lobby"><LockKeyhole size={14} /> Sign in to unlock</a>
          )}
        </div>
      </form>
    </section>
  );
}
