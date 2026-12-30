# Backlog

What Runespike took from a look at [iTero](https://www.itero.gg) and [Porofessor](https://porofessor.gg/faq), what comes later, and what can't be done.

## Done in 2.5.0

| | What | Where |
|---|---|---|
| Look | New design: near-black, one teal accent, gold only for gold and stars, new typefaces | Everywhere |
| Draft | Your team against theirs: early, mid and late game, frontline, engage, peel, crowd control, poke, waveclear | Champ select, loading screen, Players |
| In game | Your CS and item gold against your own usual pace on that champion | Your match |
| In game | Who holds Baron and Elder, also in the match window | Your match |
| After a game | A report card from S to D for farming, team fights, staying alive, damage and vision | Post-game summary, match page |
| After a game | The grade next to every Rift game of 15 minutes or more | Play, Matches |
| Your stats | Strengths and weak spots over your last 20 games, with a button that makes the weakest your goal (except damage) | Matches |
| Your stats | Laning, mid game and late game side by side, and a hint on the Play page if you die much more in one of them | Matches, Play |
| Your stats | CS, deaths, kill participation and vision as trends with a rolling average | Matches |
| Tier list | Bars for pick and ban rate | Champions |

## Later

- Pick a new logo. Six ideas are in [docs/brand/ideas](brand/ideas/overview.png). The current one stays until then.
- Champion pool: which three champions cover the most enemy picks in your lane.
- Draft practice: build both teams by hand and see the comparison, without a game.
- Check the yardsticks of the report card against real games. They are our own estimate for now.

## Not possible, or not allowed

- **Enemy ultimate and summoner spell timers.** [Riot's rules](https://developer.riotgames.com/policies/general) don't allow apps that track enemy cooldowns for you.
- **Your allies' ultimates, and damage dealt or taken during the game.** Riot's live data doesn't contain them.
- **Where someone is on the map, or the state of the wave.** Not in the live data either, and Runespike doesn't read the game's memory.
- **An AI coach.** It would need a server that gets your games. Everything stays on your PC.
