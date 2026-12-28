/**
 * What Claude Code starts on the PC (`npm run build:connector` puts it in one
 * file: apps/desktop/connector/fieldbook-connector.mjs). It knows the tools,
 * and passes each call to the open Fieldbook app, which runs it on his live
 * rows. It keeps nothing and opens nothing on the network.
 */
import { readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { makeServer } from './server';
import { failed, LOCAL_TOOLS, type ToolAnswer, TOOLS } from './tools';

const NOTE = process.env.FIELDBOOK_CONNECTOR_FILE || join(homedir(), '.fieldbook', 'connector.json');
const CLOSED = 'Fieldbook isn’t open on this PC. Ask the user to open it, then try again.';
/** It may have gone through, so this must not say "nothing was saved". */
const UNSURE: ToolAnswer = { isError: true, content: [{ type: 'text', text: 'Fieldbook didn’t answer. It may or may not have been saved: look first, or check AI changes, before trying again.' }] };

function send(tool: string, args: unknown): Promise<ToolAnswer> {
  let to: { pipe: string; secret: string };
  try {
    to = JSON.parse(readFileSync(NOTE, 'utf8')) as typeof to;
  } catch {
    return Promise.resolve(failed(CLOSED));
  }
  return new Promise((done) => {
    let text = '';
    let sent = false;
    const socket = connect(to.pipe, () => {
      sent = true;
      socket.write(`${JSON.stringify({ secret: to.secret, tool, args })}\n`);
    });
    socket.setEncoding('utf8');
    socket.on('data', (part) => (text += part));
    socket.on('error', () => done(sent ? UNSURE : failed(CLOSED)));
    socket.on('close', () => {
      try {
        const { answer, problem } = JSON.parse(text) as { answer?: ToolAnswer; problem?: string };
        done(answer ?? (problem === 'starting' ? failed('Fieldbook is still opening. Try again in a moment.') : UNSURE));
      } catch {
        done(UNSURE);
      }
    });
  });
}

serveStdio(() => makeServer(send, [...TOOLS, ...LOCAL_TOOLS]));
