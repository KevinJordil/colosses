import type { Fighter } from '../arena';
import type { Part, Stage } from '../stage';
import { Brain } from './brain';
import { Chores } from './chores';
import type { Match } from './match';

/** Les machines sans pilote de cet ordinateur : une tête et deux mains chacune. */
export class Bots implements Part {
  readonly brains = new Map<Fighter, Brain>();
  private chores = new Map<Fighter, Chores>();
  /** Pour les essais : ma machine se conduit aussi toute seule. */
  auto = false;

  constructor(private stage: Stage, private match: Match) {}

  begin() {
    this.chores.clear();
    this.brains.clear();
  }

  /** L'adresse de ce robot, quand il faut cliquer au bon moment. */
  nerve(f: Fighter) {
    return this.brains.get(f)?.nerve ?? 0.3;
  }

  update(dt: number) {
    const { arena } = this.stage;
    // Au tuto, c'est la leçon qui les conduit.
    if (arena.setup.school) return;
    for (const f of arena.fighters) {
      const mine = f === arena.me;
      if (!f.local || !(f.bot || (mine && this.auto))) continue;
      let brain = this.brains.get(f);
      if (!brain) {
        const seat = arena.setup.seats.find((s) => s.id === f.id);
        const all = this.brains;
        this.brains.set(f, (brain = new Brain(f, this.stage, this.match, () => all.values(), seat?.level ?? 1, arena.setup.seed + 401)));
        if (!mine || this.auto) this.chores.set(f, new Chores(f, this.stage));
      }
      brain.update(dt);
      if (f.alive && this.match.running) this.chores.get(f)?.update(dt);
    }
    this.level();
  }

  /**
   * Plus rien à ouvrir à sa taille : on grandit. Main le vérifie quand on avale un cœur ; à plusieurs,
   * c'est souvent un autre qui prend le dernier.
   */
  private wait = 0;
  private level() {
    if (++this.wait % 30) return;
    const { arena, landmarks } = this.stage;
    if (arena.fighters.length < 2) return;
    for (const f of arena.fighters) {
      const { size, offers } = f.evolution;
      if (!f.local || !f.alive || size > 2 || offers.length) continue;
      if (!landmarks.list.some((l) => !l.taken && l.size <= size)) f.evolution.outgrow();
    }
  }
}
