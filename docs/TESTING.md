# First game checklist

Play League in **Borderless**. Start with Practice Tool and a few bots, then a normal game. If something is wrong, open **Settings > Diagnostics > Copy diagnostics** and keep the text.

## Before the game
- [ ] The Play page says in one line that League runs in Borderless, the overlay is on and the builds are up to date. If something is missing, it shows a list with what to do.
- [ ] **Preview overlay** on the Play page shows the panel.

## On the loading screen
- [ ] Small tags such as "Hot streak" appear between the two rows of players, if op.gg knows them. They need live stats and a normal game, not Practice Tool.
- [ ] They cover no names, and they are gone when the game starts.

## In the game
- [ ] The panel appears at the bottom, between the quest box and the minimap, and covers neither.
- [ ] It shows three items with a price and a reason.
- [ ] Clicks and mouse movement go through it.
- [ ] Holding Tab shows the full view beside the scoreboard. Letting go shrinks it.
- [ ] Buying a component lowers the price of the item. Finishing an item changes the list.
- [ ] Buying boots removes boots from the list.
- [ ] Alt+Tab hides the panel, and going back shows it.
- [ ] Alt+Shift+M lets you move it, and it stays there next game.
- [ ] Ctrl+Alt+N brings the app window to the front, and the mouse works in it right away.
- [ ] No drop in frame rate.
- [ ] After the game the panel is gone and the game is under Matches.

## Do enemy items update at once?
Riot doesn't say. Two players on opposing teams each turn on **Settings > Diagnostics > Record games for testing** in a custom game. One buys an item out of sight, waits a minute and then walks into view. If the item appears in the other recording only then, enemy items are "last seen", like on the scoreboard. If it appears at once, stop using the live advice and open an issue, because the overlay would show something you can't see.
