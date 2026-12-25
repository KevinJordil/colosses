import { ORDERS } from './orders';

/** Grave tous les sons à l'écart, pour que l'image ne saute jamais. L'ordre de la liste est l'ordre d'arrivée. */
const post = postMessage as unknown as (data: unknown, transfer: Transferable[]) => void;
for (const { key, cut } of ORDERS) {
  const { data, rate } = cut();
  post({ key, data, rate }, [data.buffer]);
}
close();
