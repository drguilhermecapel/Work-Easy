import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Button from '../../components/ui/Button';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Field from '../../components/ui/Field';
import Skeleton from '../../components/ui/Skeleton';
import ToastProvider from '../../components/ui/ToastProvider';
import { AuthProvider } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/useToast';
import { dangerButton, primaryButton, secondaryButton } from '../../components/ui/classes';
import { expectAccessibleScreen } from '../a11y/contract';

describe('Button', () => {
  it('is a plain button with the primary look unless told otherwise', () => {
    render(<Button>Salvar</Button>);
    const button = screen.getByRole('button', { name: 'Salvar' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveClass(...primaryButton.split(' '));
    expect(button.className).toContain('hover:bg-primary-strong');
    expect(button.className).not.toContain('purple');
  });

  it('takes the look of each variant and keeps the classes of the caller', () => {
    render(
      <>
        <Button variant="secondary" className="w-full">
          Voltar
        </Button>
        <Button variant="danger">Excluir</Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Voltar' })).toHaveClass(...secondaryButton.split(' '), 'w-full');
    expect(screen.getByRole('button', { name: 'Excluir' })).toHaveClass(...dangerButton.split(' '));
  });

  it('forwards the native props: submit type, disabled and click', async () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <Button type="submit" onClick={onClick} aria-describedby="nota">
        Enviar
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Enviar' });
    expect(button).toHaveAttribute('type', 'submit');
    expect(button).toHaveAttribute('aria-describedby', 'nota');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button type="submit" onClick={onClick} disabled>
        Enviar
      </Button>,
    );
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('Field', () => {
  it('names the control by its label and reads the hint and the error with it', () => {
    render(
      <Field id="email" label="E-mail" hint="Usado só para o acesso." error="Informe um e-mail.">
        <input id="email" />
      </Field>,
    );
    const input = screen.getByLabelText('E-mail');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'email-dica email-erro');
    expect(input).toHaveAccessibleDescription('Usado só para o acesso. Informe um e-mail.');
    expect(screen.getByRole('alert')).toHaveTextContent('Informe um e-mail.');
    expectAccessibleScreen();
  });

  it('adds nothing without a hint and an error', () => {
    render(
      <Field id="email" label="E-mail">
        <input id="email" />
      </Field>,
    );
    const input = screen.getByLabelText('E-mail');
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Skeleton', () => {
  it('is hidden from assistive technology', () => {
    const { container } = render(<Skeleton className="h-6 w-40" />);
    const block = container.firstElementChild as HTMLElement;
    expect(block).toHaveAttribute('aria-hidden', 'true');
    expect(block).toHaveClass('animate-pulse', 'h-6', 'w-40');
    expect(block).toBeEmptyDOMElement();
  });
});

describe('ConfirmDialog', () => {
  const Screen: React.FC<{ onConfirm?: () => void; busy?: boolean }> = ({ onConfirm = () => {}, busy }) => {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Excluir endereço
        </button>
        <ConfirmDialog
          open={open}
          title="Excluir este endereço?"
          confirmLabel="Excluir"
          danger
          busy={busy}
          onConfirm={() => {
            onConfirm();
            setOpen(false);
          }}
          onCancel={() => setOpen(false)}
        >
          Ele sai da sua lista.
        </ConfirmDialog>
      </>
    );
  };

  const openDialog = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Excluir endereço' }));
    return screen.getByRole('dialog');
  };

  it('renders nothing while closed', () => {
    render(<Screen />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is a labelled and described modal dialog', async () => {
    render(<Screen />);
    const dialog = await openDialog();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName('Excluir este endereço?');
    expect(dialog).toHaveAccessibleDescription('Ele sai da sua lista.');
    expectAccessibleScreen();
  });

  it('moves the focus to the harmless answer and keeps Tab inside', async () => {
    render(<Screen />);
    await openDialog();
    const cancel = screen.getByRole('button', { name: 'Cancelar' });
    const confirm = screen.getByRole('button', { name: 'Excluir' });
    expect(cancel).toHaveFocus();
    await userEvent.tab();
    expect(confirm).toHaveFocus();
    await userEvent.tab();
    expect(cancel).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(confirm).toHaveFocus();
  });

  it('closes on Escape without confirming and gives the focus back to the opener', async () => {
    const onConfirm = vi.fn();
    render(<Screen onConfirm={onConfirm} />);
    await openDialog();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Excluir endereço' })).toHaveFocus();
  });

  it('cancels by its button and by the backdrop', async () => {
    const onConfirm = vi.fn();
    render(<Screen onConfirm={onConfirm} />);
    await openDialog();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const dialog = await openDialog();
    fireEvent.mouseDown(dialog);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.mouseDown(dialog.parentElement as HTMLElement);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('confirms once and returns the focus', async () => {
    const onConfirm = vi.fn();
    render(<Screen onConfirm={onConfirm} />);
    await openDialog();
    await userEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluir endereço' })).toHaveFocus();
  });

  it('accepts no answer while the action runs', async () => {
    const onConfirm = vi.fn();
    render(<Screen onConfirm={onConfirm} busy />);
    await openDialog();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Aguarde…' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('toast', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const Trigger: React.FC<{ duration?: number }> = ({ duration }) => {
    const toast = useToast();
    return (
      <button type="button" onClick={() => toast.show('Endereço salvo.', { tone: 'success', duration })}>
        Salvar
      </button>
    );
  };

  it('announces the message in a polite live region that is always in the page', () => {
    render(
      <AuthProvider><ToastProvider>
        <Trigger />
      </ToastProvider></AuthProvider>,
    );
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(region).toHaveTextContent('Endereço salvo.');
    expect(screen.getByRole('button', { name: 'Salvar' })).not.toHaveFocus();
    expectAccessibleScreen();
  });

  it('removes the message by itself after its time', () => {
    vi.useFakeTimers();
    render(
      <AuthProvider><ToastProvider>
        <Trigger duration={3000} />
      </ToastProvider></AuthProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    act(() => {
      vi.advanceTimersByTime(2999);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Endereço salvo.');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('removes one message by its close button and keeps the others', () => {
    render(
      <AuthProvider><ToastProvider>
        <Trigger duration={0} />
      </ToastProvider></AuthProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    const close = screen.getAllByRole('button', { name: 'Fechar aviso' });
    expect(close).toHaveLength(2);
    fireEvent.click(close[0]);
    expect(screen.getAllByRole('button', { name: 'Fechar aviso' })).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('Endereço salvo.');
  });

  it('refuses to work outside the provider', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Trigger />)).toThrow('useToast must be used inside ToastProvider');
    error.mockRestore();
  });
});
