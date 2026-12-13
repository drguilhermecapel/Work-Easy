import { useEffect, useId, useRef, useState } from 'react';
import { inputClass, secondaryButton } from '../ui/classes';
import { toAppError } from '../../lib/errors';
import { reverseWorldPlace, searchWorldPlaces, type WorldPlace } from '../../services/rideLocalMap';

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
 * One address of the direct ride entry: any address in the world, searched as the person types
 * (the server asks the geocoder; this page talks to no third party). The person always chooses a
 * suggestion: nothing typed becomes a point by itself. The position of the device and typed
 * coordinates are the ways around a search that is down or does not know the place.
 */
export function WorldPointInput({ name, value, onChange, near }: {
  /** "Embarque" or "Destino": the legend, and part of the names of the controls. */
  name: string;
  value: WorldPoint | null;
  onChange: (point: WorldPoint | null) => void;
  /** Ranks the suggestions nearest to this point first (the other end of the trip, when chosen). */
  near?: { lat: number; lng: number } | null;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [choices, setChoices] = useState<WorldPlace[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState('');
  const [manual, setManual] = useState(false);
  const [coords, setCoords] = useState({ lat: '', lng: '' });
  const [locating, setLocating] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const refocus = useRef(false);
  // Geolocation cannot be cancelled: an answer that arrives after the point changed is dropped.
  const request = useRef<symbol | null>(null);
  const nearLat = near?.lat;
  const nearLng = near?.lng;
  useEffect(() => {
    if (refocus.current && !value) {
      refocus.current = false;
      field.current?.focus();
    }
  }, [value]);
  const query = text.trim();
  useEffect(() => {
    if (value || query.length < 3) return;
    let active = true;
    const timer = setTimeout(() => {
      setSearching(true);
      void searchWorldPlaces(query, nearLat !== undefined && nearLng !== undefined ? { lat: nearLat, lng: nearLng } : null).then(
        (rows) => {
          if (!active) return;
          setSearching(false);
          setChoices(rows);
          setMessage(rows.length ? '' : NOTHING);
        },
        (error: unknown) => {
          if (!active) return;
          setSearching(false);
          setChoices(null);
          setMessage(toAppError(error).code === 'rate_limited' ? TOO_MANY : SEARCH_DOWN);
        },
      );
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [value, query, nearLat, nearLng]);

  const choose = (point: WorldPoint) => {
    request.current = null;
    setChoices(null);
    setMessage('');
    setManual(false);
    onChange(point);
  };
  const usePosition = () => {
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
        // The address of the spot is only a nicer label: without it the point is still usable.
        void reverseWorldPlace({ lat, lng }).then((place) => place, () => null).then((place) => {
          if (request.current !== mine) return;
          setLocating(false);
          choose({ label: place?.label ?? HERE, context: place?.context ?? '', lat, lng });
        });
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
    choose({ label: query || name, context: '', lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
  };

  return (
    <fieldset className="space-y-2 rounded-xl border border-gray-200 p-3">
      <legend className="px-1 font-semibold">{name}</legend>
      {value ? (
        <p>
          <strong>{value.label}</strong>
          {value.context && <span className="block text-sm text-gray-600">{value.context}</span>}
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
            onChange={(event) => {
              request.current = null;
              setLocating(false);
              setText(event.target.value);
              setChoices(null);
              setMessage('');
            }}
          />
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
            <button type="button" className={secondaryButton} aria-expanded={manual} onClick={() => setManual(!manual)}>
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
                    onChange={(event) => setCoords({ ...coords, [key]: event.target.value })}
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
