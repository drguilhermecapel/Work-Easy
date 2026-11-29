import type { TransitLineKind, TransitRegistry } from '../../services/rideTransit';

export const TRANSIT_KINDS: Record<string, string> = { transit_info: 'Informação de linhas', transit_ticket: 'Bilhetes', bike: 'Bicicletas', scooter: 'Patinetes', boat: 'Barcos' };
export const LINE_KINDS: Record<TransitLineKind, string> = { bus: 'Ônibus', metro: 'Metrô', train: 'Trem', boat: 'Barco' };
export const lineChoices = (data: TransitRegistry) => data.lines.map((l) => ({ value: l.id, label: `${l.code} · ${l.name}` }));
export const lineName = (data: TransitRegistry, id: string) => lineChoices(data).find((l) => l.value === id)?.label ?? 'Linha indisponível';
