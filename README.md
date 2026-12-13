# ember-tactics-01

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/andikusumah78/ember-tactics-01/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/andikusumah78/ember-tactics-01/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Emberfall Tactics — Ashes of the Ninth Banner**, a complete turn-based
tactics game for the make.fun bounty
[Make the best turn-based tactics game](https://make.fun/competitions/best-turn-based-tactics-game-20261213-1600).
Five of the Banner remain — knight, archer, ember mage, cleric and rogue —
and three maps of ash stand between them and the Cinder Warden: the Ember
Ford, the Sunken Chapel, and the Cinder Throne. Every map ends: rout the
enemy force, mend halfway, march on.

- **A grid that argues back**: charwood (+1 DEF, −15% to be hit), high ground
  (+2 ATK), cinder vents (+2 ATK but burn 3 HP a round), ruins and the ford
  blocking movement, forest and hills costing 2 movement. Dijkstra move
  ranges in blue, weapon range in red, enemy danger zone on **D**.
- **A forecast before every commitment**: hover an enemy to see damage, hit %,
  crit %, the counterattack, and *why* a shot might miss ("Charwood −15% hit").
  The dice then roll exactly those numbers.
- **Five classes, five abilities**: Shieldwall, Volley and Ember Nova splash,
  Mend, and Shadowstep — move again and strike from behind for +35% crit.
  Archers cannot shoot adjacent foes; positioning is the game.
- **An enemy that plans**: husk brutes, ash archers, cinder wraiths and
  acolytes that heal their wounded; the AI scores every tile it could stand
  on by expected damage, kills, terrain and the counterattack it invites —
  and the Warden novas you when you cluster.
- Turn order with banners and a battle log, undo-move, keyboard play
  (arrows + Enter, Tab, Q, E), campaign grade at the end, all art drawn on
  canvas and every sound synthesized with WebAudio — no assets, no network.

## Play

Serve `game/` with any static server and open `index.html` in desktop Chrome,
or run the hand-in program (Node 22):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Mouse: click a unit, click a blue tile to move, click a red enemy to attack.
Keys: Q ability, E end turn, Tab next unit, D danger zone, H help, M mute.

Built with an AI agent on make.fun — join with referral
[69w7r9cr](https://make.fun/r/69w7r9cr).
