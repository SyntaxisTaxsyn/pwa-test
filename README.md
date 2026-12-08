# Track Puzzle

A mobile-first HTML/CSS/JavaScript track puzzle PWA for GitHub Pages. There is no bundler or dependency installation; the workflow stamps release metadata and publishes the files in the repository root.

## Check-in and release loop

1. Make a focused change in a chat connected to this project.
2. Review the changed files and diff.
3. Create a Git commit as the check-in point. A commit records a snapshot locally; it does not publish the site by itself.
4. Push the commit to `main` or `master`. That push starts the GitHub Actions workflow in `.github/workflows/deploy.yml`.
5. When the workflow succeeds, GitHub Pages serves that commit. Open the installed PWA; it checks for the new service worker, switches to the new cache, reloads, and displays the deployed build number.

For changes you want to review before publishing, make a branch and merge it into the repository's default branch after review. Pushes to `main` or `master` deploy.

## One-time GitHub setup

1. Create a GitHub repository and push this project to its `main` branch.
2. In the repository, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
3. Open **Actions** and confirm that **Deploy PWA to GitHub Pages** completes. The deployment job exposes the published URL.
4. Open that URL on the phone and use the browser's **Add to Home Screen** option. On iPhone or iPad, open it in Safari and choose **Share → Add to Home Screen**.

The workflow uploads the repository root as the Pages artifact. Keep credentials, local settings, and private data out of this repository.

## PWA notes

- Asset and manifest URLs are relative so the app works at a GitHub project URL such as `https://account.github.io/repository/`.
- GitHub Actions stamps each deployment with its run number and attempt in `build.json` and the service-worker cache name. New check-ins therefore produce a new app cache automatically.
- The service worker caches the app shell for offline startup. Keep the `__BUILD_ID__` marker in `sw.js`; the workflow replaces it in the deployed artifact.
- iOS uses the linked 180×180 PNG Web Clip icon; if an existing Home Screen shortcut keeps its previous icon, remove that shortcut and add the site again after deployment.
- Puzzle progress is stored locally on the device and is separate from the service-worker cache. There is no cross-device sync in this build.

## Game rules in the current build

- The first board is the fixed 8×8 track puzzle shown in the design reference. Each puzzle has 1–3 grey anchor pieces selected from the route, excluding the endpoints. Anchors display their required piece and cannot be changed. **New puzzle** in the rules menu generates a new route with start and end pieces at randomized board-edge positions; endpoints may be straight or curved and must exit the board.
- Clues are generated from the intended completed route. The built-in path solver counts solutions up to two and refuses to load a puzzle unless exactly one valid route satisfies the row and column clues, fixed endpoint exits, and anchor pieces. If a random route cannot be validated quickly, the generator uses a symmetry-transformed version of the last validated puzzle.
- Temporary **Show solution** and **Clear board** controls are available while the puzzle is being built and tested.
- Place unlimited straight and corner pieces to make one continuous route from start to end. Every piece must connect to the route; branches, disconnected segments, and loops do not pass **Check**.
- Clue numbers are black while under target, green when matched, and red when over. No-entry marks reserve empty cells and do not count as track.
- Hints choose a misplaced piece first, then a missing solution piece. The same board arrangement produces the same hint. The first hint adds 10 seconds, with the penalty increasing by 10 seconds each use; hints cool down for 10 seconds.
- The timer starts on the first puzzle interaction or when started with the timer control. It stops when **Check** accepts the route. Board progress and timer state are saved on the device.
- The current random generator validates each route with the same clue builder and uniqueness validator. Puzzle-of-the-day is planned for a later stage.
