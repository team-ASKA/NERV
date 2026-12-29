import { createServer, type OutgoingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { address } from './check.js';

describe('the address of the site', () => {
  const answering = async (status: number, headers: OutgoingHttpHeaders, body: string) => {
    const site = createServer((_req, res) => void res.writeHead(status, headers).end(body)).listen(0, '127.0.0.1');
    await new Promise((r) => site.once('listening', r));
    try {
      return (await address({ cfg: { production: true, publicUrl: `http://127.0.0.1:${(site.address() as AddressInfo).port}` } }))[0];
    } finally {
      site.close();
    }
  };
  it('is fine when this app answers', async () => {
    expect(await answering(200, {}, '{"ok":true}')).toMatchObject({ state: 'ok' });
  });
  it('is not when another site answers', async () => {
    expect(await answering(200, { server: 'Parking/1.0' }, '<h1>For sale</h1>')).toMatchObject({ state: 'fix', detail: expect.stringMatching(/something else \(Parking\/1\.0, 200\)\. Does the domain point at this server\?/) as string });
  });
  it('notices a proxy that somebody switched on in front of the server', async () => {
    expect(await answering(200, { server: 'cloudflare' }, '{"ok":true}')).toMatchObject({ state: 'look', detail: expect.stringMatching(/\(cloudflare\).*same few addresses.*DNS only/) as string });
    // Its "Flexible" setting asks without HTTPS and is sent to HTTPS again and again.
    expect(await answering(308, { server: 'cloudflare', location: '/healthz' }, '')).toMatchObject({ state: 'fix', detail: expect.stringMatching(/\(cloudflare, 308\).*DNS only/) as string });
  });
});
