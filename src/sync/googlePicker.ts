/**
 * Google Picker (02-architecture §6): lets a member choose the household folder that was shared
 * with them. Picking a file through the Picker is also what gives this app (scope `drive.file`)
 * access to it.
 */
import { FOLDER_MIME } from './googleDrive';

export const GAPI_SCRIPT_URL = 'https://apis.google.com/js/api.js';

// Minimal typings for the parts of the Picker API the app uses.
export interface PickerDocsView {
  setSelectFolderEnabled(enabled: boolean): PickerDocsView;
  setIncludeFolders(include: boolean): PickerDocsView;
  setMimeTypes(mimeTypes: string): PickerDocsView;
  setOwnedByMe(ownedByMe: boolean): PickerDocsView;
}

export interface PickerBuilder {
  addView(view: PickerDocsView): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  setAppId(appId: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setTitle(title: string): PickerBuilder;
  setCallback(callback: (data: PickerResponse) => void): PickerBuilder;
  build(): { setVisible(visible: boolean): void };
}

export interface PickerResponse {
  action: string;
  docs?: { id: string; name?: string; mimeType?: string }[];
}

export interface GooglePickerApi {
  PickerBuilder: new () => PickerBuilder;
  DocsView: new (viewId?: string) => PickerDocsView;
  ViewId: { FOLDERS: string };
  Action: { PICKED: string; CANCEL: string };
}

interface Gapi {
  load(api: string, options: { callback: () => void; onerror?: () => void }): void;
}

declare global {
  interface Window {
    gapi?: Gapi;
  }
}

export class PickerError extends Error {
  override name = 'PickerError';
}

let pickerPromise: Promise<GooglePickerApi> | null = null;

/** Loads the Picker once, on demand. */
export function loadGooglePicker(
  doc: Document = document,
  timeoutMs = 20_000,
): Promise<GooglePickerApi> {
  const ready = () => doc.defaultView?.google?.picker;
  const existing = ready();
  if (existing) return Promise.resolve(existing);
  if (pickerPromise) return pickerPromise;

  pickerPromise = new Promise<GooglePickerApi>((resolve, reject) => {
    const fail = () => {
      clearTimeout(timer);
      pickerPromise = null;
      reject(
        new PickerError(
          "Couldn't open the Google Drive folder picker. Check your connection and try again.",
        ),
      );
    };
    const timer = setTimeout(fail, timeoutMs);
    const loadPicker = () => {
      const gapi = doc.defaultView?.gapi;
      if (!gapi) return fail();
      gapi.load('picker', {
        callback: () => {
          const picker = ready();
          if (!picker) return fail();
          clearTimeout(timer);
          resolve(picker);
        },
        onerror: fail,
      });
    };
    if (doc.defaultView?.gapi) return loadPicker();
    const script = doc.createElement('script');
    script.src = GAPI_SCRIPT_URL;
    script.async = true;
    script.onerror = () => {
      script.remove();
      fail();
    };
    script.onload = loadPicker;
    doc.head.appendChild(script);
  });
  return pickerPromise;
}

/** Test hook: forget a cached script load. */
export function resetGooglePickerLoader(): void {
  pickerPromise = null;
}

/** The Cloud project number, which the Picker needs as its app id: the client id's first part. */
export function projectNumberFromClientId(clientId: string | undefined): string | null {
  const match = /^(\d+)-/.exec(clientId ?? '');
  return match ? match[1]! : null;
}

export interface FolderPickerOptions {
  getAccessToken: () => string | null;
  clientId?: string;
  /** Optional browser API key (restricted to the Picker API and the app's address). */
  apiKey?: string;
  loadPicker?: () => Promise<GooglePickerApi>;
}

/** Opens the Picker on folders; resolves the chosen folder's id, or null when cancelled. */
export type PickFolder = () => Promise<string | null>;

export function createFolderPicker({
  getAccessToken,
  clientId,
  apiKey,
  loadPicker = () => loadGooglePicker(),
}: FolderPickerOptions): PickFolder {
  return async () => {
    const token = getAccessToken();
    if (!token)
      throw new PickerError('Your Google sign-in has expired. Connect Google Drive again.');
    const appId = projectNumberFromClientId(clientId);
    if (!appId) throw new PickerError('Google sign-in is not set up for this copy of the app.');
    const picker = await loadPicker();

    const folders = (ownedByMe: boolean) =>
      new picker.DocsView(picker.ViewId.FOLDERS)
        .setSelectFolderEnabled(true)
        .setIncludeFolders(true)
        .setMimeTypes(FOLDER_MIME)
        .setOwnedByMe(ownedByMe);

    return new Promise<string | null>((resolve) => {
      let builder = new picker.PickerBuilder()
        .addView(folders(false)) // "Shared with me" first: where a member finds the household
        .addView(folders(true))
        .setOAuthToken(token)
        .setAppId(appId)
        .setTitle('Choose the household folder')
        .setCallback((data) => {
          if (data.action === picker.Action.PICKED) resolve(data.docs?.[0]?.id ?? null);
          else if (data.action === picker.Action.CANCEL) resolve(null);
        });
      if (apiKey) builder = builder.setDeveloperKey(apiKey);
      builder.build().setVisible(true);
    });
  };
}
