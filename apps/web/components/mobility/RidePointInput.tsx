import { lazy, Suspense, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { LocateFixed, MapPin, Search } from 'lucide-react';
import { locate, LOCATION_MESSAGES } from '../../platform/geolocation';
import { externalLinkProps } from '../../platform/external';
import { RIDE_DESTINATION_MAX } from '../../lib/rideEntry';
import { ERROR_MESSAGES, toAppError } from '../../lib/errors';
import { toRidePoint, type Draft, type RidePoint } from '../../services/rideRoutes';
import {
  listMyRidePlaces,
  searchRidePlaces,
  searchWorldPlaces,
  storeRidePlace,
  forgetRidePlace,
  type SavedPlace,
} from '../../services/rideLocalMap';
import { inputClass, secondaryButton } from '../ui/classes';
import { mapa } from '../../copy/corrida/mapa';
const RideCityMap = lazy(() => import('./RideCityMap'));
const field = inputClass;
const button = secondaryButton;
const MISSING = 'Escolha uma sugestão ou marque o ponto no mapa.';
const GEOAPIFY = externalLinkProps('https://www.geoapify.com/');
const OSM = externalLinkProps('https://www.openstreetmap.org/copyright');
type Choice = RidePoint & { osm_type: string; osm_id: number; area: string; approximate?: boolean };
type SearchResult = { scope: string; rows: Choice[]; failed: boolean; pending: boolean };
const sameName = (a: Choice, b: Choice) => a.label === b.label && a.area === b.area;
export function RidePointInput({
  name,
  value,
  set,
  area,
  searchInitialLabel = false,
  onArea,
  focusSearch = 0,
  pointLabel,
}: {
  name: string;
  /** Label stored for a point set from the map or the device with nothing typed; `name` when not given. */
  pointLabel?: string;
  value: Draft;
  set: (d: Draft) => void;
  area?: string;
  /** Look for places matching the label the point starts with, as if it had been typed here. */
  searchInitialLabel?: boolean;
  /** Keep an explicit region filter until the person edits a point already chosen. */
  onArea?: (area: string | null, reset: boolean) => void;
  /** Moves the focus to the search field each time it changes to a new non-zero value. */
  focusSearch?: number;
}) {
  const notice = useId();
  const [message, setMessage] = useState('');
  const [catalog, setCatalog] = useState<SearchResult | null>(null);
  const [external, setExternal] = useState<SearchResult | null>(null);
  const externalRequest = useRef<symbol | null>(null);
  const [saved, setSaved] = useState<SavedPlace[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [pending, setPending] = useState(false);
  const [suggest, setSuggest] = useState(searchInitialLabel && !value.lat && !value.lng);

  const [showMap, setShowMap] = useState(false);
  const [catalogLabel, setCatalogLabel] = useState<string | null>(() => (value.lat && value.lng ? value.label : null));
  // Typed coordinates are the fallback path: closed until the person asks for it.
  const [manual, setManual] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const refocus = useRef(false);
  // Coordinates only come from a suggestion, a saved place, the map, the device or the manual fields.
  const chosen = value.lat !== '' && value.lng !== '';
  // A place taken from the catalog or the saved list reads as its label; changing it starts a new search.
  const locked = chosen && catalogLabel !== null && catalogLabel === value.label;
  useEffect(() => {
    search.current?.setCustomValidity(chosen ? '' : MISSING);
    if (refocus.current && search.current) {
      refocus.current = false;
      search.current.focus();
    }
  });
  useEffect(() => {
    if (focusSearch) search.current?.focus();
  }, [focusSearch]);
  const positionRequest = useRef<symbol | null>(null);
  // getCurrentPosition cannot be cancelled. Retire its result when the parent resets or removes this point.
  useLayoutEffect(() => () => {
    positionRequest.current = null;
    externalRequest.current = null;
  }, [name, area, value.label, value.lat, value.lng]);

  function clearRequests() {
    if (positionRequest.current !== null) setMessage('');
    positionRequest.current = null;
    externalRequest.current = null;
    setExternal(null);
  }

  function updatePoint(point: Draft, fromArea: string | null = null, resetRegion = false) {
    clearRequests();
    setCatalog(null);
    setMessage('');
    set(point);
    onArea?.(fromArea, resetRegion);
  }
  const select = (p: RidePoint & { approximate?: boolean }, fromArea: string | null = null) => {
    updatePoint({ label: p.label, lat: String(p.lat), lng: String(p.lng) }, fromArea, chosen);
    setCatalogLabel(p.label);
    setSuggest(false);
    if (p.approximate) setMessage('Localização aproximada. Confira o ponto no mapa antes de continuar.');
  };
  const reloadPlaces = () => listMyRidePlaces().then(setSaved);
  // Results belong to the current point, including resets performed by its parent.
  const scope = JSON.stringify([name, area ?? null, value.label, value.lat, value.lng]);
  const [shownScope, setShownScope] = useState(scope);
  if (shownScope !== scope) {
    setShownScope(scope);
    setCatalog(null);
    setExternal(null);
    if (message === 'Localizando…') setMessage('');
  }
  const local = suggest && catalog?.scope === scope ? catalog : null;
  const world = suggest && external?.scope === scope ? external : null;
  const searching = world?.pending === true;
  const choices = [...(local?.rows ?? [])];
  for (const place of world?.rows ?? [])
    if (!choices.some((other) => sameName(other, place)) && choices.length < 12) choices.push(place);
  const searchMessage = searching
    ? 'Buscando endereços…'
    : local?.failed && (!world || world.failed)
      ? 'Busca indisponível. Marque o ponto no mapa ou informe as coordenadas.'
      : world?.failed
        ? 'Busca externa indisponível. Use o catálogo da WorkEasy, o mapa ou coordenadas.'
        : world && local && !choices.length
          ? 'Nenhum endereço encontrado nas regiões atendidas. Confira o texto ou marque o ponto no mapa.'
          : '';

  useEffect(() => {
    if (!suggest || value.label.trim().length < 3) return;
    let active = true;
    const timer = setTimeout(() => {
      // The catalog can complete while Geoapify is still pending.
      void searchRidePlaces(value.label, area).then(
        (rows) => { if (active) setCatalog({ scope, rows, failed: false, pending: false }); },
        () => { if (active) setCatalog({ scope, rows: [], failed: true, pending: false }); },
      );
    }, 280);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [suggest, value.label, area, scope]);

  function searchExternal() {
    if (searching) return;
    if (value.label.trim().length < 3) {
      setMessage('Digite pelo menos 3 caracteres para buscar.');
      return;
    }
    positionRequest.current = null;
    const request = Symbol();
    externalRequest.current = request;
    setMessage('');
    setSuggest(true);
    setExternal({ scope, rows: [], failed: false, pending: true });
    void searchWorldPlaces(value.label).then(
      (rows) => {
        if (externalRequest.current !== request) return;
        externalRequest.current = null;
        const found = rows.flatMap((p): Choice[] => (p.area && (!area || p.area === area)
          ? [{ ...p, area: p.area }] : []));
        setExternal({ scope, rows: found, failed: false, pending: false });
      },
      (error: unknown) => {
        if (externalRequest.current !== request) return;
        externalRequest.current = null;
        setExternal({ scope, rows: [], failed: true, pending: false });
        const code = toAppError(error).code;
        if (code === 'provider_unavailable' || code === 'provider_rate_limited' || code === 'provider_timeout') {
          setMessage(ERROR_MESSAGES[code] + ' Você pode usar o mapa ou sua posição.');
        }
        if (code === 'rate_limited') setMessage('Muitas buscas. Aguarde um minuto e tente de novo.');
        if (code === 'session_expired' || code === 'not_authenticated') setMessage('Entre de novo para buscar o endereço.');
      },
    );
  }
  async function requestPosition() {
    externalRequest.current = null;
    setExternal(null);
    setSuggest(false);
    const request = Symbol();
    positionRequest.current = request;
    setMessage('Localizando…');
    const { coords, error } = await locate({ maximumAge: 0 });
    if (positionRequest.current !== request) return;
    positionRequest.current = null;
    if (!coords) {
      const explanation = error === LOCATION_MESSAGES.denied
        ? 'Posição indisponível. Libere a localização nas configurações do aparelho ou navegador.'
        : error;
      setMessage(explanation + ' Você também pode digitar o endereço ou usar o mapa.');
      return;
    }
    setCatalogLabel(null);
    updatePoint({
      label: value.label.trim() || (pointLabel ?? name),
      lat: String(coords.lat),
      lng: String(coords.lng),
    }, null, chosen);
    setMessage('Posição preenchida. Confira antes de enviar.');
  }
  return (
    <fieldset className="min-w-0 space-y-3 rounded-2xl border border-gray-200 p-3">
      <legend className="px-1 font-semibold">{name}</legend>
      {!locked && (
        <>
          <label className="block text-sm font-medium">
            Endereço ou ponto de encontro
            <input
              ref={search}
              className={field + ' mt-1'}
              required
              minLength={3}
              maxLength={RIDE_DESTINATION_MAX}
              enterKeyHint="search"
              autoComplete="off"
              placeholder="Rua, número ou nome do lugar"
              value={value.label}
              aria-describedby={notice}
              onInvalid={() => setMessage(MISSING)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  searchExternal();
                }
              }}
              onChange={(e) => {
                setSuggest(true);
                updatePoint({ label: e.target.value, lat: '', lng: '' }, null, chosen);
                setCatalogLabel(null);
              }}
            />
          </label>
          <p id={notice} className="text-sm text-gray-600">
            Ao digitar, você consulta o catálogo da WorkEasy. Usar o botão de busca ou pressionar Enter envia o texto deste campo à Geoapify.
          </p>
          <button type="button" className={button} disabled={searching || value.label.trim().length < 3} aria-busy={searching} onClick={searchExternal}>
            <Search size={16} aria-hidden="true" /> Buscar endereço com Geoapify
          </button>
        </>
      )}
      {chosen && (
        <p>
          Ponto escolhido: <strong>{value.label}</strong>{' '}
          <button
            type="button"
            className={button}
            aria-label={'Trocar o ponto ' + name}
            onClick={() => {
              refocus.current = true;
              setCatalogLabel(null);
              setSuggest(true);
              updatePoint({ label: '', lat: '', lng: '' }, null, true);
            }}
          >
            Trocar
          </button>
        </p>
      )}
      {choices.length > 0 && (
        <ul aria-label={'Sugestões de ' + name} className="space-y-2">
          {choices.map((p, index) => {
            // Places with the same name in the same region are told apart by their order, never by coordinates.
            const twins = choices.filter((other) => sameName(other, p));
            return (
              <li key={p.osm_type + ':' + p.osm_id + ':' + index}>
                <button type="button" className={button} onClick={() => select(p, p.area)}>
                  {p.label} · {p.area}
                  {twins.length > 1 && ` · opção ${twins.indexOf(p) + 1} de ${twins.length}`}
                  {p.approximate && ' · Localização aproximada'}
                </button>
              </li>
            );
          })}
          {choices.some((p) => choices.some((other) => other !== p && sameName(other, p))) && (
            <li>Há lugares com o mesmo nome. Depois de escolher, confira o pino em “Ajustar pino no mapa”.</li>
          )}
        </ul>
      )}
      <p className="text-xs text-gray-600">
        {GEOAPIFY && <a className="underline" {...GEOAPIFY}>Powered by Geoapify</a>}
        {' · '}
        {OSM && <a className="underline" {...OSM}>© Colaboradores do OpenStreetMap</a>}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={requestPosition}>
          <LocateFixed size={16} aria-hidden="true" /> Usar minha posição neste ponto
        </button>
        <button type="button" className={button} aria-expanded={showMap} onClick={() => {
          if (!showMap) clearRequests();
          setShowMap(!showMap);
        }}>
          <MapPin size={16} aria-hidden="true" /> {showMap ? 'Fechar mapa' : 'Ajustar pino no mapa'}
        </button>
      </div>
      {!showMap && <p className="text-sm">{mapa.aviso}</p>}
      {showMap && (
        <Suspense fallback={<p role="status">{mapa.carregando}</p>}><div className="relative h-64 overflow-hidden rounded-xl border border-slate-300"><RideCityMap
          label={'Ajustar ' + name} picking
          points={
            value.lat && value.lng
              ? [{ lat: Number(value.lat), lng: Number(value.lng), label: value.label }]
              : []
          }
          onPick={(p) => {
            updatePoint({ label: value.label.trim() || (pointLabel ?? name), lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) }, null, chosen);
            setCatalogLabel(null);
            setSuggest(false);
          }}
        /></div></Suspense>
      )}
      <button
        type="button"
        className={button}
        aria-expanded={expanded}
        onClick={() => {
          setExpanded(!expanded);
          if (!expanded) {
            clearRequests();
            void reloadPlaces().catch(() => setMessage('Não foi possível consultar os seus lugares.'));
          }
        }}
      >
        Favoritos e recentes
      </button>
      {expanded && (
        <div className="space-y-2">
          {saved.map((p) => (
            <p key={p.id}>
              <button type="button" className="underline" onClick={() => select(p.point)}>
                {p.point.label}
              </button>{' '}
              · {p.kind === 'favorite' ? 'Favorito' : 'Recente'}{' '}
              <button
                type="button"
                onClick={() => {
                  clearRequests();
                  void forgetRidePlace(p.id)
                    .then(reloadPlaces)
                    .catch(() => setMessage('Não foi possível excluir.'));
                }}
              >
                Excluir
              </button>
            </p>
          ))}
          {(['favorite', 'recent'] as const).map((k) => (
            <button
              key={k}
              className={button}
              type="button"
              disabled={pending}
              onClick={async () => {
                setPending(true);
                try {
                  await storeRidePlace(k, toRidePoint(value));
                  await reloadPlaces();
                  setMessage('Lugar salvo na sua conta.');
                } catch {
                  setMessage('Confira o ponto antes de guardar.');
                } finally {
                  setPending(false);
                }
              }}
            >
              {k === 'favorite' ? 'Salvar como favorito' : 'Guardar nos recentes por 7 dias'}
            </button>
          ))}
        </div>
      )}
      <button type="button" className={button} aria-expanded={manual} onClick={() => {
        if (!manual) clearRequests();
        setManual(!manual);
      }}>
        Informar coordenadas
      </button>
      {manual && (
        <div className="grid grid-cols-2 gap-2">
          {(['lat', 'lng'] as const).map((k) => (
            <label key={k}>
              {k === 'lat' ? 'Latitude' : 'Longitude'}
              <input
                className={field}
                type="number"
                step="any"
                min={k === 'lat' ? -90 : -180}
                max={k === 'lat' ? 90 : 180}
                value={value[k]}
                onChange={(e) => {
                  setCatalogLabel(null);
                  setSuggest(false);
                  updatePoint({ ...value, label: value.label.trim() || (pointLabel ?? name), [k]: e.target.value });
                }}
              />
            </label>
          ))}
        </div>
      )}
      {(message || searchMessage) && <p role="status">{message || searchMessage}</p>}
    </fieldset>
  );
}
