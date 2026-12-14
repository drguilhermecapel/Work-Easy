import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { LocalRideMap } from './LocalRideMap';
import { toRidePoint, type Draft, type RidePoint } from '../../services/rideRoutes';
import {
  listMyRidePlaces,
  searchRidePlaces,
  searchWorldPlaces,
  storeRidePlace,
  forgetRidePlace,
  type SavedPlace,
} from '../../services/rideLocalMap';
const field = 'w-full rounded-lg border border-slate-300 p-2';
const button = 'rounded-lg border border-slate-300 px-3 py-2 font-semibold';
const MISSING = 'Escolha uma sugestão ou marque o ponto no mapa.';
type Choice = RidePoint & { osm_type: string; osm_id: number; area: string };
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
  /** The region the chosen place came with (search suggestions only); null whenever the point changes any other way. */
  onArea?: (area: string | null) => void;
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
  const [suggest, setSuggest] = useState(searchInitialLabel);

  const [showMap, setShowMap] = useState(false);
  const [catalogLabel, setCatalogLabel] = useState<string | null>(null);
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

  function updatePoint(point: Draft, fromArea: string | null = null) {
    positionRequest.current = null;
    externalRequest.current = null;
    setExternal(null);
    setCatalog(null);
    setMessage('');
    set(point);
    onArea?.(fromArea);
  }
  const select = (p: RidePoint, fromArea: string | null = null) => {
    updatePoint({ label: p.label, lat: String(p.lat), lng: String(p.lng) }, fromArea);
    setCatalogLabel(p.label);
    setSuggest(false);
  };
  const reloadPlaces = () => listMyRidePlaces().then(setSaved);
  // Results belong to the current point, including resets performed by its parent.
  const scope = JSON.stringify([name, area ?? null, value.label, value.lat, value.lng]);
  const [shownScope, setShownScope] = useState(scope);
  if (shownScope !== scope) {
    setShownScope(scope);
    setCatalog(null);
    setExternal(null);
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
      // The catalog can complete while Photon is still pending.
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
    if (searching || value.label.trim().length < 3) return;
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
          ? [{ label: p.label, lat: p.lat, lng: p.lng, osm_type: p.osm_type, osm_id: p.osm_id, area: p.area }] : []));
        setExternal({ scope, rows: found, failed: false, pending: false });
      },
      () => {
        if (externalRequest.current !== request) return;
        externalRequest.current = null;
        setExternal({ scope, rows: [], failed: true, pending: false });
      },
    );
  }
  return (
    <fieldset className="space-y-2 rounded border p-3">
      <legend>{name}</legend>
      {!locked && (
        <>
          <label className="block">
            Endereço ou ponto de encontro
            <input
              ref={search}
              className={field}
              required
              minLength={3}
              maxLength={180}
              value={value.label}
              aria-describedby={notice}
              onInvalid={() => setMessage(MISSING)}
              onChange={(e) => {
                setSuggest(true);
                updatePoint(
                  catalogLabel !== null
                    ? { label: e.target.value, lat: '', lng: '' }
                    : { ...value, label: e.target.value },
                );
                setCatalogLabel(null);
              }}
            />
          </label>
          <p id={notice} className="text-sm text-gray-600">
            Durante a digitação, a WorkEasy consulta seu catálogo. Ao buscar com Photon, envia o texto deste
            campo ao serviço externo. Você também pode usar o mapa, sua posição ou coordenadas sem essa busca.
          </p>
          <button type="button" className={button} disabled={searching || value.label.trim().length < 3} aria-busy={searching} onClick={searchExternal}>
            Buscar endereço com Photon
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
              updatePoint({ label: '', lat: '', lng: '' });
            }}
          >
            Trocar
          </button>
        </p>
      )}
      {choices.length > 0 && (
        <ul aria-label={'Sugestões de ' + name} className="space-y-2">
          {choices.map((p) => {
            // Places with the same name in the same region are told apart by their order, never by coordinates.
            const twins = choices.filter((other) => sameName(other, p));
            return (
              <li key={p.osm_type + p.osm_id}>
                <button type="button" className={button} onClick={() => select(p, p.area)}>
                  {p.label} · {p.area}
                  {twins.length > 1 && ` · opção ${twins.indexOf(p) + 1} de ${twins.length}`}
                </button>
              </li>
            );
          })}
          {choices.some((p) => choices.some((other) => other !== p && sameName(other, p))) && (
            <li>Há lugares com o mesmo nome. Depois de escolher, confira o pino em “Ajustar pino no mapa”.</li>
          )}
        </ul>
      )}
      <button type="button" className={button} onClick={() => setShowMap(!showMap)}>
        {showMap ? 'Fechar mapa' : 'Ajustar pino no mapa'}
      </button>
      {showMap && (
        <LocalRideMap
          label={'Ajustar ' + name}
          points={
            value.lat && value.lng
              ? [{ lat: Number(value.lat), lng: Number(value.lng), label: value.label }]
              : []
          }
          onPick={(p) => {
            updatePoint({ label: value.label || (pointLabel ?? name), lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) });
            setCatalogLabel(null);
            setSuggest(false);
          }}
        />
      )}
      <button
        type="button"
        className={button}
        onClick={() => {
          setExpanded(!expanded);
          if (!expanded)
            void reloadPlaces().catch(() => setMessage('Não foi possível consultar os seus lugares.'));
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
                  positionRequest.current = null;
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
      <button type="button" className={button} aria-expanded={manual} onClick={() => setManual(!manual)}>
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
                  updatePoint({ ...value, [k]: e.target.value });
                }}
              />
            </label>
          ))}
        </div>
      )}
      <button
        type="button"
        className={button}
        onClick={() => {
          externalRequest.current = null;
          setExternal(null);
          setSuggest(false);
          const request = Symbol();
          positionRequest.current = request;
          setMessage('');
          if (!navigator.geolocation) {
            setMessage('Posição indisponível neste aparelho. ' + MISSING);
            return;
          }
          navigator.geolocation.getCurrentPosition(
            (p) => {
              if (positionRequest.current !== request) return;
              setCatalogLabel(null);
              setSuggest(false);
              updatePoint({
                label: value.label || (pointLabel ?? name),
                lat: String(p.coords.latitude),
                lng: String(p.coords.longitude),
              });
              setMessage('Posição preenchida. Confira antes de enviar.');
            },
            () => {
              if (positionRequest.current !== request) return;
              positionRequest.current = null;
              setMessage('Posição indisponível. ' + MISSING);
            },
            { maximumAge: 0, timeout: 10000 },
          );
        }}
      >
        Usar minha posição neste ponto
      </button>
      {(message || searchMessage) && <p role="status">{message || searchMessage}</p>}
    </fieldset>
  );
}
