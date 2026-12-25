import type { Fighter } from '../arena';
import { Act } from '../units/kinds';
import type { Person } from '../units/person';
import type { Boarding, Bout } from './session';

/** Selon le niveau : hésitation, part du temps à tirer, et coups de pied. */
const NERVE = [
  { dither: 0.5, shoots: 0.3, boots: 0.02 },
  { dither: 0.22, shoots: 0.5, boots: 0.06 },
  { dither: 0.06, shoots: 0.7, boots: 0.12 },
] as const;

/**
 * Le capitaine d'un robot, quelques fois par seconde. S'il aborde, il traverse, puis prend la vanne ;
 * s'il est abordé, il reste entre les intrus et la sienne. Il se bat contre qui lui barre la route.
 */
export function think(boarding: Boarding, u: Person, host: Fighter, b: Bout) {
  const { units } = boarding;
  const { owner } = u;
  if (b.end || !boarding.fighting(b)) {
    u.play(Act.idle);
    return;
  }
  const nerve = NERVE[boarding.level(owner)];
  const enemy = boarding.other(b, owner);
  const attacks = boarding.side(b, owner) === 0;
  const { tall } = b.floor;
  // Il hésite : c'est là qu'on le bat.
  if (Math.random() < nerve.dither) {
    if (u.act === Act.shoot || u.act === Act.hit) u.play(Act.idle);
    return;
  }
  let foe: Person | null = null;
  let least = Infinity;
  for (const o of units.all) {
    if (o.owner !== enemy || !o.alive || o.at.host !== host.id) continue;
    const d = o.p.distanceTo(u.p);
    if (d < least) [foe, least] = [o, d];
  }
  if (foe && least < 1.5 * tall && Math.random() < nerve.boots) {
    const { arena } = boarding.combat.stage;
    arena.tell('wound', { unit: foe.id, who: foe.owner.id, by: owner.id, amount: 6, push: [foe.p.x - u.p.x, foe.p.z - u.p.z], heavy: true, boot: true });
    return;
  }
  if (foe && least < (attacks ? 2.6 : 5) * tall) return units.charge(u, foe);
  if (u.act === Act.hit) u.play(Act.idle);
  // Quelqu'un à portée de pistolet, d'un pont à l'autre.
  if (Math.random() < nerve.shoots * 0.5) {
    let mark: Person | null = null;
    let far = 11 * tall;
    for (const o of units.all) {
      if (o.owner !== enemy || !o.alive) continue;
      const d = o.p.distanceTo(u.p);
      if (d < far) [mark, far] = [o, d];
    }
    if (mark) {
      u.halt();
      u.aim = mark.id;
      // Un coup, puis il recharge : son pistolet est aussi lent que le mien.
      u.reload = Math.max(u.reload, 0.35);
      u.play(Act.shoot);
      return;
    }
  }
  if (u.act === Act.shoot) u.play(Act.idle);
  const goal = attacks ? enemy : owner;
  if (host !== goal) return units.over(u, goal);
  const valve = units.mooring?.valve(goal);
  const deck = valve && units.deck(valve);
  if (valve && deck && units.walk(u, valve.deck, deck.nearest(valve.x, valve.z))) u.play(Act.smash);
}
