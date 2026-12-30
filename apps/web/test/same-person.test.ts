import { describe, expect, it } from 'vitest';
import { samePerson } from '../lib/samePerson';

describe('samePerson', () => {
  it.each([
    ['Carlos Dias', 'Carlos Diaz'],
    ['Carlos Dias', 'carlos dias '],
    ['Joao Silva', 'João Silva'],
    ['Carlos Dias', 'Carlos'],
    ['Seu Carlos', 'Carlos Dias'],
    ['Carlos D.', 'Carlos Dias'],
    ['Carlos Dias', 'Carlos Eduardo Dias'],
    ['Maria Souza Lima', 'Maria Lima'],
    ['Maria da Silva', 'Maria Silva'],
    ['Daniel Rcha', 'Daniel Rocha'],
    ['Ana Sousa', 'Ana Souza'],
    ['Crlos Dias', 'Carlos Dias'],
    ['Calros Dias', 'Carlos Dias'],
    ['Carlos Días', 'Carlos Diaz'],
  ])('%s and %s are the same person', (one, other) => {
    expect([samePerson(one, other), samePerson(other, one)]).toEqual([true, true]);
  });
  it.each([
    ['Carlos Dias', 'Carlos Souza'],
    ['Carlos Eduardo Dias', 'Carlos Souza'],
    ['Ana da Silva', 'Ana de Souza'],
    ['Maria Pereira', 'Maria Ferreira'],
    ['José Martins', 'José Martinez'],
    ['Carlos D.', 'Carlos Souza'],
    ['Ana Maria', 'Maria'],
    ['Daniel', 'Daniela'],
    ['Daniel Lima', 'Daniela Lima'],
    ['Mário Lima', 'Maria Lima'],
    ['Crlos', 'Carlos'],
    ['Crlos Dias', 'Carlos Souza'],
    ['Ana Lima', 'Bruno Lima'],
    ['Ana', ''],
    ['', ''],
  ])('%s and %s are not', (one, other) => {
    expect([samePerson(one, other), samePerson(other, one)]).toEqual([false, false]);
  });
});
