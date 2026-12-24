import { useId, useRef, useState, type FormEvent } from 'react';
import { MessageCircle } from 'lucide-react';
import { caminho } from '../../../copy/corrida/caminho';
import { useAsync } from '../../../lib/useAsync';
import { usePolling } from '../../../lib/usePolling';
import { safety } from '../../../services/rideSafety';
import Button from '../../ui/Button';
import { simpleInput, simpleLabel } from '../../ui/classes';

type ChatTexts = Record<'outroDisse' | 'fecharMensagens' | 'mensagem' | 'voceDisse' | 'escreva' | 'mensagemFalhou' | 'enviando' | 'enviar', string>;

/** Messages of the two people of a ride, on the chat that already exists. The last one from the other always shows. */
export default function RideChat({ leg, texts: t = { ...caminho, outroDisse: caminho.motoristaDisse } }: { leg: string; texts?: ChatTexts }) {
  const id = useId();
  const chat = useAsync(() => safety.communication(leg), leg);
  usePolling(() => { if (!chat.loading) chat.reload(); });
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const running = useRef(false);
  // The same text sent again after a lost answer keeps its key, so the driver reads it once
  const sent = useRef({ text: '', key: '' });
  const messages = chat.data?.messages ?? [];
  const last = messages.filter(message => !message.mine).at(-1);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body || running.current) return;
    running.current = true;
    setBusy(true);
    setFailed(false);
    if (sent.current.text !== body) sent.current = { text: body, key: crypto.randomUUID() };
    try {
      await safety.send(leg, body, sent.current.key);
      sent.current = { text: '', key: '' };
      setText('');
      chat.reload();
    } catch {
      setFailed(true);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return <div className="space-y-3">
    <div aria-live="polite">{!open && last && <p className="rounded-xl bg-gray-50 p-3 break-words"><strong>{t.outroDisse}</strong> {last.text}</p>}</div>
    <Button type="button" variant="simpleSecondary" aria-expanded={open} onClick={() => setOpen(!open)}>
      <MessageCircle size={20} aria-hidden="true" /> {open ? t.fecharMensagens : t.mensagem}
    </Button>
    {open && <form onSubmit={event => void send(event)} className="space-y-3">
      {messages.length > 0 && <ul aria-live="polite" className="space-y-2">
        {messages.map(message => <li key={message.id} className="rounded-xl bg-gray-50 p-3 break-words">
          <strong>{message.mine ? t.voceDisse : t.outroDisse}</strong> {message.text}
        </li>)}
      </ul>}
      <label htmlFor={id} className={simpleLabel}>{t.escreva}</label>
      <input id={id} className={simpleInput} maxLength={400} autoComplete="off" value={text} onChange={event => setText(event.target.value)} />
      {failed && <p role="alert">{t.mensagemFalhou}</p>}
      <Button type="submit" variant="simple" disabled={busy}>{busy ? t.enviando : t.enviar}</Button>
    </form>}
  </div>;
}
