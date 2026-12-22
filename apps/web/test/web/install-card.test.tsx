import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import InstallCard from '../../components/avisos/InstallCard';
import { avisos } from '../../copy/comum/avisos';
import { clearInstallPrompt, listenForInstallPrompt } from '../../platform/installPrompt';
import { asIphone } from '../platform/pushFakes';

const t = avisos.instalar;

const offerInstall = () => {
  listenForInstallPrompt();
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(async () => undefined) });
  window.dispatchEvent(event);
  return event;
};

describe('InstallCard', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    clearInstallPrompt();
    localStorage.clear();
  });

  it('is not there when the browser cannot install the site', () => {
    const { container } = render(<InstallCard />);
    expect(container).toBeEmptyDOMElement();
  });

  it('on Android, one tap opens the question of the browser, whose own offer is left alone', async () => {
    const event = offerInstall();
    expect(event.defaultPrevented).toBe(false);
    render(<InstallCard />);
    await userEvent.click(screen.getByRole('button', { name: t.botao }));
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(t.title)).not.toBeInTheDocument();
  });

  it('on an iPhone, shows the two steps and no button that does nothing', () => {
    asIphone();
    render(<InstallCard />);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: t.botao })).not.toBeInTheDocument();
  });

  it('"Agora não" keeps it away for 30 days', async () => {
    asIphone();
    render(<InstallCard />);
    await userEvent.click(screen.getByRole('button', { name: avisos.depois }));
    cleanup();
    expect(render(<InstallCard />).container).toBeEmptyDOMElement();
    cleanup();
    vi.useFakeTimers({ now: Date.now() + 31 * 24 * 60 * 60_000, toFake: ['Date'] });
    render(<InstallCard />);
    expect(screen.getByText(t.title)).toBeInTheDocument();
  });

  it('is not there when the site is already on the home screen', () => {
    asIphone();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(render(<InstallCard />).container).toBeEmptyDOMElement();
  });
});
