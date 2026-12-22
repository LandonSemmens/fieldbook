import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { allow, readRequest, whoIsAsking } from '../src/sync/consent';

describe('who is asking', () => {
  it.each([
    ['https://claude.ai/api/mcp/auth_callback', 'claude'],
    ['https://claude.com/api/mcp/auth_callback', 'claude'],
    ['https://oauth-redirect.googleusercontent.com/r/abc', 'gemini'],
    ['http://127.0.0.1:4312/callback', 'claude_code'],
    ['http://localhost:4312/callback', 'claude_code'],
  ])('%s is %s', (uri, assistant) => expect(whoIsAsking(uri).assistant).toBe(assistant));

  it.each([
    'https://claude.ai.example.com/callback',
    'https://example.com/?claude.ai',
    'https://claude.ai@example.com/',
    'http://claude.ai/callback',
    'https://claude.ai:8443/callback',
    'https://script.google.com/macros/s/x/exec',
    'https://abc.googleusercontent.com/r',
    'https://localhost.example.com/',
    'cursor://callback',
    'not an address',
  ])('%s can’t be let in', (uri) => expect(whoIsAsking(uri).assistant).toBeNull());
});

describe('letting one in', () => {
  const fake = (redirect_uri: string, saveError: string | null = null) => {
    const did: string[] = [];
    const client = {
      from: () => ({ insert: async (row: { assistant: string }) => (did.push(`saved ${row.assistant}`), { error: saveError && { message: saveError } }) }),
      auth: {
        oauth: {
          getAuthorizationDetails: async () => ({ data: { authorization_id: 'a', redirect_uri, client: { id: 'c', name: 'Claude' }, scope: '' }, error: null }),
          approveAuthorization: async () => (did.push('approved'), { data: { redirect_url: 'https://claude.ai/done' }, error: null }),
        },
      },
    } as unknown as SupabaseClient;
    return { client, did };
  };
  it('names it first, then approves', async () => {
    const { client, did } = fake('https://claude.ai/api/mcp/auth_callback');
    const r = await readRequest(client, 'a');
    expect(await allow(client, 'a', r as never)).toBe('https://claude.ai/done');
    expect(did).toEqual(['saved claude', 'approved']);
  });
  it('never approves a stranger, or one it couldn’t name', async () => {
    const stranger = fake('https://example.com/callback');
    await expect(allow(stranger.client, 'a', (await readRequest(stranger.client, 'a')) as never)).rejects.toThrow();
    const broken = fake('https://claude.ai/x', 'offline');
    await expect(allow(broken.client, 'a', (await readRequest(broken.client, 'a')) as never)).rejects.toThrow(/offline/);
    expect([...stranger.did, ...broken.did]).toEqual(['saved claude']);
  });
});
