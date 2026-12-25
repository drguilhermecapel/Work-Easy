import { describe, expect, it } from 'vitest';
import { legalDocsFor } from '../../config/legal';
import staticPages from '../../data/static-pages.json';
import { inTask } from '../../lib/inTask';

// In the middle of a task the footer is short (components/SiteFooter.tsx) and the notice of a new version waits (components/PwaUpdateNotice.tsx).

describe('the screens where somebody is in the middle of something', () => {
  it('are the screen of the task and every screen under it', () => {
    const inside = ['/pedido', '/pedidos/42', '/orcamento/abc', '/agendar/ana', '/meus-servicos', '/atendimentos/42/mobilidade', '/entrar', '/entrar/', '/conta', '/pro', '/pro/cadastro', '/motorista/cadastro', '/corridas'];
    expect(inside.filter(path => !inTask(path))).toEqual([]);
  });

  it('are not the pages to read, nor an address that only has the same letters', () => {
    const pages = [...staticPages.map(page => page.path), ...legalDocsFor('BR').map(doc => doc.route)];
    const outside = [...pages, '/', '/categorias', '/servicos/motorista', '/p/ana', '/profile/me', '/profissional/ana', '/contato'];
    expect(outside.filter(inTask)).toEqual([]);
  });
});
