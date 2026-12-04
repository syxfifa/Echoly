import { readFile } from 'node:fs/promises';
import { X509Certificate } from 'node:crypto';
import { createServer } from 'node:http';
import { join } from 'node:path';

const challengePath = /^\/\.well-known\/acme-challenge\/([A-Za-z0-9_-]+)$/;

export function validateAcmeDomain(domain) {
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(domain)) {
    throw new Error('ECHOLY_ACME_DOMAIN must be a DNS hostname without a scheme or port.');
  }
}

export function createAcmeServer({ domain, webroot, ready }) {
  validateAcmeDomain(domain);
  return createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    const target = request.url;
    if (!target?.startsWith('/') || /[^\x21-\x7e]/.test(target)) {
      response.writeHead(400).end();
      return;
    }
    const path = target.split('?', 1)[0];
    if (path.startsWith('/.well-known/acme-challenge/')) {
      const token = path.match(challengePath)?.[1];
      if (token) {
        try {
          const content = await readFile(join(webroot, '.well-known', 'acme-challenge', token));
          response.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Length': content.length }).end(content);
          return;
        } catch (error) {
          if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') console.error(error);
        }
      }
      response.writeHead(404).end();
      return;
    }

    if (!ready()) {
      response.writeHead(503, { 'Retry-After': '30', 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('正在准备 HTTPS 证书，请稍后刷新。');
      return;
    }
    response.writeHead(308, { Location: `https://${domain}${target}` }).end();
  });
}

export function watchCertificate(server, path, domain, onFirstLoad) {
  let current;
  let stopped = false;
  let timer;

  async function refresh() {
    try {
      const pem = await readFile(path);
      if (!stopped && !current?.equals(pem)) {
        const certificate = new X509Certificate(pem);
        const now = Date.now();
        if (!certificate.checkHost(domain) || now < Date.parse(certificate.validFrom) || now >= Date.parse(certificate.validTo)) {
          throw new Error('The certificate must be valid for the configured domain.');
        }
        server.setSecureContext({ cert: pem, key: pem, minVersion: 'TLSv1.2' });
        const first = !current;
        current = pem;
        if (first) onFirstLoad();
        else console.log('Echoly reloaded its HTTPS certificate.');
      }
    } catch (error) {
      if (error.code !== 'ENOENT') console.error('Could not load the HTTPS certificate:', error.message);
    } finally {
      if (!stopped) timer = setTimeout(refresh, 5000);
    }
  }

  void refresh();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
