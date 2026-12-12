import { fireEvent, render, screen } from '@testing-library/react';
import { CarFront } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { RideOptionCard } from '../../components/mobility/RideOptionCard';

const base = {
  title: 'Conforto',
  subtitle: '4 lugares · 2 malas',
  icon: <CarFront data-testid="icone" />,
  priceText: 'R$ 32,00',
  priceNote: 'estimativa',
  details: [
    { label: 'Chegada', value: '6 min' },
    { label: 'Duração', value: '18 min' },
  ],
};

describe('RideOptionCard', () => {
  it('como escolha: rádio real dentro do rótulo, com todo o cartão clicável e o texto recebido sem alteração', () => {
    const onChange = vi.fn();
    render(
      <div role="radiogroup" aria-label="Opções">
        <RideOptionCard {...base} badge="Elétrico" radio={{ name: 'opcao', value: 'conforto', checked: false, onChange, required: true }} />
        <RideOptionCard {...base} title="Van" priceText={null} radio={{ name: 'opcao', value: 'van', checked: true, onChange }} />
      </div>,
    );
    const radio = screen.getByRole('radio', { name: /Conforto/ }) as HTMLInputElement;
    expect(radio.type).toBe('radio');
    expect(radio).toHaveAttribute('name', 'opcao');
    expect(radio).toHaveAttribute('value', 'conforto');
    expect(radio).toBeRequired();
    expect(radio).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Van/ })).toBeChecked();
    const card = radio.closest('label')!;
    expect(card).toHaveTextContent('Conforto Elétrico 4 lugares · 2 malas R$ 32,00 estimativa Chegada: 6 min Duração: 18 min');
    // The icon is decorative.
    expect(screen.getAllByTestId('icone')[0].closest('[aria-hidden="true"]')).not.toBeNull();
    // A click anywhere on the card chooses it.
    fireEvent.click(screen.getByText('R$ 32,00'));
    expect(onChange).toHaveBeenCalledTimes(1);
    // No price is shown when the caller has none.
    expect(screen.getByRole('radio', { name: /Van/ }).closest('label')).not.toHaveTextContent('R$');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('desabilitada como escolha: o rádio não aceita a escolha e o motivo aparece no cartão', () => {
    const onChange = vi.fn();
    render(
      <RideOptionCard {...base} disabled disabledReason="sem motorista elegível nesta janela"
        radio={{ name: 'opcao', value: 'conforto', checked: false, onChange }} />,
    );
    const radio = screen.getByRole('radio', { name: /Conforto.*sem motorista elegível nesta janela/ });
    expect(radio).toBeDisabled();
    fireEvent.click(screen.getByText('Conforto'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('o motivo só aparece enquanto a opção está desabilitada', () => {
    render(<RideOptionCard {...base} disabledReason="indisponível" radio={{ name: 'o', value: 'a', checked: false, onChange: () => {} }} />);
    expect(screen.queryByText('indisponível')).toBeNull();
  });

  it('como linha com ação: sem rádio, com um botão que chama o que o chamador passou', () => {
    const onClick = vi.fn();
    render(<RideOptionCard {...base} description="Abre em outro aplicativo" action={{ label: 'Abrir', onClick }} />);
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByText('Abre em outro aplicativo')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('como linha com ação: um endereço vira link; desabilitada, vira botão desabilitado com o motivo', () => {
    const { rerender } = render(<RideOptionCard {...base} action={{ label: 'Abrir aplicativo', href: 'https://example.com/app' }} />);
    expect(screen.getByRole('link', { name: 'Abrir aplicativo' })).toHaveAttribute('href', 'https://example.com/app');
    rerender(<RideOptionCard {...base} disabled disabledReason="Aplicativo não instalado" action={{ label: 'Abrir aplicativo', href: 'https://example.com/app' }} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByRole('button', { name: 'Abrir aplicativo' })).toBeDisabled();
    expect(screen.getByText('Aplicativo não instalado')).toBeVisible();
  });
});
