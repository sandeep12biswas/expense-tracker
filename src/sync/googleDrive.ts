/** Google Drive REST v3 over fetch (02-architecture §6): only the calls the app needs. */
import type { HouseholdRef } from '../db/schema';
import {
  InvalidHouseholdError,
  SYNC_SCHEMA,
  batchFileName,
  batchSeqFromName,
  parseManifest,
  type ChangeBatch,
  type HouseholdManifest,
  type RemoteBatch,
  type SyncProvider,
} from './provider';

export const DRIVE_API = 'https://www.googleapis.com/drive/v3';
export const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
export const FOLDER_MIME = 'application/vnd.google-apps.folder';
export const MANIFEST_FILE = 'household.json';
export const DEVICES_FOLDER = 'devices';

export type DriveErrorCode =
  'sign-in-needed' | 'not-found' | 'forbidden' | 'rate-limited' | 'network' | 'failed';

export class DriveError extends Error {
  override name = 'DriveError';
  constructor(
    readonly code: DriveErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

interface DriveFile {
  id: string;
  name: string;
  mimeType?: string;
}

export interface GoogleDriveOptions {
  /** Current OAuth access token, or null when the user must sign in again. */
  getAccessToken: () => string | null;
  fetchFn?: typeof fetch;
}

/** Drive query string literal: escapes `\` and `'`. */
export function driveQuoted(value: string): string {
  return `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
}

export function createGoogleDrive({
  getAccessToken,
  fetchFn = (...args) => fetch(...args),
}: GoogleDriveOptions) {
  async function call<T>(url: string, init: RequestInit = {}): Promise<T> {
    const token = getAccessToken();
    if (!token) {
      throw new DriveError(
        'sign-in-needed',
        'Your Google sign-in has expired. Connect Google Drive again.',
      );
    }
    let response: Response;
    try {
      response = await fetchFn(url, {
        ...init,
        headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
      });
    } catch {
      throw new DriveError(
        'network',
        "Couldn't reach Google Drive. Check your connection and try again.",
      );
    }
    if (response.ok) return (await response.json()) as T;
    const status = response.status;
    if (status === 401)
      throw new DriveError(
        'sign-in-needed',
        'Your Google sign-in has expired. Connect Google Drive again.',
        status,
      );
    if (status === 404)
      throw new DriveError('not-found', 'The Google Drive folder was not found.', status);
    if (status === 429)
      throw new DriveError('rate-limited', 'Google Drive is busy. Try again in a moment.', status);
    if (status === 403)
      throw new DriveError('forbidden', 'Google Drive refused access to the folder.', status);
    throw new DriveError('failed', `Google Drive request failed (${status}).`, status);
  }

  function createFolder(name: string, parent?: string, appProperties?: Record<string, string>) {
    return call<DriveFile>(`${DRIVE_API}/files?fields=id,name`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mimeType: FOLDER_MIME,
        ...(parent && { parents: [parent] }),
        appProperties,
      }),
    });
  }

  function createJsonFile(parent: string, name: string, content: unknown) {
    const boundary = `et-${crypto.randomUUID()}`;
    const metadata = { name, parents: [parent], mimeType: 'application/json' };
    const body = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify(metadata),
      `--${boundary}`,
      'Content-Type: application/json',
      '',
      JSON.stringify(content),
      `--${boundary}--`,
      '',
    ].join('\r\n');
    return call<DriveFile>(`${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
  }

  async function findFile(parent: string, name: string): Promise<DriveFile | null> {
    const q = `name = ${driveQuoted(name)} and ${driveQuoted(parent)} in parents and trashed = false`;
    const result = await call<{ files: DriveFile[] }>(
      `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&spaces=drive&pageSize=10`,
    );
    return result.files[0] ?? null;
  }

  /** Every non-trashed child of a folder, following pages. */
  async function listChildren(parent: string): Promise<DriveFile[]> {
    const q = `${driveQuoted(parent)} in parents and trashed = false`;
    const files: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const page = await call<{ files: DriveFile[]; nextPageToken?: string }>(
        `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=nextPageToken,files(id,name,mimeType)` +
          `&spaces=drive&pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`,
      );
      files.push(...page.files);
      pageToken = page.nextPageToken;
    } while (pageToken);
    return files;
  }

  /** A file's content, parsed as JSON. */
  function download(fileId: string): Promise<unknown> {
    return call<unknown>(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`);
  }

  function updateJsonFile(fileId: string, content: unknown) {
    return call<DriveFile>(
      `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(content),
      },
    );
  }

  const provider: SyncProvider & {
    findFile: typeof findFile;
  } = {
    id: 'gdrive',

    /** ExpenseTracker/ + household.json + devices/<deviceId>/ (03-design §4.2, §4.5). */
    async createHousehold({ name, householdId, deviceId, deviceName, createdAt }) {
      const folder = await createFolder(name, undefined, { expenseTrackerHousehold: householdId });
      const manifest: HouseholdManifest = {
        schema: SYNC_SCHEMA,
        householdId,
        name,
        createdAt,
        devices: { [deviceId]: { name: deviceName, joinedAt: createdAt } },
      };
      await createJsonFile(folder.id, MANIFEST_FILE, manifest);
      const devices = await createFolder(DEVICES_FOLDER, folder.id);
      const deviceFolder = await createFolder(deviceId, devices.id);
      return {
        provider: 'gdrive',
        householdId,
        name,
        folderId: folder.id,
        deviceFolderId: deviceFolder.id,
      };
    },

    async joinHousehold({ folderId, deviceId, deviceName, joinedAt }) {
      const manifestFile = await findFile(folderId, MANIFEST_FILE);
      if (!manifestFile) throw new InvalidHouseholdError('there is no household.json in it');
      let manifest: HouseholdManifest;
      try {
        manifest = parseManifest(await download(manifestFile.id));
      } catch (error) {
        if (error instanceof SyntaxError)
          throw new InvalidHouseholdError('household.json is not valid');
        throw error;
      }
      const devices = await findFile(folderId, DEVICES_FOLDER);
      if (!devices) throw new InvalidHouseholdError('it has no devices folder');
      const deviceFolder =
        (await findFile(devices.id, deviceId)) ?? (await createFolder(deviceId, devices.id));

      // Each device adds only its own entry; the app never relies on the list (§4.2), so a
      // failure here (for example a lost race with another device) doesn't stop the join.
      try {
        await updateJsonFile(manifestFile.id, {
          ...manifest,
          devices: { ...manifest.devices, [deviceId]: { name: deviceName, joinedAt } },
        });
      } catch {
        // ignored: see above
      }
      return {
        provider: 'gdrive' as const,
        householdId: manifest.householdId,
        name: manifest.name,
        folderId,
        deviceFolderId: deviceFolder.id,
      };
    },

    /** Writes one immutable batch file. If an earlier attempt already wrote it, does nothing. */
    async writeBatch(household: HouseholdRef, batch: ChangeBatch) {
      const name = batchFileName(batch.seq);
      if (await findFile(household.deviceFolderId, name)) return;
      await createJsonFile(household.deviceFolderId, name, batch);
    },

    async listDevices(household) {
      const devices = await findFile(household.folderId, DEVICES_FOLDER);
      if (!devices) throw new DriveError('not-found', "The household's devices folder is missing.");
      return (await listChildren(devices.id))
        .filter((f) => f.mimeType === FOLDER_MIME && /^[0-9a-f]{8}$/.test(f.name))
        .map((f) => ({ deviceId: f.name, folderId: f.id }));
    },

    async listBatches(deviceFolderId) {
      const batches: RemoteBatch[] = [];
      for (const file of await listChildren(deviceFolderId)) {
        const seq = batchSeqFromName(file.name);
        if (seq !== null) batches.push({ seq, fileId: file.id });
      }
      return batches.sort((a, b) => a.seq - b.seq);
    },

    readBatch: download,

    findFile,
  };
  return provider;
}

export type GoogleDrive = ReturnType<typeof createGoogleDrive>;
