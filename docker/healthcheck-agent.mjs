// Liveness probe for agent-service (no HTTP port): Redis (BullMQ broker) must answer PING.
// The container exits when the worker process dies, so "Redis reachable" is the useful signal.
import net from 'node:net';

const url = new URL(process.env.REDIS_URL ?? 'redis://redis:6379');
const socket = net.connect({ host: url.hostname, port: Number(url.port || 6379) });
const fail = () => process.exit(1);
socket.setTimeout(3000, fail);
socket.on('error', fail);
socket.on('connect', () => {
  if (url.password) {
    const user = url.username ? decodeURIComponent(url.username) : 'default';
    const pass = decodeURIComponent(url.password);
    socket.write(`AUTH ${user} ${pass}\r\n`);
  }
  socket.write('PING\r\n');
});
let buf = '';
socket.on('data', (d) => {
  buf += d.toString();
  if (buf.includes('+PONG')) process.exit(0);
  if (buf.includes('-')) fail();
});
