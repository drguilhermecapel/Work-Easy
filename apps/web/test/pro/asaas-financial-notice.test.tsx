import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AsaasFinancialNotice, { ASAAS_SEAL_URL } from '../../components/AsaasFinancialNotice';

describe('identificação do prestador financeiro', () => {
  it('usa o selo oficial personalizado por CDN, com referrer de origem e suporte acessível', () => {
    const { container } = render(<AsaasFinancialNotice />);
    expect(container.firstElementChild).toHaveClass('text-base');
    const image = screen.getByRole('img', { name: 'Serviços financeiros Asaas' });
    expect(image).toHaveAttribute('src', ASAAS_SEAL_URL);
    expect(new URL(ASAAS_SEAL_URL).origin).toBe('https://baas.asaas.com');
    expect(new URL(ASAAS_SEAL_URL).pathname).toBe('/selos/Servicos_financeiros_Asaas-Reduzida-Positivo.svg');
    expect(image).toHaveAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    expect(screen.getByRole('link', { name: 'Serviços financeiros Asaas' })).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('link', { name: 'contato@asaas.com.br' })).toHaveAttribute('href', 'mailto:contato@asaas.com.br');
    expect(screen.getByRole('link', { name: /0800 009 0037/ })).toHaveAttribute('href', 'tel:08000090037');
    expect(screen.getByText(/prestados pelo Asaas/)).toBeInTheDocument();
  });
});
