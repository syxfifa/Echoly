import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

const tls = Boolean(process.env.ECHOLY_TLS_CERT || process.env.ECHOLY_ACME_PEM);
const connect = tls ? httpsRequest : httpRequest;
const request = connect({
  host: '127.0.0.1',
  port: Number(process.env.PORT || 8080),
  path: '/healthz',
  timeout: 3000,
  // This liveness probe connects only to loopback. Public certificate validation stays with clients.
  ...(tls ? { rejectUnauthorized: false } : {}),
}, (response) => {
  response.resume();
  if (response.statusCode !== 200) process.exitCode = 1;
});
request.on('timeout', () => request.destroy(new Error('Health check timed out.')));
request.on('error', () => { process.exitCode = 1; });
request.end();
