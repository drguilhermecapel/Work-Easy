import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, LocateFixed, MapPin, MapPinned, Pencil, Search, Star, History } from 'lucide-react';
import { inputClass, secondaryButton } from '../ui/classes';
import { ERROR_MESSAGES, toAppError } from '../../lib/errors';
import { locate, LOCATION_MESSAGES } from '../../platform/geolocation';
import { listMyRidePlaces, searchWorldPlaces, type SavedPlace } from '../../services/rideLocalMap';

export interface WorldPoint {
  label: string;
  context: string;
  lat: number;
  lng: number;
  area?: string | null;
  approximate?: boolean;
  source?: 'geoapify';
}

const SEARCH_DOWN = ERROR_MESSAGES.provider_unavailable;
const TOO_MANY = 'Muitas buscas em pouco tempo. Aguarde um minuto e tente de novo.';
const NOTHING = 'Nenhum endereço encontrado. Confira o texto ou acrescente a cidade.';
// A replacement result must never reuse the button that is under a passenger's finger.
const suggestionKey = (origin: string, p: WorldPoint) => JSON.stringify([origin, p.label, p.context, p.lat, p.lng]);

// This index is bundled with WorkEasy. No map, device permission or account is needed.
function useLocalSuggestions(query: string, near: Props['near']) {
  const [matches, setMatches] = useState<{ scope: string; rows: WorldPoint[]; failed?: boolean } | null>(null);
  const lat = near?.lat;
  const lng = near?.lng;
  const scope = JSON.stringify([query, lat, lng]);
  useEffect(() => {
    if (query.length < 3) return;
    let current = true;
    const timer = window.setTimeout(() => {
      const reference = lat !== undefined && lng !== undefined ? { lat, lng } : null;
      void import('../../lib/rideStreetIndex').then(({ searchLocalStreets }) =>
        current ? searchLocalStreets(query, reference) : [],
      ).then(
        rows => { if (current) setMatches({ scope, rows }); },
        () => { if (current) setMatches({ scope, rows: [], failed: true }); },
      );
    }, 200);
    return () => { current = false; window.clearTimeout(timer); };
  }, [query, lat, lng, scope]);
  return {
    rows: matches?.scope === scope ? matches.rows : [],
    failed: matches?.scope === scope && matches.failed,
    pending: query.length >= 3 && matches?.scope !== scope,
  };
}

function searchFailure(err: unknown) {
  const error = toAppError(err);
  if (error.code === 'rate_limited') return TOO_MANY;
  if (['provider_unavailable', 'provider_rate_limited', 'provider_timeout', 'timeout', 'network', 'offline',
    'session_expired', 'not_authenticated', 'not_allowed', 'ride_feature_disabled', 'invalid_input'].includes(error.code))
    return ERROR_MESSAGES[error.code];
  return SEARCH_DOWN;
}

interface Props {
  name: string;
  value: WorldPoint | null;
  onChange: (point: WorldPoint | null) => void;
  near?: { lat: number; lng: number } | null;
  initialText?: string;
  active?: boolean;
  onActivate?: () => void;
  onText?: (s: string) => void;
  onMap?: (point?: WorldPoint) => void;
  onLogin?: () => void;
  local?: WorldPoint[];
  allowSaved?: boolean;
  mapOpen?: boolean;
  offlineDemo?: boolean;
}

export function WorldPointInput({ name, value, onChange, near, initialText = '', active = true, onActivate, onText,
  onMap, onLogin, local = [], allowSaved = false, mapOpen, offlineDemo }: Props) {
  const id = useId();
  const [text, setText] = useState(initialText);
  const [choices, setChoices] = useState<WorldPoint[] | null>(null);
  const [candidate, setCandidate] = useState<WorldPoint | null>(null);
  const [busy, setBusy] = useState<'search' | 'gps' | 'saved' | null>(null);
  const [message, setMessage] = useState('');
  const [manual, setManual] = useState(false);
  const [saved, setSaved] = useState<SavedPlace[] | null>(null);
  const [coords, setCoords] = useState({ lat: '', lng: '' });
  const field = useRef<HTMLInputElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  const request = useRef<symbol | null>(null);
  useLayoutEffect(() => () => { request.current = null; }, [name, value]);
  useEffect(() => {
    if (refocus.current && !value) {
      refocus.current = false;
      field.current?.focus();
    }
  }, [value]);
  useEffect(() => {
    // Revisiting the input to edit its text must not put focus back on confirmation.
    if (candidate) confirm.current?.focus();
  }, [candidate]);
  const query = text.trim();
  const showLocal = active && !value && !manual && !saved && !choices?.length && query.length >= 3;
  const { rows: nearby, pending: loadingLocal, failed: localFailed } = useLocalSuggestions(showLocal && !offlineDemo ? query : '', near);
  const reset = () => {
    request.current = null;
    setBusy(null);
    setMessage('');
    setChoices(null);
    setCandidate(null);
    setSaved(null);
  };
  const choose = (p: WorldPoint) => {
    reset();
    setManual(false);
    onChange(p);
  };
  const review = (p: WorldPoint) => {
    if (!p.approximate) return choose(p);
    // A street segment or a landmark cannot identify a specific doorway.
    // Retire any pending online search before offering to use its approximate position.
    request.current = null;
    setBusy(null);
    setMessage('');
    setCandidate(p);
  };
  const start = (kind: typeof busy) => {
    reset();
    const token = Symbol();
    request.current = token;
    setBusy(kind);
    return () => {
      if (request.current !== token) return false;
      request.current = null;
      setBusy(null);
      return true;
    };
  };
  const search = async () => {
    if (value || busy === 'search') return;
    if (query.length < 3) {
      setMessage('Digite pelo menos 3 caracteres para buscar.');
      return;
    }
    if (onLogin) return onLogin();
    if (offlineDemo) {
      setMessage('Nesta demonstração, abra o mapa para buscar lugares visíveis ou marque um ponto.');
      return;
    }
    setManual(false);
    const current = start('search');
    const region = near ? { lat: Number(near.lat.toFixed(2)), lng: Number(near.lng.toFixed(2)) } : null;
    try {
      const rows = await searchWorldPlaces(query, region);
      if (!Array.isArray(rows)) throw new Error('Invalid search response');
      if (!current()) return;
      setChoices(rows);
    } catch (err) {
      if (!current()) return;
      setMessage(searchFailure(err));
    }
  };
  const usePosition = async () => {
    const current = start('gps');
    const { coords, error } = await locate({ maximumAge: 0 });
    if (!current()) return;
    if (!coords) {
      setMessage((error === LOCATION_MESSAGES.denied
        ? 'Localização bloqueada. Libere o acesso nas configurações do navegador ou do aparelho.' : error) +
        ' Você também pode digitar ou marcar no mapa.');
      return;
    }
    choose({ label: 'Minha posição', context: '', ...coords });
  };
  const showSaved = async () => {
    if (saved) return reset();
    setManual(false);
    const current = start('saved');
    try {
      const places = await listMyRidePlaces();
      if (current()) setSaved(places);
    } catch {
      if (current()) setMessage('Não foi possível consultar os seus lugares. Tente novamente.');
    }
  };
  const useCoordinates = () => {
    const lat = Number(coords.lat.replace(',', '.'));
    const lng = Number(coords.lng.replace(',', '.'));
    if (!coords.lat.trim() || !coords.lng.trim() || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      setMessage('Confira a latitude (de -90 a 90) e a longitude (de -180 a 180).');
      return;
    }
    choose({ label: 'Coordenadas', context: '', lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
  };
  const openMap = (p?: WorldPoint) => {
    reset();
    setManual(false);
    onMap?.(p);
  };
  const origin = name === 'Embarque';
  const visibleMap = showLocal && onMap ? local : [];
  const hasLocal = nearby.length > 0 || visibleMap.length > 0;
  const notice = !offlineDemo && !onLogin;
  // Keep usable local results first. A missing provider key should not look like a blocked trip.
  const status = loadingLocal && !hasLocal && !busy && (!message || message === SEARCH_DOWN)
    ? 'Buscando sugestões locais…'
    : localFailed && !hasLocal && !busy && !message && !choices ? 'Não foi possível carregar as ruas de São Paulo. Confira a conexão e edite o endereço para tentar de novo.'
    : choices?.length === 0 ? (hasLocal ? '' : NOTHING)
      : hasLocal && message === SEARCH_DOWN ? 'Mostrando apenas resultados locais.' : message;
  return (
    <fieldset className="journey-end">
      <legend className="sr-only">{name}</legend>
      <div className={'journey-field ' + (origin ? 'is-origin' : 'is-destination')} data-active={active && !value}>
        <span className="journey-dot" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <label className="journey-caption" htmlFor={value ? undefined : id}>{name}</label>
          {value ? <>
            <strong className="block truncate">{value.label}</strong>
            <span className="block text-xs text-gray-600">{value.context || `Latitude ${value.lat.toFixed(6)}, longitude ${value.lng.toFixed(6)}`}</span>
            {value.approximate && <span className="block text-xs font-semibold">Ponto aproximado</span>}
          </> : <input ref={field} id={id} type="text" autoComplete="off" enterKeyHint="search" maxLength={120}
            aria-label="Endereço, lugar ou ponto de encontro" aria-describedby={notice ? id + '-notice' : undefined}
            placeholder={origin ? 'De onde você sai?' : 'Rua, número ou lugar'} value={text}
            onFocus={onActivate} onChange={e => {
              reset();
              setManual(false);
              setText(e.target.value);
              onText?.(e.target.value);
            }} onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void search();
              }
            }} />}
        </div>
        {value ? <>
          {onMap && <button type="button" className="journey-icon" aria-label={'Ajustar no mapa o ponto de ' + name.toLowerCase()}
            aria-describedby={mapOpen ? undefined : 'journey-map-info'} onClick={() => openMap(value)}><MapPin size={19} /></button>}
          <button type="button" className="journey-icon" aria-label={'Trocar o ponto de ' + name.toLowerCase()} onClick={() => {
            reset();
            refocus.current = true;
            setText('');
            onText?.('');
            onActivate?.();
            onChange(null);
          }}><Pencil size={17} /></button>
        </> : <button type="button" className="journey-icon journey-search" data-ready={query.length >= 3} onClick={() => { onActivate?.(); void search(); }}
          aria-label={onLogin ? 'Entrar para buscar endereço' : offlineDemo ? 'Buscar no mapa' : 'Buscar endereço com Geoapify'}
          disabled={busy === 'search' || query.length < 3}>{query.length >= 3
            ? <>{onLogin ? 'Entrar' : 'Buscar'} <ArrowRight size={16} /></> : <Search size={18} />}</button>}
      </div>
      {!value && notice && <span hidden id={id + '-notice'}>Ao buscar, a WorkEasy envia à Geoapify o texto deste campo e a região aproximada do outro ponto, quando escolhido.</span>}
      {!value && active && candidate && <div className="journey-tools">
        <div className="journey-note" id={id + '-review'}>
          <strong className="block">{candidate.label}</strong>
          {candidate.context && <span className="block">{candidate.context}</span>}
          <p>O ponto é aproximado. Confira o local de {origin ? 'embarque' : 'chegada'} antes de continuar.</p>
        </div>
        <button ref={confirm} type="button" className="journey-primary" aria-describedby={id + '-review'}
          onClick={() => choose(candidate)}>Usar ponto aproximado</button>
        <div className="journey-actions">
          {onMap && <button type="button" aria-describedby={mapOpen ? undefined : 'journey-map-info'}
            onClick={() => openMap(candidate)}><MapPinned size={19} aria-hidden="true" />Ajustar no mapa</button>}
          <button type="button" onClick={() => { setCandidate(null); field.current?.focus(); }}>Voltar às sugestões</button>
        </div>
      </div>}
      {!value && active && !candidate && <div className="journey-tools">
        {notice && query.length >= 3 && <p className="journey-fine">Buscar ou pressionar Enter envia à Geoapify o texto e, se houver, a região aproximada do outro ponto.</p>}
        {busy && <p role="status">{{ search: 'Buscando endereços…', gps: 'Lendo a posição…', saved: 'Buscando seus lugares…' }[busy]}</p>}
        {(choices?.length || nearby.length) ? <>
          {nearby.length > 0 && <p className="journey-suggestions-title">Sugestões locais · São Paulo</p>}
          <ul aria-label={'Sugestões de ' + name.toLowerCase()} className="journey-results">
            {(choices?.length ? choices : nearby).map(point => {
              const { label, context, lat, lng, area, approximate, source } = point;
              return <li key={suggestionKey(choices?.length ? 'geoapify' : 'local', point)}>
                <button type="button" onClick={() => review({ label, context, lat, lng, area, approximate, source })}>
                  <MapPin size={18} aria-hidden="true" /><span><strong>{label}</strong>
                    {context && <small>{context}</small>}{approximate && <small>Ponto aproximado</small>}</span>
                </button>
              </li>;
            })}
          </ul>
        </> : null}
        {visibleMap.length > 0 && <>
          <p className="journey-suggestions-title">Nesta área do mapa · confira o pino</p>
          <ul aria-label={'Sugestões do mapa para ' + name.toLowerCase()} className="journey-results">
            {visibleMap.map(point => <li key={suggestionKey('map', point)}><button type="button" onClick={() => openMap(point)}>
              <MapPin size={18} aria-hidden="true" /><span><strong>{point.label}</strong><small>{point.context}</small></span>
            </button></li>)}
          </ul>
        </>}
        {status && <p role="status" className={hasLocal || loadingLocal ? 'journey-fine' : 'journey-note'}>{status}</p>}
        <div className="journey-actions">
          <button type="button" disabled={busy === 'gps'} onClick={usePosition} aria-label="Usar minha posição">
            <LocateFixed size={19} aria-hidden="true" />Minha localização
          </button>
          {onMap && <button type="button" aria-describedby={mapOpen ? undefined : 'journey-map-info'} onClick={() => openMap()}><MapPinned size={19} aria-hidden="true" />Marcar no mapa</button>}
        </div>
        {allowSaved && <button type="button" className="journey-sub" disabled={busy === 'saved'} aria-expanded={!!saved} onClick={showSaved}>
          <Star size={17} aria-hidden="true" /> Favoritos e recentes <ChevronDown size={16} aria-hidden="true" />
        </button>}
        {saved && (!saved.length ? <p role="status">Você ainda não tem lugares salvos.</p>
          : <ul className="journey-results">{saved.map(place => <li key={place.id}>
            <button type="button" onClick={() => choose({ ...place.point, context: '' })}>
              {place.kind === 'favorite' ? <Star size={17} /> : <History size={17} />}{place.point.label}
            </button>
          </li>)}</ul>)}
        <button type="button" className="journey-sub" aria-expanded={manual} onClick={() => { reset(); setManual(!manual); }}>
          <MapPin size={17} aria-hidden="true" /> Informar coordenadas <ChevronDown size={16} aria-hidden="true" />
        </button>
        {manual && <div className="grid grid-cols-2 gap-2">
          {(['lat', 'lng'] as const).map(key => <label key={key} className="text-sm">
            {key === 'lat' ? 'Latitude' : 'Longitude'}
            <input className={inputClass} inputMode="decimal" value={coords[key]} onChange={e => { reset(); setCoords({ ...coords, [key]: e.target.value }); }} />
          </label>)}
          <button type="button" className={secondaryButton + ' col-span-2'} onClick={useCoordinates}>Usar estas coordenadas</button>
        </div>}
        {offlineDemo && !mapOpen && <p className="journey-fine">Ative o mapa para ver sugestões próximas enquanto digita.</p>}
      </div>}
    </fieldset>
  );
}
