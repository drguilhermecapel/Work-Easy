import { describe, expect, it } from 'vitest';
import { OCCUPATIONS } from '../../catalog';
import neighborhoods from '../../data/neighborhoods.json';
import { todayInSaoPaulo } from '../../lib/timezone';
import {
  EMPTY_GUIDED,
  buildDescription,
  dayOptions,
  namedService,
  openedBy,
  toldText,
  wantedDay,
  whenText,
  whenToKeep,
  type GuidedDraft,
} from '../../pages/cliente/pedidoGuiadoModel';
import { DESCRIPTION_MAX, DESCRIPTION_MIN } from '../../services/requests';

// The words and the days of the guided request (plan SC-05), without a screen.
const draft = (changes: Partial<GuidedDraft>): GuidedDraft => ({ ...EMPTY_GUIDED, ...changes });
const labels = (today: string) => dayOptions(today).map(option => option.label);

describe('the days offered by name', () => {
  it('is one week from today, each day of the week once', () => {
    expect(labels('2026-12-25')).toEqual(['Hoje, sexta', 'Amanhã, sábado', 'Domingo, 27', 'Segunda, 28', 'Terça, 29', 'Quarta, 30', 'Quinta, 31']);
  });

  it('crosses the turn of the month and of the year', () => {
    expect(labels('2027-02-26')).toEqual(['Hoje, sexta', 'Amanhã, sábado', 'Domingo, 28', 'Segunda, 1', 'Terça, 2', 'Quarta, 3', 'Quinta, 4']);
    expect(dayOptions('2026-12-29').map(option => option.day)).toEqual([
      '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04',
    ]);
  });

  it('is still today late at night in São Paulo, when the day in UTC is another one', () => {
    const today = todayInSaoPaulo(new Date('2027-01-01T02:30:00Z'));
    expect(dayOptions(today).slice(0, 2)).toEqual([
      { day: '2026-12-31', label: 'Hoje, quinta' },
      { day: '2027-01-01', label: 'Amanhã, sexta' },
    ]);
  });
});

describe('the words of the day', () => {
  const day = (day: string, period: GuidedDraft['period'], today: string) => whenText({ when: 'day', day, period }, today);

  it('says today, tomorrow and the days by name, without a year that is obvious', () => {
    expect(day('2026-12-25', 'tarde', '2026-12-25')).toBe('Hoje, 25/12, à tarde');
    expect(day('2026-12-26', 'qualquer', '2026-12-25')).toBe('Amanhã, 26/12, em qualquer horário');
    expect(day('2026-12-26', 'manha', '2026-12-24')).toBe('Sábado, 26/12, de manhã');
    // The next year, in less than a week, needs no year either; farther than that it does
    expect(day('2027-01-02', 'manha', '2026-12-29')).toBe('Sábado, 02/01, de manhã');
    expect(day('2027-02-10', 'noite', '2026-12-25')).toBe('Quarta, 10/02/2027, à noite');
    expect(day('2026-11-30', 'manha', '2026-03-01')).toBe('Segunda, 30/11, de manhã');
    expect(whenText({ when: 'asap', day: '', period: 'manha' }, '2026-12-25')).toBe('O quanto antes');
  });

  it('keeps the day by its name in the request, which is read on other days', () => {
    const kept = (day: string, today: string) => whenToKeep({ when: 'day', day, period: 'tarde' }, today);
    expect(kept('2026-12-25', '2026-12-25')).toBe('Sexta, 25/12, à tarde');
    expect(kept('2026-12-26', '2026-12-25')).toBe('Sábado, 26/12, à tarde');
    expect(kept('2027-02-10', '2026-12-25')).toBe('Quarta, 10/02/2027, à tarde');
    expect(whenToKeep({ when: 'now', day: '', period: 'qualquer' }, '2026-12-25')).toBe('Agora');
  });

  it('has no words for a day that has passed or was not chosen', () => {
    expect(day('2026-12-24', 'manha', '2026-12-25')).toBe('');
    expect(day('', 'manha', '2026-12-25')).toBe('');
    expect(wantedDay({ when: 'day', day: '2026-12-24' }, '2026-12-25')).toBeNull();
    expect(wantedDay({ when: 'asap', day: '' }, '2026-12-25')).toBe('2026-12-25');
  });
});

describe('what the person wrote', () => {
  it('does not count the name of the service, or its beginning', () => {
    for (const phrase of ['Diarista', 'diarista ', 'diar', '']) expect(toldText(draft({ phrase }), 'Diarista')).toBe('');
    expect(toldText(draft({ phrase: ' faxina de mudança ' }), 'Diarista')).toBe('faxina de mudança');
  });

  it('sends the box as it is, also after the first question is answered again', () => {
    const phrase = 'minha pia está vazando';
    const told = { of: phrase, text: `${phrase}, moro no terceiro andar` };
    expect(toldText(draft({ phrase, told }), 'Encanador')).toBe(told.text);
    expect(toldText(draft({ phrase, told: { of: phrase, text: '' } }), 'Encanador')).toBe('');
    // Other words take the place of the old ones, and the rest of the box stays
    expect(toldText(draft({ phrase: 'o chuveiro queimou', told }), 'Eletricista')).toBe('o chuveiro queimou, moro no terceiro andar');
    expect(toldText(draft({ phrase: 'faxina pesada', told: { of: '', text: 'apartamento de dois quartos' } }), 'Diarista')).toBe(
      'faxina pesada\napartamento de dois quartos',
    );
    // Choosing the service by its name says nothing new
    expect(toldText(draft({ phrase: 'encanador', told }), 'Encanador')).toBe(told.text);
  });

  it('becomes the description, completed with the service and the place when it is short', () => {
    const place = 'Vila Madalena (Pinheiros)';
    expect(buildDescription(draft({ phrase: 'minha pia está vazando' }), 'Encanador', place)).toBe('minha pia está vazando');
    expect(buildDescription(draft({ phrase: 'faxina' }), 'Diarista', place)).toBe('Diarista em Vila Madalena (Pinheiros).\nfaxina');
    expect(buildDescription(draft({ when: 'day', day: '2026-12-26' }), 'Diarista', place)).toBe('Diarista em Vila Madalena (Pinheiros).');
    expect(buildDescription(draft({ phrase: 'x'.repeat(DESCRIPTION_MAX + 50) }), 'Diarista', place)).toHaveLength(DESCRIPTION_MAX);
  });

  it('always opens with the line of the app when she has her own name for the bairro: only that line keeps it', () => {
    const asked = (phrase: string) => buildDescription(draft({ phrase, known: 'Vila Madalena' }), 'Encanador', 'Vila Madalena (Pinheiros)');
    expect(asked('minha pia está vazando')).toBe('Encanador em Vila Madalena (Pinheiros).\nminha pia está vazando');
    expect(asked('x'.repeat(DESCRIPTION_MAX))).toHaveLength(DESCRIPTION_MAX);
  });

  it('is within the bounds of the database for every service in every district', () => {
    const shortest = neighborhoods.map(item => item.name).reduce((a, b) => (b.length < a.length ? b : a));
    const longest = neighborhoods.map(item => item.name).reduce((a, b) => (b.length > a.length ? b : a));
    const lengths = OCCUPATIONS.flatMap(item => [shortest, longest].map(place => buildDescription(EMPTY_GUIDED, item.name, place).length));
    expect(Math.min(...lengths)).toBeGreaterThanOrEqual(DESCRIPTION_MIN);
    expect(Math.max(...lengths)).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(buildDescription(EMPTY_GUIDED, 'DJ', 'Sé')).toBe('Pedido de DJ em Sé.');
  });
});

describe('a link that opens the request', () => {
  const where = { neighborhood: 'nb-1', neighborhoodName: 'Pinheiros', known: 'Vila Madalena', when: 'day' as const, day: '2026-12-26', period: 'manha' as const };

  it('answers the first question and keeps where, when and the name', () => {
    const old = draft({ ...where, occupationSlug: 'encanador', phrase: 'pia vazando', told: { of: 'pia vazando', text: 'pia vazando muito' }, question: 'Tem água?', name: 'Maria' });
    expect(openedBy(old, 'diarista', undefined)).toEqual({ ...EMPTY_GUIDED, ...where, name: 'Maria', occupationSlug: 'diarista' });
    expect(openedBy(old, 'diarista', 'fachina').phrase).toBe('fachina');
  });

  it('changes nothing for the same service, and takes new words', () => {
    const old = draft({ ...where, occupationSlug: 'diarista', phrase: 'faxina' });
    expect(openedBy(old, 'diarista', undefined)).toBe(old);
    expect(openedBy(old, undefined, undefined)).toBe(old);
    expect(openedBy(old, 'diarista', 'faxina de mudança')).toEqual({ ...old, phrase: 'faxina de mudança', question: undefined });
  });

  it('asks for the service again when only words come, unless they are its name', () => {
    const old = draft({ ...where, occupationSlug: 'encanador' });
    expect(openedBy(old, undefined, 'fachina')).toMatchObject({ ...where, phrase: 'fachina', occupationSlug: '' });
    expect(openedBy(old, undefined, 'diarista')).toMatchObject({ phrase: 'diarista', occupationSlug: 'diarista' });
  });

  it('takes as the name of a service only the whole name', () => {
    expect(namedService('  DIARISTA ')?.slug).toBe('diarista');
    expect(namedService('diarist')).toBeUndefined();
    expect(namedService('')).toBeUndefined();
    // Who drives comes by the screens of the ride, never by a request
    for (const name of ['Taxista', 'Mototaxista', 'Motorista de aplicativo']) expect(namedService(name), name).toBeUndefined();
  });
});
