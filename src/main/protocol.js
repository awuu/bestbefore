// Serves the interface from bb://app/ and files for the quick look from bb://file/. Nothing comes from the network.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { protocol, session } from 'electron';
import { ROOT } from './config.js';

export const ORIGIN = 'bb://app';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml',
};
const POLICY = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'", "img-src 'self' data: bb://file",
  'media-src bb://file', 'frame-src bb://file',
  "connect-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

export function declareProtocol() {
  protocol.registerSchemesAsPrivileged([{ scheme: 'bb', privileges: { standard: true, secure: true, stream: true } }]);
}

/** `serveFile` gets the id of an entry and the request. */
export function serveInterface(serveFile) {
  protocol.handle('bb', async (request) => {
    const url = new URL(request.url);
    if (url.host === 'file') return serveFile(url.pathname.slice(1), request);
    const file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
    const allowed = ['ui', 'core'].some((folder) => file.startsWith(path.join(ROOT, folder) + path.sep));
    const type = TYPES[path.extname(file)];
    if (url.host !== 'app' || !allowed || !type) return new Response(null, { status: 404 });
    try {
      return new Response(await readFile(file), {
        headers: { 'content-type': type, 'content-security-policy': POLICY, 'x-content-type-options': 'nosniff' },
      });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
  session.defaultSession.setPermissionRequestHandler((contents, permission, answer) => answer(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  // The app has no reason to talk to the network, so every such request is refused.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (details, answer) => answer({ cancel: true }));
}
