import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { situacaoCliente } from '../../copy/cliente/atendimento';

// Plan SC-10, item 5: one name per idea for the client. The texts a client reads use the glossary in
// copy/cliente/atendimento.ts, never the words of the money engine.
const dir = join(__dirname, '../../copy/cliente');
const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const FORBIDDEN = /liberar|liberad|contest|cobran|repasse|provedor|plataforma configurada/;

describe('client glossary (plan SC-10)', () => {
  it('the client texts do not use the words of the money engine', () => {
    const hits = readdirSync(dir)
      .filter(name => name.endsWith('.ts'))
      .flatMap(name =>
        readFileSync(join(dir, name), 'utf8')
          .split('\n')
          .filter(line => !line.trim().startsWith('//') && !line.trim().startsWith('*') && FORBIDDEN.test(fold(line)))
          .map(line => `${name}: ${line.trim()}`),
      );
    expect(hits).toEqual([]);
  });

  it('a client reads at most 8 status labels', () => {
    expect(new Set(Object.values(situacaoCliente)).size).toBeLessThanOrEqual(8);
  });
});
