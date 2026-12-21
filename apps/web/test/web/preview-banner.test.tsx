import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PreviewBanner from '../../components/PreviewBanner';
import { previa } from '../../copy/comum/previa';

// The preview strip (plan FD-02) shows only in a build made with VITE_PREVIEW=1. AppShell gates it with the same
// build-time constant, so the bundler drops it from the production build (no growth of the initial load).

afterEach(() => vi.unstubAllEnvs());

describe('faixa de prévia', () => {
  it('aparece com VITE_PREVIEW=1', () => {
    vi.stubEnv('VITE_PREVIEW', '1');
    render(<PreviewBanner />);
    expect(screen.getByRole('note')).toHaveTextContent(previa.faixa);
    expect(screen.getByRole('complementary', { name: previa.rotulo })).toBeInTheDocument();
  });

  it.each(['', '0', 'true', 'sim'])('não aparece com VITE_PREVIEW=%j', value => {
    vi.stubEnv('VITE_PREVIEW', value);
    const { container } = render(<PreviewBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('não aparece sem a variável (build de produção)', () => {
    vi.stubEnv('VITE_PREVIEW', undefined);
    const { container } = render(<PreviewBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('o AppShell só monta a faixa atrás da constante de build', () => {
    const shell = readFileSync(join(process.cwd(), 'AppShell.tsx'), 'utf8');
    expect(shell).toMatch(/\{import\.meta\.env\.VITE_PREVIEW === '1' && <PreviewBanner \/>\}/);
    expect(shell.match(/<PreviewBanner/g)).toHaveLength(1);
  });

  it('o texto da faixa é o combinado no plano', () => {
    expect(previa.faixa).toBe('Prévia — dados de teste');
  });
});
