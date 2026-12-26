import { Sculpt, type Task } from './crew/sculpt';

// Ce qui est long à tailler se fait d'avance, quelques millisecondes à chaque image : d'abord pendant qu'on choisit son châssis,
// puis en jouant. Sinon l'image se fige le jour où l'on en a besoin.

/** Une commande passée à l'atelier : l'objet existe tout de suite, mais ses formes sont vides jusqu'à ce que ce soit fini. */
export interface Job {
  readonly done: boolean;
  /** Il passe devant les autres. */
  first(): void;
}
class Order implements Job {
  at = 0;
  live: Generator<void, void> | null = null;
  constructor(readonly tasks: Task[], readonly rush: () => void, public hot: boolean) {}
  get done() {
    return this.at >= this.tasks.length;
  }
  first() {
    if (this.done || !orders.includes(this)) return;
    this.hot = true;
    orders.splice(orders.indexOf(this), 1);
    orders.unshift(this);
  }
}
const orders: Order[] = [];

/** Prend la commande. `then` : une fois tout prêt. */
export function ahead<T>(make: () => T, then: (made: T) => void = () => {}, hot = false): [T, Job] {
  const before = Sculpt.tape;
  const tasks: Task[] = (Sculpt.tape = []);
  let made: T;
  try {
    made = make();
  } finally {
    Sculpt.tape = before;
  }
  const order = new Order(tasks, () => then(made), hot);
  if (order.done) order.rush();
  else if (hot) orders.unshift(order);
  else orders.push(order);
  return [made, order];
}

/** Part de l'image qu'on y passe, et le moins, en millisecondes : en jeu, si une commande presse, et quand rien ne bouge. */
const SHARE = { play: [0.08, 2.5], hot: [0.22, 6], idle: [0.35, 9] } as const;
let last = 0;

/** À chaque image. `idle` : on n'est pas en train de jouer. */
export function potter(idle: boolean) {
  const start = performance.now(), frame = Math.min(80, start - last);
  last = start;
  if (!orders.length) return;
  const [share, least] = SHARE[idle ? 'idle' : orders[0].hot ? 'hot' : 'play'];
  work(start + Math.max(least, frame * share));
}
/** Finit tout, d'un trait. */
export const flush = () => work(Infinity);
function work(end: number) {
  while (orders.length) {
    const o = orders[0];
    if (o.live) {
      if (o.live.next().done) o.live = null, o.at++;
    } else {
      o.live = o.tasks[o.at]() ?? null;
      if (!o.live) o.at++;
    }
    if (o.done) {
      orders.shift();
      o.rush();
    }
    if (performance.now() > end) return;
  }
}
/** Combien de commandes attendent. */
export const waiting = () => orders.length;
