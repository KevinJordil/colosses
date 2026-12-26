import { MAPS, type MapName } from './maps';

const post = postMessage as unknown as (data: unknown, transfer: Transferable[]) => void;
/** Grave les cartes demandées, dans l'ordre. `lit` a besoin du relief, qui arrive avec la demande. */
onmessage = ({ data: [name, args] }: MessageEvent<[MapName, unknown[]]>) => {
  const data = (MAPS[name] as (...args: unknown[]) => Uint8Array)(...args);
  post([name, data], [data.buffer]);
};
