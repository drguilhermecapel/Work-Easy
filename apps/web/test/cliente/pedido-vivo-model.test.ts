import { describe, expect, it } from 'vitest';
import { OCCUPATIONS } from '../../catalog';
import { chosenDay } from '../../pages/cliente/meusServicosList';
import { descriptionOf, momentOf, placeName, whenInWords, writtenWords } from '../../pages/cliente/pedidoVivoModel';
import { DESCRIPTION_MAX, DESCRIPTION_MIN, type RequestLiveStatus } from '../../services/requests';

const NOW = Date.parse('2030-01-02T12:00:00Z');
const open = { status: 'open', expires_at: '2030-01-08T12:00:00Z' } as const;
const live = (patch: Partial<RequestLiveStatus> = {}): RequestLiveStatus => ({
  ...open,
  notified: 3,
  proposals: 0,
  eligible: 'few',
  renotify_after: '2030-01-03T11:59:00Z',
  call: null,
  ...patch,
});

describe('the moment of a request', () => {
  it.each([
    ['nobody', live({ notified: 0, eligible: 'none' }), false],
    // Whoever was told may still answer, even if nobody else can be told now
    ['waiting', live({ eligible: 'none' }), false],
    ['waiting', live({ notified: 0 }), false],
    ['waiting', null, false],
    ['quiet', live({ renotify_after: '2030-01-02T12:00:00Z' }), false],
    ['answered', live({ renotify_after: '2030-01-02T12:00:00Z' }), true],
    ['answered', live({ notified: 0, eligible: 'none' }), true],
  ] as const)('is %s while it is open', (moment, status, toChoose) => {
    expect(momentOf(open, status, toChoose, NOW)).toBe(moment);
  });

  it('is over from its last moment on, before the database says so', () => {
    expect(momentOf({ ...open, expires_at: '2030-01-02T12:00:01Z' }, live(), false, NOW)).toBe('waiting');
    expect(momentOf({ ...open, expires_at: '2030-01-02T12:00:00Z' }, live(), true, NOW)).toBe('closed');
  });

  it.each(['matched', 'closed', 'canceled'] as const)('follows the database when it is %s', status => {
    expect(momentOf({ ...open, status }, live(), true, NOW)).toBe(status);
  });
});

describe('the day of a request, in words', () => {
  it('is the chosen day with its period', () => {
    expect(whenInWords({ wanted_day: '2026-12-26', wanted_period: 'manha', preferred_dates: 'Dia 26/12/2026, de manhã' })).toBe('sábado, 26/12, de manhã');
    expect(whenInWords({ wanted_day: '2026-12-26', wanted_period: 'qualquer', preferred_dates: null })).toBe('sábado, 26/12, em qualquer horário');
  });

  it('is what the request says when no day was chosen: "O quanto antes" keeps the day it was made on', () => {
    const asap = { wanted_day: '2026-12-25', wanted_period: null, preferred_dates: 'O quanto antes' };
    expect(chosenDay(asap)).toBeNull();
    expect(whenInWords(asap)).toBe('O quanto antes');
    expect(whenInWords({ wanted_day: null, wanted_period: null, preferred_dates: 'Sábado de manhã' })).toBe('Sábado de manhã');
    expect(whenInWords({ wanted_day: null, wanted_period: null, preferred_dates: null })).toBe('');
  });
});

describe('what the person wrote', () => {
  const written = (description: string) => writtenWords(description, 'Diarista', 'Pinheiros');

  it.each([
    'Diarista em Pinheiros. Dia 26/12/2026, de manhã.',
    'Diarista em Pinheiros. Hoje (25/12/2026), à noite.',
    'Diarista em Pinheiros. Amanhã (26/12/2026), em qualquer horário.',
    'Diarista em Pinheiros. O quanto antes.',
    'Diarista em Pinheiros. Agora.',
    'Diarista em Pinheiros.',
    'Diarista em Vila Madalena (Pinheiros).',
    'Diarista em Vila Madalena (Pinheiros). Dia 26/12/2026, de manhã.',
  ])('is nothing when the app wrote it all: %s', description => {
    expect(written(description)).toBe('');
    expect(written(`${description}\n2 gatos`)).toBe('2 gatos');
  });

  it.each([
    'Faxina de apartamento de 2 quartos',
    'Diarista em Pinheiros com experiência em vidros.',
    'Diarista em Pinheiros. Prefiro de manhã.',
    'Diarista em Moema.',
    'Preciso de uma Diarista em Pinheiros.',
  ])('stays whole when it only resembles that line: %s', description => {
    expect(written(description)).toBe(description);
  });

  it('leaves out an old day even while the name of the bairro is not known', () => {
    expect(writtenWords('Diarista em Pinheiros. Dia 26/12/2026, de manhã.', 'Diarista', '')).toBe('');
    expect(writtenWords('Diarista em Pinheiros.', 'Diarista', '')).toBe('Diarista em Pinheiros.');
  });

  it.each([
    ['Diarista em Vila Madalena (Pinheiros).', 'Vila Madalena (Pinheiros)'],
    ['Pedido de Diarista em Vila Madalena (Pinheiros).\n2 gatos', 'Vila Madalena (Pinheiros)'],
    ['Diarista em Vila Madalena (Pinheiros). Dia 26/12/2026, de manhã.', 'Vila Madalena (Pinheiros)'],
    ['Diarista em Vila Madalena (Pinheiros).\nminha casa está muito suja', 'Vila Madalena (Pinheiros)'],
    ['Diarista em Pinheiros.', 'Pinheiros'],
    ['Pedido de Diarista.', 'Pinheiros'],
    ['Diarista em Moema.', 'Pinheiros'],
    ['Faxina de apartamento de 2 quartos', 'Pinheiros'],
  ])('leaves the name she used for the bairro: %s', (description, place) => {
    expect(placeName(description, 'Diarista', 'Pinheiros')).toBe(place);
  });

  it('goes to the database as typed, or after a line of the app when it is too short; it comes back the same', () => {
    expect(descriptionOf('Faxina e passar roupa', 'Diarista', 'Pinheiros')).toBe('Faxina e passar roupa');
    for (const words of ['', '2 gatos']) expect(written(descriptionOf(words, 'Diarista', 'Pinheiros'))).toBe(words);
    expect(writtenWords(descriptionOf('2 gatos', 'Diarista', ''), 'Diarista', 'Pinheiros')).toBe('2 gatos');
  });

  it('keeps the line of the app while only that line has her own name for the bairro', () => {
    const own = 'Vila Madalena (Pinheiros)';
    const said = descriptionOf('minha casa está muito suja', 'Diarista', 'Pinheiros', own);
    expect(placeName(said, 'Diarista', 'Pinheiros')).toBe(own);
    expect(written(said)).toBe('minha casa está muito suja');
    // Also while the list of the bairros cannot be read
    expect(writtenWords(said, 'Diarista', '')).toBe('minha casa está muito suja');
    expect(descriptionOf('x'.repeat(DESCRIPTION_MAX), 'Diarista', 'Pinheiros', own)).toHaveLength(DESCRIPTION_MAX);
  });

  it('always reaches the size the database asks for, whatever the service', () => {
    const shortest = Math.min(...OCCUPATIONS.map(occupation => descriptionOf('', occupation.name, '').length));
    expect(shortest).toBeGreaterThanOrEqual(DESCRIPTION_MIN);
  });
});
