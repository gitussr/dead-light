# DEAD LIGHT

A first-person horror game that runs in the browser. Open `index.html` and play. Best with headphones, in the dark.

**For adults only (18+). Contains gore, rotting bodies, vermin, loud jumpscares and flickering lights.** The title screen has a volume slider and a "Reduce flashing" option.

- Eight floors, from Underground to the Roof Top (by way of a kitchen, and a hospital with its morgue), plus the Endless Maze: a new layout every time, 999 sectors. Walls, items, creatures and scares also move on the eight floors, so a second game is not the first one again
- The writing on the walls is badly spelled, half of it is backwards, and the red writing is good advice. The black writing, scratched in with nails, is by the dead, and it lies
- Before each floor a toe tag, kept ready for you, says what to find there and what to watch out for
- Small hints on the screen say what to do next
- Frightened dogs and cats sit in dark corners. Pet them to save them: it calms your mind, and they go and wait for you by the exit. One of them may not be a pet. The real ones shiver
- Above the Underground a drawer may hold a gun with six bullets. It kills rats, opens a padlock, and a ringing pipe draws them away. It does nothing at all to the dead, except make them angry
- If you hear something pouring, there may be a boy with his face to the wall. He does not like the light. He runs away once, then he comes back and stands behind you with his mouth open. He follows your flashlight, and every time you switch it on or off he is closer
- On one of the floors there is a quiet room. It locks for two minutes, and all you hear is your own body
- With the flashlight off your eyes get used to the dark and see a little, in blue. It saves the battery and hides you, but it wears down your sanity
- Dying makes a floor a little easier each time, up to four times
- You never see what is hunting you, until it has you. Watch the lamps, the floor, and listen
- Except her: now and then a white face looks round a corner. Usually she runs. If she comes for you, only a locker keeps her off
- Search drawers for coins and a small key; a locked box on every floor but the last hides a secret
- Vending machines sell cold drinks (run without tiring) and protein bars (come back once after being caught)
- One or two players (split screen, on one keyboard: Options, then "Two players")
- FLOORS on the title screen shows which floors are open and which are still locked
- The title screen plays parts of a recorded track (`src/theme.mp3`). Now and then, the scare that ends the game plays a voice clip (`src/caught.mp3`); the other times it is one of ten generated endings. Every other sound and piece of music is generated in code, in the background (web workers), so building them never freezes the game. Phones get lighter sound settings and a smaller copy of the track (`src/theme-small.mp3`)

Everything is inside `index.html`, so it plays without internet.

The web version is the `web/` folder: the same game in parts, with a loading screen. `sh build.sh` makes it, and `vercel deploy --prod` puts it online. On an https address Chrome and Edge can show INSTALL THE GAME on the title screen; on an iPhone or iPad use Share, then Add to Home Screen. Once it has loaded, it also works offline.

On a phone or tablet the touch controls appear by themselves: left thumb moves, right thumb looks. Sideways works best. Two players need a keyboard.

| Key | Action |
| --- | --- |
| WASD / mouse | Move / look |
| Shift | Run (loud) |
| C | Crouch (silent) |
| Space | Jump |
| E | Use, hide, read, search |
| 1 / 2 | Buy a drink / protein bar at a vending machine |
| F | Flashlight |
| Click | Shoot, once you have found the gun |
| M | Music on or off |
| Esc | Pause |

To change the game, edit the files in `src/`, add the new version on top of `CHANGELOG.md`, and run `sh build.sh`. The version number on the site comes from that file.

---

© 2026. Developed by [Chiranjit Karmakar](https://chiranjitkarmakar.com)
