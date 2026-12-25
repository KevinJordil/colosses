// Mauvais réseau : retard, gigue, et « pertes ». Sur TCP une perte n'efface rien : tout ce qui suit attend la répétition.
import { connect, createServer } from 'node:net';
export function proxy({ port, to, delay = 0, jitter = 0, loss = 0, stall = 250 }) {
  const live = new Set();
  const server = createServer((a) => {
    const b = connect(to, '127.0.0.1');
    live.add(a);
    const pipe = (from, dest) => {
      let last = 0;
      // Une seule file : deux minuteries pourraient se doubler et abîmer le flux.
      const line = [];
      const pump = () => {
        while (line.length && line[0][0] <= performance.now()) {
          const [, chunk] = line.shift();
          if (dest.writable) dest.write(chunk);
        }
        if (line.length) setTimeout(pump, Math.max(1, line[0][0] - performance.now()));
      };
      from.on('data', (chunk) => {
        const wait = delay + Math.random() * jitter + (Math.random() < loss ? stall : 0);
        last = Math.max(last, performance.now() + wait);
        line.push([last, chunk]);
        if (line.length === 1) pump();
      });
      // Ce qui est déjà parti arrive avant la coupure, comme sur une vraie ligne.
      from.on('close', () => setTimeout(() => dest.destroy(), Math.max(delay, last - performance.now()) + 30));
      from.on('error', () => dest.destroy());
    };
    pipe(a, b);
    pipe(b, a);
    a.on('close', () => live.delete(a));
  });
  server.listen(port, '127.0.0.1');
  return { cut: () => live.forEach((s) => s.destroy()), close: () => { live.forEach((s) => s.destroy()); server.close(); }, set: (o) => ({ delay, jitter, loss, stall } = { delay, jitter, loss, stall, ...o }) };
}
if (process.argv[2]) {
  const [port, to, delay, jitter, loss] = process.argv.slice(2).map(Number);
  proxy({ port, to, delay, jitter, loss });
  console.log(`proxy ${port} -> ${to} : ${delay} ms + ${jitter}, pertes ${loss}`);
}
