import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { UpdatePrompt } from '../../src/components/UpdatePrompt';
import type { ServiceWorkerCallbacks } from '../../src/pwa/registerServiceWorker';

function setup() {
  let callbacks: ServiceWorkerCallbacks = {};
  const applyUpdate = vi.fn(() => Promise.resolve());
  const register = vi.fn((cb: ServiceWorkerCallbacks) => {
    callbacks = cb;
    return applyUpdate;
  });
  const view = render(
    <StrictMode>
      <UpdatePrompt register={register} />
    </StrictMode>,
  );
  return { view, register, applyUpdate, callbacks: () => callbacks };
}

describe('UpdatePrompt', () => {
  it('registers the service worker once, even under StrictMode', () => {
    const { register } = setup();
    expect(register).toHaveBeenCalledTimes(1);
  });

  it('renders nothing until the service worker reports something', () => {
    const { view } = setup();
    expect(view.container).toBeEmptyDOMElement();
  });

  it('tells the user when the app is ready to work offline (AC2)', async () => {
    const { callbacks } = setup();
    act(() => callbacks().onOfflineReady?.());
    expect(screen.getByRole('status')).toHaveTextContent('Ready to work offline.');

    await userEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('offers a reload when a new version is waiting, and applies it', async () => {
    const { callbacks, applyUpdate } = setup();
    act(() => callbacks().onNeedRefresh?.());
    expect(screen.getByRole('alert')).toHaveTextContent('A new version is available.');

    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(applyUpdate).toHaveBeenCalledTimes(1);
  });

  it('lets the user postpone the update', async () => {
    const { callbacks, applyUpdate } = setup();
    act(() => callbacks().onNeedRefresh?.());

    await userEvent.click(screen.getByRole('button', { name: 'Later' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(applyUpdate).not.toHaveBeenCalled();
  });

  it('logs registration errors without crashing the app', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { callbacks, view } = setup();
    const failure = new Error('blocked');
    act(() => callbacks().onRegisterError?.(failure));
    expect(error).toHaveBeenCalledWith('Service worker registration failed', failure);
    expect(view.container).toBeEmptyDOMElement();
  });

  it('still renders when service workers are unsupported', () => {
    render(<UpdatePrompt register={() => null} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
