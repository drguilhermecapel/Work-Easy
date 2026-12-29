import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowDownUp, ArrowRight, CarFront, ChevronDown, ChevronUp, Compass, MapPin, Navigation, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import type { RideAddressFlags } from '../../config/features';
import { preco, trajeto as t } from '../../copy/corrida/tela';
import { busca } from '../../copy/endereco/busca';
import AddressSearch from '../address/AddressSearch';
import { pointHere, positionAllowed } from '../address/pointHere';
import { holdRideDraft, type RideDraft, type RideEnd } from '../../lib/rideDraft';
import { externalLinkProps } from '../../platform/external';
import { locate } from '../../platform/geolocation';
import { consentToRide } from '../../services/rides';
import Button from '../ui/Button';
import RideOptionsStep from './screen/RideOptionsStep';
import RidePickupStep from './screen/RidePickupStep';
import RidePrivacyNote from './screen/RidePrivacyNote';
import { useRideEstimate } from './screen/useRideEstimate';
import { useTrail } from './screen/useTrail';
import { WorldPointInput, type WorldPoint } from './WorldPointInput';
import './journey.css';

const RideCityMap = lazy(() => import('./RideCityMap'));
const OSM = externalLinkProps('https://www.openstreetmap.org/copyright');
const GEOAPIFY = externalLinkProps('https://www.geoapify.com/');
const same = (a: WorldPoint, b: WorldPoint) => Math.abs(a.lat - b.lat) < 0.0001 && Math.abs(a.lng - b.lng) < 0.0001;
const endName = { origin: 'Embarque', destination: 'Destino' };
const mapInfo = <p id="journey-map-info" className="journey-fine">Ao abrir ou marcar no mapa, o mapa do WorkEasy ou do OpenFreeMap recebe seu IP e a região visualizada.</p>;
const other = (end: RideEnd): RideEnd => end === 'origin' ? 'destination' : 'origin';

export interface PlannedRide {
  origin: WorldPoint;
  destination: WorldPoint;
  instruction: string;
}
interface Props {
  destination?: string;
  initial?: RideDraft;
  guest?: boolean;
  offlineDemo?: boolean;
  onPlan?: (trip?: PlannedRide) => void;
  /** Single ride screen (plan CP-01, DD235): the destination first, then the pickup, and one privacy line. */
  simple?: boolean;
  /** Address switches of decision 18; with `simple`, the single address field (plan CP-02) replaces the old one. */
  addressFlags?: RideAddressFlags;
  /** Plan CP-04: with two points, ask for route, price and arrival by itself. Only where the server says it is open. */
  priced?: boolean;
  /** Opens the full request with these points, for a person with an account. */
  onContinue?: (draft: RideDraft) => void;
  /** Plan CP-05: the ride can be asked for here, in one tap; called when it exists. Without it, the full request opens. */
  onRequested?: () => void;
  /** The notice of the first ride still has to be shown. */
  notice?: boolean;
}

/** Standalone rides only. No route or trip is created until the user chooses the WorkEasy network. */
export default function DirectRideRequest({ destination: typed = '', initial, guest = false, offlineDemo = false, onPlan, simple = false, addressFlags, priced = false, onContinue, onRequested, notice = true }: Props) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<RideDraft>(() => initial ?? {
    origin: null, destination: null, text: { origin: '', destination: typed },
    active: typed || simple ? 'destination' : 'origin', instruction: '',
  });
  const { active, origin, destination, instruction } = draft;
  const [mapOpen, setMapOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [local, setLocal] = useState<WorldPoint[]>([]);
  const [picker, setPicker] = useState<{ end: RideEnd; center?: WorldPoint; candidate?: WorldPoint } | null>(null);
  const [revision, setRevision] = useState(0);
  const [chosen, setChosen] = useState(0);
  const root = useRef<HTMLElement>(null);
  const pickerTitle = useRef<HTMLHeadingElement>(null);
  // The option being asked for: the sheet shows the pickup step while the two points are there.
  const [asking, setAsking] = useState('');
  const picking = !!picker;
  /** The higher price that waits on the pickup step. Whoever goes back or changes the pickup refused it. */
  const waiting = useRef('');
  const refuse = () => {
    if (waiting.current) void consentToRide(waiting.current, false).catch(() => undefined);
    waiting.current = '';
  };
  const trail = useTrail(simple, { draft, asking, picker }, before => {
    refuse();
    setDraft(before.draft);
    setAsking(before.asking);
    setPicker(before.picker);
    setRevision(r => r + 1);
    setChosen(c => c + 1);
  });
  const signedIn = !guest && !offlineDemo;
  const ready = origin && destination && !same(origin, destination);
  const estimate = useRideEstimate(priced && ready ? origin : null, priced && ready ? destination : null, !guest);
  const routeLine = estimate?.data?.network ? estimate.data.route.geometry.coordinates : undefined;
  const pickup = asking && estimate && origin && destination && onRequested ? { origin, destination, estimate } : null;
  const points = (pickup ? [origin] : [origin, destination]).filter((p): p is WorldPoint => !!p);
  const login = () => {
    const held = holdRideDraft(draft);
    // Who comes back without signing in finds the points here
    if (simple) trail.replace(held);
    navigate('/entrar?next=' + encodeURIComponent(held));
  };
  const query = draft[active] || picking ? '' : draft.text[active].trim();
  useEffect(() => {
    if (!picking) return;
    pickerTitle.current?.focus({ preventScroll: true });
    root.current?.scrollIntoView?.({ block: 'start' });
  }, [picking]);

  useEffect(() => {
    if (chosen) root.current?.querySelector<HTMLElement>('.journey-heading')?.focus({ preventScroll: true });
  }, [chosen]);

  // Where the position was already allowed, the ride starts from it: one field less to fill in. Never asks for it here.
  const startHere = priced && signedIn && !origin && !draft.text.origin;
  const reverse = simple && addressFlags?.reverse === true && signedIn;
  useEffect(() => {
    if (!startHere) return;
    let current = true;
    void positionAllowed().then(async allowed => {
      const place = allowed && current ? await locate() : null;
      if (!place?.coords || !current) return;
      const here = await pointHere(place.coords, reverse);
      if (!current) return;
      const from = (old: RideDraft): RideDraft => old.origin || old.text.origin ? old : { ...old, origin: here, active: old.destination ? 'origin' : 'destination' };
      setDraft(from);
      trail.amend(screen => ({ ...screen, draft: from(screen.draft) }));
    });
    return () => { current = false; };
    // Only when the screen opens: a pickup the person cleared stays empty.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choose = (end: RideEnd, p: WorldPoint | null) => {
    // A point of the map takes the entry that the map opened
    if (p && !picker) trail.push();
    setDraft(old => ({
      ...old, [end]: p,
      active: p && !old[other(end)] ? other(end) : end,
      text: { ...old.text, [end]: '' },
      instruction: end === 'origin' ? '' : old.instruction,
    }));
    setLocal([]);
    // The field gave way to the chosen address: whoever reads with the keyboard goes on from the next question
    if (simple && p) setChosen(n => n + 1);
  };
  const closePicker = (accept: boolean) => {
    if (!picker) return;
    if (accept && picker.candidate) {
      const { end, candidate } = picker;
      // An address only moved is the same question: no earlier screen brings the old one again
      const old = draft[end];
      if (old) {
        trail.close();
        trail.amend(screen => screen.draft[end] === old
          ? { ...screen, draft: { ...screen.draft, [end]: candidate, instruction: end === 'origin' ? '' : screen.draft.instruction } } : screen);
      }
      choose(end, candidate);
      // A pin becomes a street name only where the switch allows it, and only with an account.
      // Without it, the street comes from the list of the app.
      if (simple) {
        void pointHere(candidate, reverse, busca.pontoNoMapa).then(found => {
          const named = (old: RideDraft): RideDraft => old[end] === candidate ? { ...old, [end]: found } : old;
          setDraft(named);
          trail.amend(screen => ({ ...screen, draft: named(screen.draft) }));
        });
      }
    } else if (!accept && trail.back()) return;
    setPicker(null);
    setRevision(r => r + 1);
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('.journey-heading')?.focus({ preventScroll: true }));
  };
  const pick = ({ lat, lng }: { lat: number; lng: number }) => {
    const candidate = { lat, lng, label: busca.pontoNoMapa, context: '' };
    if (!picker) trail.push();
    setPicker(old => old ? { ...old, candidate } : { end: active, center: candidate, candidate });
  };
  const field = (end: RideEnd) => simple && addressFlags ? <AddressSearch key={end + revision} label={endName[end]} value={draft[end]}
    near={draft[other(end)]} initialText={draft.text[end]} signedIn={signedIn} autoFocus={active === end && !draft[end] && revision > 0}
    flags={offlineDemo ? { ...addressFlags, guest: false } : addressFlags} onLogin={guest ? login : undefined}
    onText={s => setDraft(old => ({ ...old, active: end, text: { ...old.text, [end]: s } }))}
    onChange={p => choose(end, p)}
    tools={active !== end ? 'none' : end === 'origin' ? 'all' : 'map'}
    onActivate={() => setDraft(old => old.active === end ? old : { ...old, active: end })}
    onMap={() => {
      trail.push();
      setExpanded(false);
      setMapOpen(true);
      setPicker({ end, center: draft[end] ?? draft[other(end)] ?? undefined, candidate: draft[end] ?? undefined });
    }} /> : <WorldPointInput key={end + revision} name={endName[end]} value={draft[end]}
    near={draft[other(end)]} initialText={draft.text[end]} active={active === end}
    allowSaved={!guest && !offlineDemo} mapOpen={mapOpen} offlineDemo={offlineDemo}
    local={local} onLogin={guest ? login : undefined}
    onActivate={() => {
      if (active !== end) setLocal([]);
      setDraft(old => ({ ...old, active: end }));
    }}
    onText={s => {
      // Make room above the phone keyboard without hiding a map the passenger opened.
      if (!mapOpen && !draft.text[end] && s && window.innerWidth < 900) setExpanded(true);
      setLocal([]);
      setDraft(old => ({ ...old, text: { ...old.text, [end]: s } }));
    }}
    onChange={p => choose(end, p)}
    onMap={p => {
      setExpanded(false);
      setMapOpen(true);
      setPicker({ end, center: p ?? draft[other(end)] ?? undefined, candidate: p });
    }} />;

  return <section ref={root} aria-label={t.regiao} className={'journey' + (simple ? ' is-simple' : '') + (expanded ? ' is-expanded' : '') + (picker ? ' is-picking' : '')}>
    {(mapOpen || !simple) && <div className="journey-map">
      {mapOpen ? <>
        <Suspense fallback={<p role="status" className="m-auto">Carregando mapa…</p>}>
          <RideCityMap points={picker ? picker.center ? [picker.center] : [] : points.map(p => ({ ...p, marker: p === origin ? 'A' : 'B' }))}
            label={picker ? 'Ajustar ' + endName[picker.end].toLowerCase() : 'Mapa da viagem'}
            route={picker ? undefined : routeLine} picking={picking} onPick={picking || !draft[active] ? pick : undefined}
            query={query} onSuggestions={setLocal} />
        </Suspense>
        {!picker && <button type="button" className="journey-icon journey-hide-map" aria-label={t.fecharMapa} onClick={() => {
          setMapOpen(false);
          setLocal([]);
        }}><X size={18} /></button>}
      </> : <div className="journey-cover">
        <span className="journey-preview">Mapa ilustrativo</span>
        <div className="journey-pin" aria-hidden="true"><Navigation fill="currentColor" size={26} /></div>
        <button type="button" className="journey-show-map" aria-describedby="journey-map-info" onClick={() => { setExpanded(false); setMapOpen(true); }}>
          <Compass size={20} aria-hidden="true" /> Abrir mapa interativo
        </button>
        {!expanded && mapInfo}
      </div>}
    </div>}
    <div className="journey-sheet">
      {!picker && (mapOpen || !simple) && <button className="journey-handle" type="button" aria-expanded={expanded} aria-label={expanded ? 'Recolher painel' : 'Expandir painel'}
        onClick={() => setExpanded(!expanded)}>{expanded ? <ChevronDown size={20} /> : <ChevronUp size={20} />}</button>}
      {picker ? <div className="space-y-4">
        <h2 tabIndex={-1} ref={pickerTitle} className="journey-heading">Confirmar {endName[picker.end].toLowerCase()}</h2>
        <p>Arraste o mapa ou toque no local exato. Confira o ponto antes de continuar.</p>
        {picker.candidate && <p className="journey-note" role="status">{picker.candidate.label}{!simple && <> · {picker.candidate.lat.toFixed(6)}, {picker.candidate.lng.toFixed(6)}</>}
          {picker.candidate.approximate && <strong className="block">Ponto aproximado</strong>}</p>}
        <button type="button" className="journey-primary" disabled={!picker.candidate} onClick={() => closePicker(true)}>
          <MapPin size={19} aria-hidden="true" /> Usar este ponto
        </button>
        <button type="button" className="journey-sub" onClick={() => closePicker(false)}>Voltar sem alterar</button>
      </div> : pickup ? <RidePickupStep key={JSON.stringify([asking, pickup.origin.lat, pickup.origin.lng, pickup.destination.lat, pickup.destination.lng])}
        {...pickup} option={asking} notice={notice} onRequested={() => { trail.end(); onRequested?.(); }} onOther={() => { trail.end(); onContinue?.(draft); }} onBack={() => { if (!trail.back()) { refuse(); setAsking(''); } }} waitingRef={waiting}
        onLatePrice={quote => { if (root.current) void consentToRide(quote, false).catch(() => undefined); }}
        onAdjust={() => {
          refuse();
          trail.push();
          setExpanded(false);
          setMapOpen(true);
          setPicker({ end: 'origin', center: pickup.origin, candidate: pickup.origin });
        }} /> : <>
        <div className="journey-title">
          {!simple && <span><CarFront size={18} aria-hidden="true" /> {ready ? 'Seu trajeto' : 'Planejar corrida'}</span>}
          {(!simple || (origin && destination)) && <button className="journey-icon journey-swap" type="button" aria-label={t.inverter}
            disabled={!origin && !destination && !draft.text.origin && !draft.text.destination}
            onClick={() => {
              setDraft({ origin: destination, destination: origin, active: other(active), instruction: '',
                text: { origin: draft.text.destination, destination: draft.text.origin } });
              setLocal([]);
              setRevision(r => r + 1);
            }}><ArrowDownUp size={19} aria-hidden="true" /></button>}
          <h2 className="journey-heading" tabIndex={-1}>{ready ? t.confira : simple && destination && !origin ? t.deOnde : t.paraOnde}</h2>
        </div>
        <div className="journey-fields">
          {simple ? <>
            {field('destination')}
            {(destination || origin || draft.text.origin) && field('origin')}
          </> : <>
            {field('origin')}
            {field('destination')}
          </>}
        </div>
        {expanded && !mapOpen && !simple && mapInfo}
        {origin && destination && !ready && <p role="alert" className="text-red-700">{t.mesmoPonto}</p>}
        {estimate && <RideOptionsStep estimate={estimate} guest={guest} onContinue={option => {
          if (guest) login();
          else if (option && onRequested) { trail.push(); setAsking(option); }
          else { trail.end(); onContinue?.(draft); }
        }} />}
        {simple && guest && !estimate && ready && <Button type="button" variant="simple" className="w-full" onClick={login}>{preco.entrarParaVer}</Button>}
        {simple && ready && !mapOpen && <Button type="button" variant="simpleSecondary" aria-describedby="journey-map-info" onClick={() => setMapOpen(true)}><Compass size={20} aria-hidden="true" /> {t.verMapa}</Button>}
        {!simple && guest && !estimate && <>
          <button type="button" className="journey-primary" onClick={login}>{ready ? 'Entrar para ver opções' : 'Entrar para buscar endereços'} <ArrowRight size={19} /></button>
          <p className="journey-fine">Você pode usar sugestões locais de São Paulo, GPS ou mapa antes de entrar. Seus pontos ficam nesta aba durante o login.</p>
        </>}
        {offlineDemo && <p className="journey-fine">Demonstração local. Pedidos e busca externa ficam disponíveis na versão conectada.</p>}
        {onPlan && <>
          {ready && <label className="block text-sm">Referência de embarque para a WorkEasy (opcional)
            <input className="mt-1 w-full rounded-lg border border-field p-2" maxLength={180} value={instruction}
              placeholder="Ex. portão azul" onChange={e => setDraft({ ...draft, instruction: e.target.value })} />
          </label>}
          <button type="button" className={ready ? 'journey-primary' : 'journey-sub'}
            onClick={() => onPlan(ready && origin && destination ? { origin, destination, instruction } : undefined)}>
            {ready ? 'Verificar trajeto na WorkEasy' : 'Usar um trajeto já medido'} <ArrowRight size={18} />
          </button>
          {ready && <p className="journey-fine">A WorkEasy recebe os pontos para conferir a área atendida.</p>}
        </>}
        {simple ? <RidePrivacyNote withSearch={!offlineDemo && !guest} /> : <footer className="journey-foot">
          {(guest || offlineDemo) && <Link to="/entrar?next=%2Fcorridas%2Fmotorista">Sou motorista</Link>}
          <Link to="/corridas?exemplo=1">Ver exemplo</Link>
          {!offlineDemo && !guest && GEOAPIFY && <a {...GEOAPIFY}>Powered by Geoapify</a>}
          {OSM && <a {...OSM}>© Colaboradores do OpenStreetMap</a>}
        </footer>}
      </>}
    </div>
  </section>;
}
