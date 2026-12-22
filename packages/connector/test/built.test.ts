/** The files that actually run: up to date with the source, and working. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript
import { outputs, root } from '../src/build.mjs';
import { ME } from '../../core/test/postgres';
import { online } from './online';

const here = dirname(fileURLToPath(import.meta.url));
const scratch = join(here, '../node_modules/.fieldbook-test');
mkdirSync(scratch, { recursive: true });
const saved = (file: string) => readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n');
const EDGE = 'backend/supabase/functions/fieldbook/index.ts';
const PC = 'apps/desktop/connector/fieldbook-connector.mjs';

describe('the built connectors', () => {
  it.each(Object.keys(outputs))('%s matches the source (npm run build:connector)', async (file) => {
    expect((await outputs[file]()) === saved(file)).toBe(true);
  });
  it('carry no key and no name of a real project', () => {
    for (const f of [EDGE, PC]) expect(saved(f)).not.toMatch(/service_role|SERVICE_ROLE|SECRET_KEY|sb_secret_\w{8}|eyJhbGci/);
  });
});

describe('the online file', () => {
  it('works the way Supabase runs it', async () => {
    // Deno reads npm: addresses. Here the same packages come from node_modules.
    const file = join(scratch, 'edge.mjs');
    writeFileSync(file, saved(EDGE).replace(/npm:(@?[^@"]+)@[\d.]+/g, '$1'));
    const on = await online(() => import(/* @vite-ignore */ pathToFileURL(file).href));
    await on.db.as({ sub: ME }, `insert into public.leads (name) values ('Dana Whitfield')`);
    const client = await on.connect();
    expect((await on.tool(client, 'find_people', { search: 'dana' })).text).toContain('Dana Whitfield');
  }, 60_000);
});

describe('the PC file', () => {
  const clients: Client[] = [];
  const start = async (note: string) => {
    const client = new Client({ name: 'claude-code', version: '1' });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(root, PC)], env: { ...(process.env as Record<string, string>), FIELDBOOK_CONNECTOR_FILE: note } }));
    clients.push(client);
    return async (name: string, args = {}) => (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
  };
  afterAll(() => Promise.all(clients.map((c) => c.close())));

  it('says so when Fieldbook is closed', async () => {
    const call = await start(join(scratch, 'not-there.json'));
    expect(clients[0]!.getServerVersion()).toMatchObject({ name: 'fieldbook' });
    const r = await call('get_days');
    expect(r.isError).toBe(true);
    expect(r.content[0]!.text).toContain('isn’t open');
  }, 20_000);

  it('passes a call through with the password, and never claims nothing was saved when it can’t know', async () => {
    const pipe = process.platform === 'win32' ? `\\\\.\\pipe\\fieldbook-test-${process.pid}` : join(scratch, 'pipe');
    const got: Record<string, unknown>[] = [];
    const server = createServer((s) =>
      s.on('data', (d) => {
        const m = JSON.parse(String(d)) as Record<string, unknown>;
        got.push(m);
        if (m['tool'] === 'log_call') return s.destroy();
        s.end(`${JSON.stringify({ answer: { content: [{ type: 'text', text: 'Hello' }] } })}\n`);
      }),
    );
    await new Promise<void>((done) => server.listen(pipe, done));
    const note = join(scratch, 'note.json');
    writeFileSync(note, JSON.stringify({ pipe, secret: 'pass' }));
    const call = await start(note);
    expect((await call('find_people', { search: 'dana' })).content[0]!.text).toBe('Hello');
    expect(got[0]).toEqual({ secret: 'pass', tool: 'find_people', args: { search: 'dana' } });
    const lost = await call('log_call', { person_id: '10000000-0000-4000-8000-000000000001', outcome: 'voicemail' });
    expect(lost.isError).toBe(true);
    expect(lost.content[0]!.text).toContain('may or may not have been saved');
    server.close();
  }, 20_000);
});
