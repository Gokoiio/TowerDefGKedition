# TowerDefGKedition

A touch-first tower defense game that runs directly in a modern browser. It is built with HTML, CSS, vanilla JavaScript modules, and Canvas; there are no packages or build step.

## Run locally

From the project directory, start any static web server, for example:

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000` in a browser. The game saves scores, unlocked battlefields, achievements, difficulty, and audio settings in local storage.

## Play

Choose a defense, then tap or click open ground to place it. Tap a deployed tower to inspect it, upgrade it, sell it, or change its target priority between First, Strongest, and Closest. Rangers and other attacking defenses default to First; Longshot defaults to Strongest. Beacon is a support tower that increases the range and fire rate of nearby defenses; overlapping Beacon auras do not stack. Start each wave when ready; pause or change speed at any time. On desktop, `1`–`7` select a defense, `Space` pauses, and `Esc` cancels placement.

Campaign unlocks six battlefields as you finish each 30-wave operation. Ember Quay, Mireglass Fen, and Starfall Crater add increasingly difficult routes and distinct terrain palettes. Endless continues until the core is lost, and Challenge offers a shorter run with restricted defenses. Relaxed, Standard, and Veteran difficulty settings are available.
