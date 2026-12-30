import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { LocateFixed, MapPinned, Search } from 'lucide-react';
import type { RideAddressFlags } from '../../config/features';
import { busca as t } from '../../copy/endereco/busca';
import { toAppError } from '../../lib/errors';
import { locate, LOCATION_MESSAGES } from '../../platform/geolocation';
import { addressLine, hasNumber, houseNumbers, searchAddresses, splitNumber, type AddressPoint } from '../../services/addressSearch';
import { listMyRidePlaces, type SavedPlace } from '../../services/rideLocalMap';
import Button from '../ui/Button';
import { pointHere } from './pointHere';
import FieldError from '../FieldError';
import { simpleInput, simpleLabel } from '../ui/classes';

// One field that understands an address as a lay person writes it (plan CP-02). Local suggestions come from the
// street index bundled with the app (no network); the provider is asked through the server only where the
// switches of decision 18 allow: after a 400 ms pause with `autosearch`, otherwise on the "Buscar" tap, and
// without an account only with `guest`. Coordinates are never shown. Imports nothing from pages/.

interface Props {
  label: string;
  value: AddressPoint | null;
  initialText?: string;
  /** Ranks nearer places first: the other end of the trip, when known. */
  near?: { lat: number; lng: number } | null;
  signedIn: boolean;
  flags: RideAddressFlags;
  /** Puts the focus in the field when it appears. */
  autoFocus?: boolean;
  /** Which helpers show under the field: position and map, only the map, or none (the other field is in use). */
  tools?: 'all' | 'map' | 'none';
  /** The person moved to this field. */
  onActivate?(): void;
  onChange(point: AddressPoint | null): void;
  onText?(text: string): void;
  /** Opens the map to place a pin; the caller turns the pin into an address. */
  onMap?(): void;
  /** For a visitor: sign in to search more addresses. */
  onLogin?(): void;
}

interface Option {
  key: string;
  point: AddressPoint;
  prefix?: string;
}

const MAX_SEARCHES = 5;
/** How long the field waits for the next letter before it says that nothing was found. */
const QUIET_MS = 700;
const optionId = (base: string, index: number) => `${base}-op-${index}`;

export default function AddressSearch({ label, value, initialText = '', near, signedIn, flags, autoFocus, tools = 'all', onActivate, onChange, onText, onMap, onLogin }: Props) {
  const base = useId().replace(/:/g, '');
  const inputId = base + '-campo';
  const messageId = base + '-aviso';
  const [text, setText] = useState(initialText);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [local, setLocal] = useState<AddressPoint[]>([]);
  const [remote, setRemote] = useState<{ text: string; places: AddressPoint[] } | null>(null);
  const [saved, setSaved] = useState<SavedPlace[] | null>(null);
  /** The text the list of the app has nothing for; `failed` when the list itself did not arrive. */
  const [nothing, setNothing] = useState<{ text: string; failed: boolean } | null>(null);
  const [busy, setBusy] = useState<'search' | 'position' | 'number' | null>(null);
  const [message, setMessage] = useState<{ text: string; login?: boolean } | null>(null);
  const [pending, setPending] = useState<AddressPoint | null>(null);
  const [number, setNumber] = useState('');
  const [noNumber, setNoNumber] = useState(false);
  const [searched, setSearched] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const server = signedIn || flags.guest;
  const query = text.trim();
  /** A late position or number is for nobody once this field left the screen. */
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  useEffect(() => { if (autoFocus) input.current?.focus(); }, [autoFocus]);

  // Local suggestions, from the third letter.
  const lat = near?.lat;
  const lng = near?.lng;
  useEffect(() => {
    if (query.length < 3) return;
    let current = true;
    let quiet = 0;
    const found = (rows: AddressPoint[], failed: boolean) => {
      if (!current) return;
      setLocal(rows);
      if (!rows.length) quiet = window.setTimeout(() => setNothing({ text: query, failed }), QUIET_MS);
    };
    const timer = window.setTimeout(() => {
      void import('../../lib/rideStreetIndex')
        .then(({ searchLocalStreets }) => searchLocalStreets(query, lat !== undefined && lng !== undefined ? { lat, lng } : null))
        .then(rows => found(rows, false), () => found([], true));
    }, 150);
    return () => { current = false; window.clearTimeout(timer); window.clearTimeout(quiet); };
  }, [query, lat, lng]);

  const ask = async (words: string) => {
    if (!server || searched >= MAX_SEARCHES || Array.from(words).length < 3) return;
    setSearched(count => count + 1);
    setBusy('search');
    setMessage(null);
    try {
      const found = await searchAddresses(words, near);
      if (found.capped) setMessage({ text: t.limiteHoje, login: true });
      else if (!found.places.length) setMessage({ text: t.nada });
      setRemote({ text: words, places: found.places });
      setOpen(true);
    } catch (error) {
      const code = toAppError(error).code;
      setMessage(code === 'rate_limited' ? { text: signedIn ? t.muitas : t.limiteHoje, login: !signedIn }
        : code === 'not_authenticated' ? { text: t.limiteHoje, login: true }
        : { text: t.falhou });
    } finally {
      setBusy(null);
    }
  };

  // With `autosearch`, the provider is asked after a 400 ms pause, at most 5 times per address.
  useEffect(() => {
    if (!flags.autosearch || !server || value || query.length < 3 || remote?.text === query) return;
    const timer = window.setTimeout(() => void ask(query), 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flags.autosearch, server, value, query]);

  const loadSaved = () => {
    if (!signedIn || saved) return;
    setSaved([]);
    listMyRidePlaces().then(setSaved, () => setSaved([]));
  };

  const tagged = (tag: 'casa' | 'trabalho') => saved?.find(place => place.tag === tag);
  const fromSaved = (place: SavedPlace): AddressPoint => ({ label: place.point.label, context: '', lat: place.point.lat, lng: place.point.lng });
  const options: Option[] = query.length < 3
    ? [
        ...(['casa', 'trabalho'] as const).flatMap(tag => {
          const place = tagged(tag);
          return place ? [{ key: 'tag:' + tag, point: fromSaved(place), prefix: tag === 'casa' ? t.casa : t.trabalho }] : [];
        }),
        ...(saved ?? []).filter(place => !place.tag).slice(0, 4)
          .map(place => ({ key: 'saved:' + place.id, point: fromSaved(place), prefix: place.kind === 'recent' ? t.recente : undefined })),
      ]
    : [
        ...(remote?.text === query ? remote.places : []).map((point, index) => ({ key: `remote:${index}:${point.label}`, point })),
        ...local.map((point, index) => ({ key: `local:${index}:${point.label}`, point, prefix: t.locais })),
      ].slice(0, 8);
  const listOpen = open && !value && !pending && options.length > 0;
  /** With `autosearch` the network still answers for this text: only then is it known that there is nothing. */
  const waiting = busy === 'search' || (flags.autosearch && server && remote?.text !== query && searched < MAX_SEARCHES);
  const unknown = nothing?.text === query && query.length >= 3 && !options.length && !waiting && !message ? nothing : null;

  const pick = (point: AddressPoint) => {
    setOpen(false);
    setActive(-1);
    setMessage(null);
    if (point.approximate && !hasNumber(point.label) && point.label !== t.minhaPosicao && point.label !== t.pontoNoMapa) {
      // The number that is part of the name of the street is not the one of the house
      const name = point.label.toLowerCase().split(/[\s,]+/);
      const written = query.length >= 3 ? houseNumbers(query).filter(found => !name.includes(found.toLowerCase())) : [];
      setPending(point);
      setNumber(written[0] ?? '');
      setNoNumber(false);
      // The number is already in what the person wrote: it is not asked for again. With two, the field shows the first and asks
      if (written.length === 1) void withNumber(point, written[0]);
      return;
    }
    setSearched(0);
    onChange(point);
  };

  const acceptNumber = () => {
    if (!pending) return;
    const typed = number.trim();
    if (!/^\d+[A-Za-z]?$/.test(typed)) {
      setNoNumber(true);
      document.getElementById(base + '-numero')?.focus();
      return;
    }
    void withNumber(pending, typed);
  };

  const withNumber = async (street: AddressPoint, typed: string) => {
    const words = `${street.label}, ${typed}`;
    let chosen: AddressPoint = { ...street, label: words, approximate: true };
    if (server) {
      setBusy('number');
      try {
        const found = await searchAddresses(words, street);
        const exact = found.places.find(place => hasNumber(place.label) || !!splitNumber(place.label));
        if (exact) chosen = exact;
      } catch {
        // Keeps the street with the typed number, marked approximate.
      }
    }
    if (!here.current) return;
    setBusy(null);
    setPending(null);
    setSearched(0);
    onChange(chosen);
  };

  const takePosition = async () => {
    setBusy('position');
    setMessage(null);
    const place = await locate();
    if (!place.coords) {
      setBusy(null);
      setMessage({ text: place.error === LOCATION_MESSAGES.denied ? (onMap ? t.bloqueadaComMapa : t.bloqueada) : place.error ?? t.falhou });
      return;
    }
    const point = await pointHere(place.coords, flags.reverse && signedIn);
    if (!here.current) return;
    setBusy(null);
    setSearched(0);
    onChange(point);
  };

  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && options.length) {
      event.preventDefault();
      setOpen(true);
      setActive(index => (index + 1) % options.length);
    } else if (event.key === 'ArrowUp' && options.length) {
      event.preventDefault();
      setOpen(true);
      setActive(index => (index <= 0 ? options.length - 1 : index - 1));
    } else if (event.key === 'Enter') {
      if (listOpen && active >= 0) {
        event.preventDefault();
        pick(options[active].point);
      } else if (server && !flags.autosearch && query.length >= 3) {
        event.preventDefault();
        void ask(query);
      }
    } else if (event.key === 'Escape') setOpen(false);
  };

  return <div role="group" aria-labelledby={base + '-rotulo'} className="space-y-2">
    <label id={base + '-rotulo'} htmlFor={value || pending ? undefined : inputId} className={simpleLabel}>{label}</label>
    {value ? <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-3">
      <p className="min-w-0 flex-1 text-base text-gray-800">
        <span className="block font-semibold">{addressLine(value)}</span>
        {value.approximate && <span className="block text-gray-600">{t.aproximado}</span>}
      </p>
      <div className="w-28 shrink-0"><Button type="button" variant="simpleSecondary" aria-label={`${t.alterar} ${label.toLowerCase()}`}
        onClick={() => { setText(''); onText?.(''); onChange(null); requestAnimationFrame(() => input.current?.focus()); }}>{t.alterar}</Button></div>
    </div> : pending && busy === 'number' ? <p role="status" className="text-base text-gray-700"><strong>{pending.label}, {number}</strong><br />{t.conferindoNumero}</p>
    : pending ? <form className="space-y-2" onSubmit={event => { event.preventDefault(); acceptNumber(); }}>
      <p className="text-base font-semibold text-gray-800">{pending.label}</p>
      <label htmlFor={base + '-numero'} className={simpleLabel}>{t.qualNumero}</label>
      <input id={base + '-numero'} inputMode="numeric" autoComplete="off" className={simpleInput} value={number} autoFocus
        aria-invalid={noNumber ? true : undefined} aria-describedby={noNumber ? base + '-numero-erro' : undefined}
        onChange={event => { setNumber(event.target.value.slice(0, 8)); setNoNumber(false); }} />
      {noNumber && <FieldError id={base + '-numero-erro'}>{t.faltaNumero}</FieldError>}
      <Button type="submit" variant="simple">{t.usarNumero}</Button>
      <Button type="button" variant="simpleSecondary" onClick={() => { const point = pending; setPending(null); onChange(point); }}>{t.semNumero}</Button>
    </form> : <>
      <input ref={input} id={inputId} type="text" role="combobox" autoComplete="off" maxLength={120}
        aria-expanded={listOpen} aria-controls={base + '-lista'} aria-autocomplete="list"
        aria-activedescendant={listOpen && active >= 0 ? optionId(base, active) : undefined}
        aria-describedby={message ? messageId : undefined} aria-invalid={message && !message.login ? true : undefined}
        placeholder={t.placeholder} className={simpleInput} value={text}
        onFocus={() => { onActivate?.(); loadSaved(); setOpen(true); }}
        onChange={event => { setText(event.target.value); onText?.(event.target.value); setOpen(true); setActive(-1); setMessage(null); }}
        onKeyDown={keys} />
      {listOpen && <ul id={base + '-lista'} role="listbox" aria-label={t.sugestoes} className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
        {options.map((option, index) => <li key={option.key} id={optionId(base, index)} role="option" aria-selected={index === active}
          className={'flex min-h-12 cursor-pointer flex-col justify-center px-3 py-2 text-base' + (index === active ? ' bg-gray-100' : '')}
          onMouseDown={event => event.preventDefault()} onClick={() => pick(option.point)}>
          <span className="text-gray-800">{option.prefix && <span className="font-semibold">{option.prefix}: </span>}{addressLine(option.point)}</span>
        </li>)}
      </ul>}
      <div className="grid gap-2 sm:grid-cols-2">
        {tools === 'all' && <Button type="button" variant="simpleSecondary" disabled={busy === 'position'} onClick={() => void takePosition()}>
          <LocateFixed size={18} aria-hidden="true" /> {busy === 'position' ? t.pegandoPosicao : t.usarPosicao}
        </Button>}
        {onMap && tools !== 'none' && <Button type="button" variant="simpleSecondary" onClick={onMap}>
          <MapPinned size={18} aria-hidden="true" /> {t.noMapa}
        </Button>}
        {server && !flags.autosearch && query.length >= 3 && <Button type="button" variant="simpleSecondary"
          disabled={busy === 'search' || searched >= MAX_SEARCHES} onClick={() => void ask(query)}>
          <Search size={18} aria-hidden="true" /> {t.buscarMais}
        </Button>}
      </div>
      {busy === 'search' && <p role="status" className="text-base text-gray-600">{t.buscando}</p>}
      {unknown && <p role="status" className="text-base text-gray-700">{unknown.failed ? t.semLista : t.nada}</p>}
    </>}
    {message && <p id={messageId} role={message.login ? 'status' : 'alert'} className="text-base text-gray-700">{message.text}</p>}
    {message?.login && onLogin && !signedIn && <Button type="button" variant="simpleSecondary" onClick={onLogin}>{t.entrarParaBuscar}</Button>}
    {!server && !value && !pending && onLogin && query.length >= 3 && !message &&
      <Button type="button" variant="simpleSecondary" onClick={onLogin}>{t.entrarParaBuscar}</Button>}
  </div>;
}
