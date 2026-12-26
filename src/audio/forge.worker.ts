import { ORDERS } from './orders';

/** Grave les sons à l'écart, pour que l'image ne saute jamais. L'ordre de la liste est l'ordre d'arrivée ; à plusieurs, on se la partage. */
const post = postMessage as unknown as (data: unknown, transfer: Transferable[]) => void;
onmessage = ({ data: [mine, hands] }: MessageEvent<[number, number]>) => {
  ORDERS.forEach(({ key, cut }, i) => {
    if (i % hands !== mine) return;
    const { data, rate } = cut();
    post({ key, data, rate }, [data.buffer]);
  });
  close();
};
