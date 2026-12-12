import { vi } from 'vitest';
import type { GoogleOAuth2, TokenClientConfig, TokenResponse } from '../../src/sync/googleAuth';

export type FakeOutcome =
  | { kind: 'grant'; scope?: string; expiresIn?: number }
  | { kind: 'error-callback'; type: string }
  | { kind: 'token-error'; error: string };

/** A stand-in for google.accounts.oauth2 that records what the app asked for. */
export function fakeGis(outcome: FakeOutcome = { kind: 'grant' }) {
  const configs: TokenClientConfig[] = [];
  const prompts: (string | undefined)[] = [];
  const oauth2: GoogleOAuth2 = {
    initTokenClient: vi.fn((config: TokenClientConfig) => {
      configs.push(config);
      return {
        requestAccessToken: vi.fn((options?: { prompt?: string }) => {
          prompts.push(options?.prompt);
          queueMicrotask(() => {
            if (outcome.kind === 'grant') {
              config.callback({
                access_token: 'token-123',
                expires_in: outcome.expiresIn ?? 3599,
                scope: outcome.scope ?? config.scope,
              });
            } else if (outcome.kind === 'error-callback') {
              config.error_callback?.({ type: outcome.type });
            } else {
              config.callback({ error: outcome.error });
            }
          });
        }),
      };
    }),
    hasGrantedAllScopes: vi.fn((response: TokenResponse, ...scopes: string[]) =>
      scopes.every((s) => (response.scope ?? '').split(' ').includes(s)),
    ),
    revoke: vi.fn((_token: string, done?: () => void) => done?.()),
  };
  return { oauth2, configs, prompts };
}

export function aboutResponse(email = 'owner@example.com', displayName = 'Owner') {
  return vi.fn(
    async () => new Response(JSON.stringify({ user: { emailAddress: email, displayName } })),
  );
}

export function memorySession() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
}
