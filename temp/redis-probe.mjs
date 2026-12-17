import net from 'node:net';

function probe(host, port) {
  return new Promise((res) => {
    const s = net.connect({ host, port });
    s.setTimeout(4000);
    s.on('connect', () => s.write('PING\r\n'));
    s.on('data', (d) => {
      console.log(host + ':' + port, 'data', JSON.stringify(d.toString()));
      s.destroy();
      res();
    });
    s.on('error', (e) => {
      console.log(host + ':' + port, 'error', e.code, e.message);
      res();
    });
    s.on('timeout', () => {
      console.log(host + ':' + port, 'timeout');
      s.destroy();
      res();
    });
  });
}

await probe('127.0.0.1', 6379);
await probe('127.0.0.1', 9010);
console.log('end');
