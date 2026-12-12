import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GAPI_SCRIPT_URL,
  PickerError,
  createFolderPicker,
  loadGooglePicker,
  projectNumberFromClientId,
  resetGooglePickerLoader,
  type GooglePickerApi,
  type PickerResponse,
} from '../../src/sync/googlePicker';

const CLIENT_ID = '123456789012-abc.apps.googleusercontent.com';

/** A stand-in for google.picker that records the picker the app builds. */
function fakePicker(response: PickerResponse | null) {
  const calls: Record<string, unknown[]> = {};
  const record = (name: string, value: unknown) => (calls[name] ??= []).push(value);
  class DocsView {
    constructor(readonly viewId?: string) {
      record('view', viewId);
    }
    setSelectFolderEnabled(v: boolean) {
      record('selectFolder', v);
      return this;
    }
    setIncludeFolders(v: boolean) {
      record('includeFolders', v);
      return this;
    }
    setMimeTypes(v: string) {
      record('mimeTypes', v);
      return this;
    }
    setOwnedByMe(v: boolean) {
      record('ownedByMe', v);
      return this;
    }
  }
  class PickerBuilder {
    private callback?: (data: PickerResponse) => void;
    addView() {
      return this;
    }
    setOAuthToken(v: string) {
      record('token', v);
      return this;
    }
    setAppId(v: string) {
      record('appId', v);
      return this;
    }
    setDeveloperKey(v: string) {
      record('apiKey', v);
      return this;
    }
    setTitle(v: string) {
      record('title', v);
      return this;
    }
    setCallback(cb: (data: PickerResponse) => void) {
      this.callback = cb;
      return this;
    }
    build() {
      return {
        setVisible: (v: boolean) => {
          record('visible', v);
          this.callback?.({ action: 'loaded' });
          if (response) queueMicrotask(() => this.callback?.(response));
        },
      };
    }
  }
  const api: GooglePickerApi = {
    PickerBuilder,
    DocsView,
    ViewId: { FOLDERS: 'folders' },
    Action: { PICKED: 'picked', CANCEL: 'cancel' },
  } as unknown as GooglePickerApi;
  return { api, calls };
}

describe('createFolderPicker (US-103)', () => {
  it('opens a folder picker with the session token and project number, and returns the pick', async () => {
    const { api, calls } = fakePicker({ action: 'picked', docs: [{ id: 'folder-1' }] });
    const pick = createFolderPicker({
      getAccessToken: () => 'tok',
      clientId: CLIENT_ID,
      loadPicker: async () => api,
    });
    await expect(pick()).resolves.toBe('folder-1');
    expect(calls.token).toEqual(['tok']);
    expect(calls.appId).toEqual(['123456789012']);
    expect(calls.view).toEqual(['folders', 'folders']);
    expect(calls.selectFolder).toEqual([true, true]);
    expect(calls.mimeTypes).toEqual([
      'application/vnd.google-apps.folder',
      'application/vnd.google-apps.folder',
    ]);
    expect(calls.ownedByMe).toEqual([false, true]); // "Shared with me" first
    expect(calls.apiKey).toBeUndefined();
    expect(calls.visible).toEqual([true]);
  });

  it('passes the API key when one is configured', async () => {
    const { api, calls } = fakePicker({ action: 'picked', docs: [{ id: 'f' }] });
    const pick = createFolderPicker({
      getAccessToken: () => 'tok',
      clientId: CLIENT_ID,
      apiKey: 'key-1',
      loadPicker: async () => api,
    });
    await pick();
    expect(calls.apiKey).toEqual(['key-1']);
  });

  it('returns null when the picker is cancelled', async () => {
    const { api } = fakePicker({ action: 'cancel' });
    const pick = createFolderPicker({
      getAccessToken: () => 'tok',
      clientId: CLIENT_ID,
      loadPicker: async () => api,
    });
    await expect(pick()).resolves.toBeNull();
  });

  it('needs a current sign-in and a configured client id', async () => {
    const loadPicker = vi.fn();
    await expect(
      createFolderPicker({ getAccessToken: () => null, clientId: CLIENT_ID, loadPicker })(),
    ).rejects.toThrow(
      new PickerError('Your Google sign-in has expired. Connect Google Drive again.'),
    );
    await expect(
      createFolderPicker({ getAccessToken: () => 'tok', clientId: undefined, loadPicker })(),
    ).rejects.toBeInstanceOf(PickerError);
    expect(loadPicker).not.toHaveBeenCalled();
  });

  it('reads the project number from the client id', () => {
    expect(projectNumberFromClientId(CLIENT_ID)).toBe('123456789012');
    expect(projectNumberFromClientId('e2e-test-client.apps.googleusercontent.com')).toBeNull();
    expect(projectNumberFromClientId(undefined)).toBeNull();
  });
});

describe('loadGooglePicker', () => {
  afterEach(() => {
    resetGooglePickerLoader();
    delete window.google;
    delete window.gapi;
    document.head.querySelectorAll('script').forEach((s) => s.remove());
  });

  it('uses the Picker when it is already loaded', async () => {
    const { api } = fakePicker(null);
    window.google = { picker: api };
    await expect(loadGooglePicker()).resolves.toBe(api);
  });

  it('loads api.js once, then the picker module', async () => {
    const { api } = fakePicker(null);
    const first = loadGooglePicker();
    const second = loadGooglePicker();
    const scripts = document.head.querySelectorAll(`script[src="${GAPI_SCRIPT_URL}"]`);
    expect(scripts).toHaveLength(1);

    window.gapi = {
      load: vi.fn((_name, { callback }) => {
        window.google = { picker: api };
        callback();
      }),
    };
    scripts[0]!.dispatchEvent(new Event('load'));
    await expect(first).resolves.toBe(api);
    await expect(second).resolves.toBe(api);
    expect(window.gapi.load).toHaveBeenCalledWith('picker', expect.anything());
  });

  it('explains a failed script load and allows a retry', async () => {
    const loading = loadGooglePicker();
    document.head.querySelector('script')!.dispatchEvent(new Event('error'));
    await expect(loading).rejects.toBeInstanceOf(PickerError);
    expect(document.head.querySelector('script')).toBeNull();

    window.gapi = { load: vi.fn((_n, { onerror }) => onerror?.()) };
    await expect(loadGooglePicker()).rejects.toBeInstanceOf(PickerError);
  });

  it('gives up after a timeout', async () => {
    vi.useFakeTimers();
    try {
      const loading = loadGooglePicker(document, 1000);
      vi.advanceTimersByTime(1000);
      await expect(loading).rejects.toBeInstanceOf(PickerError);
    } finally {
      vi.useRealTimers();
    }
  });
});
