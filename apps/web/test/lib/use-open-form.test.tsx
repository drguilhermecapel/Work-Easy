import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { useOpenForm } from '../../lib/useOpenForm';

type Form = ReturnType<typeof useOpenForm>;

const mount = (entries: string[]) => {
  const now = {} as { form: Form; back: () => void };
  const Screen: React.FC = () => {
    const navigate = useNavigate();
    const { pathname, hash } = useLocation();
    now.form = useOpenForm();
    now.back = () => navigate(-1);
    return <p>{`${pathname}${hash} ${now.form.open || 'lista'}`}</p>;
  };
  render(<MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}><Screen /></MemoryRouter>);
  return now;
};
const page = document.documentElement;
const nextFrame = () => act(() => new Promise(resolve => { requestAnimationFrame(() => resolve(undefined)); }));

describe('a form in place of its list', () => {
  it('opens at the top, and the Back of the phone returns to the list', async () => {
    const screenNow = mount(['/pro', '/pro/clientes']);
    page.scrollTop = 500;
    act(() => screenNow.form.show('novo'));
    expect(page.scrollTop).toBe(0);
    expect(await screen.findByText('/pro/clientes#novo novo')).toBeInTheDocument();
    act(() => screenNow.back());
    expect(await screen.findByText('/pro/clientes lista')).toBeInTheDocument();
    act(() => screenNow.back());
    expect(await screen.findByText('/pro lista')).toBeInTheDocument();
  });

  it('leaves no second entry of the list when it closes', async () => {
    const screenNow = mount(['/pro', '/pro/clientes']);
    act(() => screenNow.form.show('novo'));
    act(() => screenNow.form.close());
    expect(await screen.findByText('/pro/clientes lista')).toBeInTheDocument();
    act(() => screenNow.back());
    expect(await screen.findByText('/pro lista')).toBeInTheDocument();
  });

  it('goes up to what is told after saving, and stays where the browser put the list otherwise', async () => {
    const screenNow = mount(['/pro/clientes']);
    act(() => screenNow.form.show('novo'));
    page.scrollTop = 300;
    act(() => screenNow.form.close());
    await nextFrame();
    expect(page.scrollTop).toBe(300);
    act(() => screenNow.form.show('novo'));
    page.scrollTop = 300;
    act(() => screenNow.form.close({ saved: true }));
    await nextFrame();
    expect(page.scrollTop).toBe(0);
  });

  it('opened by an address from outside, closes on the list of the same page', async () => {
    const screenNow = mount(['/pro/clientes#cli-1']);
    expect(screen.getByText('/pro/clientes#cli-1 cli-1')).toBeInTheDocument();
    act(() => screenNow.form.close());
    expect(await screen.findByText('/pro/clientes lista')).toBeInTheDocument();
  });
});
