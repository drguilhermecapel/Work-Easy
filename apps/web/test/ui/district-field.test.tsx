// @vitest-environment jsdom
import React, { useState } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DistrictField from '../../components/address/DistrictField';
import neighborhoods from '../../data/neighborhoods.json';

const districts = neighborhoods.map(n => ({ ...n, id: `id-${n.slug}` }));
const onPick = vi.fn();
const onChange = vi.fn();

const Screen: React.FC<{ last?: string; start?: string; ready?: boolean } & Partial<React.ComponentProps<typeof DistrictField>>> = ({
  last, start = '', ready = true, known, ...more
}) => {
  const [answer, setAnswer] = useState<{ id: string; known?: string }>({ id: start, known });
  return (
    <DistrictField
      id="onde"
      label="Em que bairro?"
      districts={ready ? districts : undefined}
      value={answer.id}
      known={answer.known}
      last={last}
      onChange={(id, known) => {
        onChange(id, known);
        setAnswer({ id, known });
      }}
      onPick={onPick}
      {...more}
    />
  );
};

const field = () => screen.getByLabelText<HTMLInputElement>('Em que bairro?');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('DistrictField', () => {
  it('takes a tap on the popular name and shows it back with the official one', async () => {
    const user = userEvent.setup();
    render(<Screen />);
    expect(screen.queryByRole('list')).toBeNull();
    await user.type(field(), 'vila mad');
    expect(onChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Vila Madalena (Pinheiros)' }));
    expect(onChange).toHaveBeenLastCalledWith('id-pinheiros', 'Vila Madalena');
    expect(onPick).toHaveBeenCalledOnce();
    expect(field().value).toBe('Vila Madalena (Pinheiros)');
    const said = screen.getByRole('status');
    expect(said.textContent).toBe('Lugar escolhido: Vila Madalena (Pinheiros).');
    // The option is gone: a screen that stays here does not lose the place of who listens to it
    expect(document.activeElement).toBe(said);
  });

  it('chooses by itself a name typed whole, without going on, and drops it when the text changes', async () => {
    const user = userEvent.setup();
    render(<Screen />);
    await user.type(field(), 'moema');
    expect(onChange).toHaveBeenLastCalledWith('id-moema', undefined);
    expect(screen.getByRole('button', { name: 'Moema' }).getAttribute('aria-pressed')).toBe('true');
    expect(onPick).not.toHaveBeenCalled();
    await user.type(field(), 'x');
    expect(onChange).toHaveBeenLastCalledWith('', undefined);
  });

  it('takes the only answer with Enter', async () => {
    const user = userEvent.setup();
    render(<Screen />);
    await user.type(field(), 'vl olim{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('id-itaim-bibi', 'Vila Olímpia');
    expect(onPick).toHaveBeenCalledOnce();
    // Still in the field, where a second Enter goes on
    expect(document.activeElement).toBe(field());
  });

  it('offers the whole list when nothing answers', async () => {
    const user = userEvent.setup();
    render(<Screen />);
    await user.type(field(), 'campinas');
    expect(screen.getByRole('status').textContent).toMatch(/^Não achamos\. Escreva o bairro/);
    await user.click(screen.getByRole('button', { name: 'Ver a lista de bairros e cidades' }));
    const list = screen.getByRole('dialog', { name: 'Escolha o bairro ou a cidade' });
    expect(list.querySelectorAll('li')).toHaveLength(134);
    await user.click(screen.getByRole('button', { name: 'Vila Leopoldina' }));
    expect(onChange).toHaveBeenLastCalledWith('id-vila-leopoldina', undefined);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers the last one used before typing, and nothing else', async () => {
    const user = userEvent.setup();
    render(<Screen last="id-saude" />);
    await user.click(screen.getByRole('button', { name: /^Saúde/ }));
    expect(onChange).toHaveBeenLastCalledWith('id-saude', undefined);
  });

  it('offers them again to who erases what was typed', async () => {
    const user = userEvent.setup();
    render(<Screen last="id-saude" />);
    await user.type(field(), 'pinh');
    expect(screen.queryByRole('button', { name: 'Ver a lista de bairros e cidades' })).toBeNull();
    await user.clear(field());
    expect(screen.getByRole('button', { name: /^Saúde/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ver a lista de bairros e cidades' })).toBeTruthy();
  });

  it('shows the last one with the name the person used for it', async () => {
    const user = userEvent.setup();
    render(<Screen last="id-pinheiros" lastKnown="Vila Madalena" />);
    await user.click(screen.getByRole('button', { name: /^Vila Madalena \(Pinheiros\)/ }));
    expect(onChange).toHaveBeenLastCalledWith('id-pinheiros', 'Vila Madalena');
    expect(onPick).toHaveBeenLastCalledWith('id-pinheiros');
  });

  it('shows the answer a screen kept while there is no list', () => {
    render(<Screen start="id-pinheiros" chosenName="Pinheiros" known="Vila Madalena" ready={false} />);
    expect(field().value).toBe('Vila Madalena (Pinheiros)');
  });

  it('goes on from what was typed before the screen was drawn again, and tells what is typed', async () => {
    const user = userEvent.setup();
    const onText = vi.fn();
    render(<Screen initialText="vila mad" onText={onText} />);
    expect(field().value).toBe('vila mad');
    await user.type(field(), '{End}a');
    expect(onText).toHaveBeenLastCalledWith('vila mada');
    await user.click(screen.getByRole('button', { name: 'Vila Madalena (Pinheiros)' }));
    expect(onText).toHaveBeenLastCalledWith('');
  });

  it('says that the list is loading, and stops saying it once the list failed', () => {
    const view = render(<Screen ready={false} initialText="moe" />);
    expect(screen.getByText('Carregando a lista…')).toBeTruthy();
    view.rerender(<Screen ready={false} initialText="moe" failed />);
    expect(screen.queryByText('Carregando a lista…')).toBeNull();
  });

  it('ties a line of the screen to what answers it: the options, the list or the field', async () => {
    const user = userEvent.setup();
    const view = render(<><p id="falta">Toque no bairro.</p><Screen messageId="falta" /></>);
    expect(field().getAttribute('aria-describedby')).toBe('falta');
    expect(field().getAttribute('aria-invalid')).toBe('true');
    await user.type(field(), 'vila mad');
    expect(screen.getByRole('list').getAttribute('aria-describedby')).toBe('falta');
    expect(field().hasAttribute('aria-describedby')).toBe(false);
    // Nobody knows the name: what is left to do is to open the list
    await user.clear(field());
    await user.type(field(), 'campinas');
    expect(screen.getByRole('button', { name: 'Ver a lista de bairros e cidades' }).getAttribute('aria-describedby')).toBe('falta');
    expect(field().hasAttribute('aria-describedby')).toBe(false);
    view.unmount();
  });

  it('shows the name chosen earlier once the list arrives', () => {
    const view = render(<Screen start="id-moema" ready={false} />);
    expect(field().value).toBe('');
    view.rerender(<Screen start="id-moema" />);
    expect(field().value).toBe('Moema');
  });
});
