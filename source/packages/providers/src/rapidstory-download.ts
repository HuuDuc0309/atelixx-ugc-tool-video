// Unauthenticated HTTPS only. Never forward the provider's Bearer header or follow a redirect.
import { lookup } from 'node:dns';
import type { IncomingHttpHeaders } from 'node:http';
import { get } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { ProviderError } from './errors.js';

const MAX_VIDEO_BYTES = 256 * 1024 * 1024;
const invalidMedia = () => new ProviderError('Invalid RapidStory media', 'PROVIDER_ERROR', false);

export function mediaUrl(value: unknown): string {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value) || /[\s\\]/.test(value))
    throw invalidMedia();
  const url = URL.parse(value);
  // Node skips lookup for literal IPs. Reject them (including bracketed IPv6) before opening a socket.
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    !url.hostname.includes('.') ||
    isIP(url.hostname) ||
    /\.(local|localhost|internal)\.?$/i.test(url.hostname)
  ) {
    throw invalidMedia();
  }
  return value;
}

const reserved = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const)
  reserved.addSubnet(network, prefix);
// IPv6 must also be global unicast (2000::/3), excluding transition, special and documentation ranges.
reserved.addSubnet('2001::', 23, 'ipv6');
reserved.addSubnet('2001:db8::', 32, 'ipv6');
reserved.addSubnet('2002::', 16, 'ipv6');
reserved.addSubnet('3fff::', 20, 'ipv6');

export function publicAddress(address: string): boolean {
  if (isIP(address) === 4) return !reserved.check(address);
  return isIP(address) === 6 && /^[23]/.test(address) && !reserved.check(address, 'ipv6');
}

// Check the exact address used by TLS, not a separate DNS preflight vulnerable to rebinding.
const publicLookup: LookupFunction = (host, options, callback) => {
  lookup(host, { ...options, all: true }, (error, addresses) => {
    if (error || !addresses.length || !addresses.every(({ address }) => publicAddress(address))) {
      return callback(invalidMedia(), '', 0);
    }
    if (options.all) return callback(null, addresses);
    const first = addresses[0];
    if (!first) return callback(invalidMedia(), '', 0);
    callback(null, first.address, first.family);
  });
};

export async function downloadRapidStoryVideo(url: string, signal: AbortSignal): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const request = get(
      mediaUrl(url),
      {
        agent: false,
        lookup: publicLookup,
        signal,
      },
      (response) => {
        if (response.statusCode !== 200) {
          response.destroy();
          reject(invalidMedia());
          return;
        }
        readVideo(response, response.headers).then(resolve, () => {
          response.destroy();
          reject(invalidMedia());
        });
      },
    );
    request.on('error', () => reject(invalidMedia()));
  });
}

export async function readVideo(
  stream: AsyncIterable<unknown>,
  headers: IncomingHttpHeaders,
): Promise<Buffer> {
  const type = headers['content-type']?.split(';')[0]?.trim().toLowerCase();
  if (
    (type && type !== 'video/mp4' && type !== 'application/octet-stream') ||
    Number(headers['content-length']) > MAX_VIDEO_BYTES
  )
    throw invalidMedia();
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    if (!Buffer.isBuffer(chunk)) throw invalidMedia();
    total += chunk.length;
    if (total > MAX_VIDEO_BYTES) throw invalidMedia();
    chunks.push(chunk);
  }
  if (!total) throw invalidMedia();
  return Buffer.concat(chunks, total);
}
