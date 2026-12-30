// DD252 contra a stack Supabase REAL (sem mocks): profissão principal e outros serviços, onde procurar (tanto faz, um
// bairro, tantos km) e serviço que saiu do catálogo. O caminho de regras do banco está em supabase/tests/database.
// Assume o mesmo que marketplace-flow.test.ts, e o catálogo com `diarista`, `passadeira` e os bairros Moema e Capão Redondo.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { acceptTerms, expectDenied, expectRule, loadPolicies, makeApprovedProvider, must, type PolicyRow, type ProviderSetup } from './support/domain';
import { World, type TestUser } from './support/world';

const MAIN = 'diarista';
const OTHER = 'passadeira';
const RETIRED = ['adaptacao-para-acessibilidade', 'armador-de-ferro', 'captacao-e-reuso-de-agua-da-chuva'];

describe('vários serviços e busca por lugar contra o Supabase real', () => {
  const world = new World();
  let admin: TestUser;
  let far: ProviderSetup; // em Capão Redondo: diarista e, também, passadeira
  let ironer: ProviderSetup; // em Capão Redondo: só passadeira
  const place: Record<string, string> = {};

  const search = async (occupation: string, options: { from?: string; scope?: string; km?: number } = {}) => {
    const rows = must(
      await world.anon.rpc('search_providers', {
        p_occupation: occupation,
        ...(options.from ? { p_neighborhood: place[options.from] } : {}),
        p_limit: 100,
        ...(options.scope ? { p_scope: options.scope } : {}),
        ...(options.km ? { p_radius_km: options.km } : {}),
      }),
      `busca de ${occupation}`,
    );
    // A pilha local pode ter outras pessoas de outros testes: só as deste arquivo contam
    return rows.filter(row => [far.slug, ironer.slug].includes(row.slug));
  };
  const slugs = (rows: Array<{ slug: string }>) => rows.map(row => row.slug);
  const approve = async (user: TestUser, occupation: string) =>
    must(await admin.client.rpc('admin_set_occupation_approval', { p_provider: user.id, p_occupation: occupation, p_approved: true }), `aprovação de ${occupation}`);

  beforeAll(async () => {
    const policies = await loadPolicies(world.anon);
    const policy = (slug: string): PolicyRow => policies.find(item => item.occupation_slug === slug)!;
    for (const row of must(await world.anon.from('neighborhoods').select('id, slug').in('slug', ['moema', 'capao-redondo']), 'bairros')) place[row.slug] = row.id;
    admin = await world.createAdmin('admin-lugares');
    far = await makeApprovedProvider(world, admin, { label: 'dois-servicos', policy: policy(MAIN), neighborhood: place['capao-redondo'] });
    ironer = await makeApprovedProvider(world, admin, { label: 'passadeira', policy: policy(OTHER), neighborhood: place['capao-redondo'] });
  });
  afterAll(async () => {
    await world.cleanup();
  });

  it('quem acrescenta um serviço só aparece nele depois da aprovação da equipe', async () => {
    const { error } = await far.user.client.rpc('save_my_occupations', { p_primary: MAIN, p_others: [OTHER, MAIN, OTHER] });
    expect(error).toBeNull();
    const mine = must(await far.user.client.from('provider_occupations').select('occupation_slug, is_primary, approved').order('occupation_slug'), 'serviços');
    expect(mine).toEqual([
      { occupation_slug: MAIN, is_primary: true, approved: true },
      { occupation_slug: OTHER, is_primary: false, approved: false },
    ]);
    expect(slugs(await search(OTHER))).toEqual([ironer.slug]);
    await approve(far.user, OTHER);
  });

  it('a busca acha pela principal e pelo outro serviço, cada pessoa uma vez, e a principal vem antes', async () => {
    expect(await search(MAIN)).toEqual([expect.objectContaining({ slug: far.slug, is_primary: true, main_occupation: MAIN, other_occupations: [OTHER] })]);
    const both = await search(OTHER, { from: 'capao-redondo' });
    expect(slugs(both)).toEqual([ironer.slug, far.slug]);
    expect(both[1]).toMatchObject({ is_primary: false, main_occupation: MAIN, other_occupations: [] });
  });

  it('de Moema, "tanto faz" acha quem está em Capão Redondo; só Moema não, e o raio depende da distância', async () => {
    const any = await search(MAIN, { from: 'moema' });
    expect(slugs(any)).toEqual([far.slug]);
    expect(any[0].place_name).toBe('Capão Redondo');
    expect(Number(any[0].distance_km)).toBeGreaterThan(10);
    expect(Number(any[0].distance_km)).toBeLessThan(20);
    expect(await search(MAIN, { from: 'moema', scope: 'place' })).toEqual([]);
    expect(await search(MAIN, { from: 'moema', scope: 'radius', km: 5 })).toEqual([]);
    expect(slugs(await search(MAIN, { from: 'moema', scope: 'radius', km: 20 }))).toEqual([far.slug]);
    expect(slugs(await search(MAIN, { from: 'capao-redondo', scope: 'place' }))).toEqual([far.slug]);
  });

  it('o cadastro novo grava a principal e os outros de uma vez', async () => {
    const user = await world.createUser('cadastro-varios');
    await acceptTerms(user);
    must(
      await user.client.rpc('start_provider', {
        p_display_name: 'Pessoa de Teste', p_occupation: OTHER, p_neighborhood: place.moema, p_coverage: 'bairro', p_others: [MAIN, OTHER],
      }),
      'start_provider',
    );
    const mine = must(await user.client.from('provider_occupations').select('occupation_slug, is_primary').order('is_primary', { ascending: false }), 'serviços');
    expect(mine).toEqual([{ occupation_slug: OTHER, is_primary: true }, { occupation_slug: MAIN, is_primary: false }]);
    // Ninguém mexe no cadastro de outra pessoa
    const others = await user.client.from('provider_occupations').delete().eq('provider_id', far.user.id).select('occupation_slug');
    expect(others.data ?? []).toEqual([]);
    expect(slugs(await search(MAIN))).toEqual([far.slug]);
  });

  it('um visitante não grava serviços', async () => {
    await expectDenied(world.anon.rpc('save_my_occupations', { p_primary: MAIN }));
  });

  it('um serviço que saiu fica no banco, fora da busca e de cadastros novos', async () => {
    const rows = must(await world.anon.from('occupations').select('slug').eq('is_active', false).is('merged_into', null).order('slug'), 'serviços inativos');
    expect(slugs(rows)).toEqual(RETIRED);
    await expectRule(far.user.client.rpc('save_my_occupations', { p_primary: MAIN, p_others: [OTHER, 'azulejista'] }), 'service_retired');
  });

  it('um pedido com o nome de um serviço que virou parte de outro entra no principal (DD253)', async () => {
    const client = await world.createUser('cliente-nome-antigo');
    await acceptTerms(client);
    const request = must(
      await client.client.from('requests')
        .insert({ occupation_slug: 'azulejista', neighborhood_id: place.moema, description: 'Trocar o piso da cozinha, uns dez metros.' })
        .select('occupation_slug').single(),
      'pedido pelo nome antigo',
    );
    expect(request.occupation_slug).toBe('pedreiro');
  });
});
