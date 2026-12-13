/**
 * An in-memory Google Drive that implements the REST v3 calls the app makes: create folder
 * (files.create), multipart upload, media update, download (`alt=media`) and files.list with a
 * name/parent query. Shared by the unit
 * tests (as a fetch function) and the e2e tests (behind Playwright routes).
 */
export interface FakeDriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  appProperties?: Record<string, string>;
  content?: string;
}

export interface FakeRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string | null;
}

export interface FakeResponse {
  status: number;
  body: unknown;
  /** Raw response text (file downloads), sent instead of `body` as JSON. */
  raw?: string;
}

const FOLDER = 'application/vnd.google-apps.folder';

export class FakeDrive {
  readonly files = new Map<string, FakeDriveFile>();
  readonly requests: FakeRequest[] = [];
  /** Requests that should fail, matched in order: e.g. `{ match: /upload/, status: 500 }`. */
  failures: { match: RegExp; status: number; times?: number; afterWrite?: boolean }[] = [];
  private nextId = 1;

  constructor(readonly token: string) {}

  /** Files whose parent chain is `path` from the root, e.g. `['Family', 'devices', 'a1b2c3d4']`. */
  findPath(...names: string[]): FakeDriveFile | undefined {
    let parent: string | undefined;
    let found: FakeDriveFile | undefined;
    for (const name of names) {
      found = [...this.files.values()].find(
        (f) => f.name === name && (parent ? f.parents.includes(parent) : f.parents.length === 0),
      );
      if (!found) return undefined;
      parent = found.id;
    }
    return found;
  }

  childrenOf(parentId: string): FakeDriveFile[] {
    return [...this.files.values()].filter((f) => f.parents.includes(parentId));
  }

  json<T>(file: FakeDriveFile | undefined): T {
    if (!file?.content) throw new Error('No such file content');
    return JSON.parse(file.content) as T;
  }

  handle(request: FakeRequest): FakeResponse {
    this.requests.push(request);
    const auth = request.headers.authorization ?? request.headers.Authorization;
    if (auth !== `Bearer ${this.token}`) return { status: 401, body: { error: { code: 401 } } };

    const failure = this.failures.find((f) => f.match.test(`${request.method} ${request.url}`));
    if (failure && !failure.afterWrite) {
      if (failure.times !== undefined && --failure.times <= 0)
        this.failures.splice(this.failures.indexOf(failure), 1);
      return { status: failure.status, body: { error: { code: failure.status } } };
    }

    const url = new URL(request.url);
    let response: FakeResponse;
    if (request.method === 'POST' && url.pathname === '/drive/v3/files') {
      const meta = JSON.parse(request.body ?? '{}') as Partial<FakeDriveFile>;
      response = { status: 200, body: this.create(meta) };
    } else if (request.method === 'POST' && url.pathname === '/upload/drive/v3/files') {
      response = this.upload(request);
    } else if (request.method === 'GET' && url.pathname === '/drive/v3/files') {
      response = { status: 200, body: { files: this.list(url.searchParams.get('q') ?? '') } };
    } else if (request.method === 'GET' && url.searchParams.get('alt') === 'media') {
      const file = this.files.get(decodeURIComponent(url.pathname.split('/').pop() ?? ''));
      response = file?.content
        ? { status: 200, body: null, raw: file.content }
        : { status: 404, body: { error: { code: 404 } } };
    } else if (request.method === 'PATCH' && url.pathname.startsWith('/upload/drive/v3/files/')) {
      const file = this.files.get(decodeURIComponent(url.pathname.split('/').pop() ?? ''));
      if (file && request.body) {
        file.content = request.body;
        response = { status: 200, body: { id: file.id, name: file.name } };
      } else {
        response = { status: 404, body: { error: { code: 404 } } };
      }
    } else {
      response = { status: 404, body: { error: { code: 404 } } };
    }

    // Simulates "the write succeeded but the response was lost".
    if (failure?.afterWrite) {
      if (failure.times !== undefined && --failure.times <= 0)
        this.failures.splice(this.failures.indexOf(failure), 1);
      return { status: failure.status, body: { error: { code: failure.status } } };
    }
    return response;
  }

  private create(meta: Partial<FakeDriveFile>, content?: string) {
    const file: FakeDriveFile = {
      id: `file-${this.nextId++}`,
      name: meta.name ?? 'Untitled',
      mimeType: meta.mimeType ?? 'application/octet-stream',
      parents: meta.parents ?? [],
      appProperties: meta.appProperties,
      content,
    };
    this.files.set(file.id, file);
    return { id: file.id, name: file.name };
  }

  private upload(request: FakeRequest): FakeResponse {
    const type = request.headers['content-type'] ?? '';
    const boundary = /boundary=([^;]+)/.exec(type)?.[1];
    if (!boundary || !request.body) return { status: 400, body: { error: { code: 400 } } };
    const parts = request.body
      .split(`--${boundary}`)
      .slice(1, -1)
      .map((part) => part.split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, ''));
    const [metadata, content] = parts;
    if (metadata === undefined || content === undefined)
      return { status: 400, body: { error: { code: 400 } } };
    return {
      status: 200,
      body: this.create(JSON.parse(metadata) as Partial<FakeDriveFile>, content),
    };
  }

  /** Adds a file directly, as another person's app (or Drive itself) would have. */
  add(meta: Partial<FakeDriveFile>, content?: unknown): FakeDriveFile {
    const { id } = this.create(
      meta,
      content === undefined
        ? undefined
        : typeof content === 'string'
          ? content
          : JSON.stringify(content),
    );
    return this.files.get(id)!;
  }

  private list(q: string): { id: string; name: string; mimeType: string }[] {
    const name = /name = '((?:\\.|[^'])*)'/.exec(q)?.[1]?.replace(/\\(.)/g, '$1');
    const parent = /'((?:\\.|[^'])*)' in parents/.exec(q)?.[1];
    return [...this.files.values()]
      .filter(
        (f) => (name === undefined || f.name === name) && (!parent || f.parents.includes(parent)),
      )
      .map(({ id, name: fileName, mimeType }) => ({ id, name: fileName, mimeType }));
  }

  /** A `fetch` that answers from this fake (unit tests). */
  fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries((init.headers as Record<string, string>) ?? {})) {
      headers[key.toLowerCase()] = value;
    }
    const { status, body, raw } = this.handle({
      method: init.method ?? 'GET',
      url: String(input),
      headers,
      body: typeof init.body === 'string' ? init.body : null,
    });
    return new Response(raw ?? JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  };
}

export const FOLDER_MIME_TYPE = FOLDER;
