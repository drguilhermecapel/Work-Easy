import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { inputClass, secondaryButton } from '../ui/classes';
import { toAppError } from '../../lib/errors';
import { searchWorldPlaces, type WorldPlace } from '../../services/rideLocalMap';

/** A point of the direct ride entry: what the person reads, where it is, and its coordinates. */
export interface WorldPoint {
  label: string;
  /** District, city, state, country; '' for a point that came without an address. */
  context: string;
  lat: number;
  lng: number;
}

const SEARCH_DOWN = 'A busca de endereços está indisponível agora. Use a sua posição ou informe as coordenadas.';
const TOO_MANY = 'Muitas buscas em pouco tempo. Aguarde um minuto e tente de novo.';
const NOTHING = 'Nenhum endereço encontrado. Confira o texto ou acrescente a cidade.';
const HERE = 'Minha posição';

/**
 * The external search starts only when the person asks for it after reading the notice.
 * Device and manual coordinates stay on this page, with no reverse geocoding. Nothing typed
 * becomes a point by itself; the person chooses a result or supplies coordinates.
 */
export function WorldPointInput({ name, value, onChange, near, initialText = '' }: {
  /** "Embarque" or "Destino": the legend, and part of the names of the controls. */
  name: string;
  value: WorldPoint | null;
  onChange: (point: WorldPoint | null) => void;
  /** Rounded before transmission to rank suggestions near the other end of the trip. */
  near?: { lat: number; lng: number } | null;
  /** Text the person already typed elsewhere (the Home's "Para onde?"): it fills the field, and nothing is searched until they ask. */
  initialText?: string;
}) {
  const id = useId();
  const [text, setText] = useState(initialText);
  const [choices, setChoices] = useState<WorldPlace[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState('');
  const [manual, setManual] = useState(false);
  const [coords, setCoords] = useState({ lat: '', lng: '' });
  const [locating, setLocating] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const refocus = useRef(false);
  // Drop any search or device answer after another choice, an edit or unmount.
  const request = useRef<symbol | null>(null);
  useLayoutEffect(() => () => { request.current = null; }, [name, value]);
  useEffect(() => {
    if (refocus.current && !value) {
      refocus.current = false;
      field.current?.focus();
    }
  }, [value]);
  const query = text.trim();
  const searchPlaces = () => {
    if (value || searching || query.length < 3) return;
    const mine = Symbol();
    request.current = mine;
    setSearching(true);
    setLocating(false);
    setChoices(null);
    setMessage('');
    // Keep the exact other point out of the request, including WorkEasy's transport.
    const region = near ? { lat: Number(near.lat.toFixed(2)), lng: Number(near.lng.toFixed(2)) } : null;
    void searchWorldPlaces(query, region).then(
      (rows) => {
        if (request.current !== mine) return;
        request.current = null;
        setSearching(false);
        setChoices(rows);
        setMessage(rows.length ? '' : NOTHING);
      },
      (error: unknown) => {
        if (request.current !== mine) return;
        request.current = null;
        setSearching(false);
        setChoices(null);
        setMessage(toAppError(error).code === 'rate_limited' ? TOO_MANY : SEARCH_DOWN);
      },
    );
  };

  const choose = (point: WorldPoint) => {
    request.current = null;
    setSearching(false);
    setLocating(false);
    setChoices(null);
    setMessage('');
    setManual(false);
    onChange(point);
  };
  const usePosition = () => {
    request.current = null;
    setSearching(false);
    setChoices(null);
    setMessage('');
    if (!navigator.geolocation) {
      setMessage('Posição indisponível neste aparelho. Digite o endereço.');
      return;
    }
    const mine = Symbol();
    request.current = mine;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (request.current !== mine) return;
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        choose({ label: HERE, context: '', lat, lng });
      },
      () => {
        if (request.current !== mine) return;
        request.current = null;
        setLocating(false);
        setMessage('Não foi possível ler a posição. Digite o endereço.');
      },
      { maximumAge: 0, timeout: 10000 },
    );
  };
  const useCoordinates = () => {
    const lat = Number(coords.lat.replace(',', '.'));
    const lng = Number(coords.lng.replace(',', '.'));
    if (!coords.lat.trim() || !coords.lng.trim() || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      setMessage('Confira a latitude (de -90 a 90) e a longitude (de -180 a 180).');
      return;
    }
    choose({ label: name, context: '', lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
  };

  return (
    <fieldset className="space-y-2 rounded-xl border border-gray-200 p-3">
      <legend className="px-1 font-semibold">{name}</legend>
      {value ? (
        <p>
          <strong>{value.label}</strong>
          <span className="block text-sm text-gray-600">
            {value.context || `Latitude ${value.lat.toFixed(6)}, longitude ${value.lng.toFixed(6)}`}
          </span>
          <button
            type="button"
            className={secondaryButton + ' mt-2'}
            aria-label={'Trocar o ponto de ' + name.toLowerCase()}
            onClick={() => {
              refocus.current = true;
              setText('');
              setChoices(null);
              onChange(null);
            }}
          >
            Trocar
          </button>
        </p>
      ) : (
        <>
          <label htmlFor={id} className="block text-sm font-medium text-gray-700">
            Endereço, lugar ou ponto de encontro
          </label>
          <input
            ref={field}
            id={id}
            type="text"
            autoComplete="off"
            maxLength={120}
            placeholder="Rua e número, cidade"
            className={inputClass}
            value={text}
            aria-describedby={id + '-search-notice'}
            onChange={(event) => {
              request.current = null;
              setLocating(false);
              setSearching(false);
              setText(event.target.value);
              setChoices(null);
              setMessage('');
            }}
          />
          <p id={id + '-search-notice'} className="text-sm text-gray-600">
            Ao buscar, a WorkEasy envia ao Photon o texto deste campo e, se já houver outro ponto escolhido,
            sua região aproximada, com coordenadas arredondadas a duas casas decimais. Usar sua posição ou
            informar coordenadas dispensa essa consulta externa.
          </p>
          <button type="button" className={secondaryButton} disabled={searching || query.length < 3} onClick={searchPlaces}>
            Buscar endereço com Photon
          </button>
          {choices && choices.length > 0 && (
            <ul aria-label={'Sugestões de ' + name.toLowerCase()} className="space-y-1">
              {choices.map((place, index) => (
                <li key={place.osm_type + place.osm_id + ':' + index}>
                  <button
                    type="button"
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-left hover:bg-gray-50 max-sm:min-h-11"
                    onClick={() => choose({ label: place.label, context: place.context, lat: place.lat, lng: place.lng })}
                  >
                    <span className="font-semibold">{place.label}</span>
                    {place.context && <span className="block text-sm text-gray-600">{place.context}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryButton} disabled={locating} onClick={usePosition}>
              {locating ? 'Lendo a posição…' : 'Usar minha posição'}
            </button>
            <button type="button" className={secondaryButton} aria-expanded={manual} onClick={() => {
              request.current = null;
              setSearching(false);
              setLocating(false);
              setChoices(null);
              setMessage('');
              setManual(!manual);
            }}>
              Informar coordenadas
            </button>
          </div>
          {manual && (
            <div className="grid grid-cols-2 gap-2">
              {(['lat', 'lng'] as const).map((key) => (
                <label key={key} className="text-sm">
                  {key === 'lat' ? 'Latitude' : 'Longitude'}
                  <input
                    className={inputClass}
                    inputMode="decimal"
                    value={coords[key]}
                    onChange={(event) => {
                      request.current = null;
                      setLocating(false);
                      setSearching(false);
                      setChoices(null);
                      setMessage('');
                      setCoords({ ...coords, [key]: event.target.value });
                    }}
                  />
                </label>
              ))}
              <button type="button" className={secondaryButton + ' col-span-2'} onClick={useCoordinates}>
                Usar estas coordenadas
              </button>
            </div>
          )}
        </>
      )}
      <p role="status" className="text-sm">
        {searching && !message ? 'Buscando endereços…' : message}
      </p>
    </fieldset>
  );
}
