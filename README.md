# DEAD LIGHT

A first-person horror game that runs in the browser. Open `index.html` and play. Best with headphones, in the dark.

**Contains loud jumpscares and flickering lights.** The title screen has a volume slider and a "Reduce flashing" option.

- Six levels, plus the Endless Maze: a new layout every time, 999 sectors
- You never see what is hunting you, until it has you. Watch the lamps, the floor, and listen
- Search drawers for coins and a small key; a locked box on levels 0-4 hides a secret
- Vending machines sell cold drinks (run without tiring) and protein bars (come back once after being caught)
- One or two players (split screen)
- The title screen plays parts of a recorded track (`src/theme.mp3`). Every other sound and piece of music is generated in code

An internet connection is needed the first time, for Three.js and the fonts.

| Key | Action |
| --- | --- |
| WASD / mouse | Move / look |
| Shift | Run (loud) |
| C | Crouch (silent) |
| Space | Jump |
| E | Use, hide, read, search |
| 1 / 2 | Buy a drink / protein bar at a vending machine |
| F | Flashlight |
| M | Music on or off |
| Esc | Pause |

To change the game, edit the files in `src/` and run `sh build.sh`.
