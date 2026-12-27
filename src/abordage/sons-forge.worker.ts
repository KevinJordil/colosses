import { COMMANDES, type Grave } from './sons-banque';

/** Grave les sons à l'écart : l'image ne saute jamais. */
const envoie = postMessage as unknown as (data: Grave, transfer: Transferable[]) => void;
for (const { cle, taille } of COMMANDES) { const { data, rate } = taille(); envoie({ cle, data, rate }, [data.buffer]); }
close();
