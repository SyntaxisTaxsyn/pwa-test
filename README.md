# PWA Starter

A small, app-neutral HTML/CSS/JavaScript PWA shell for GitHub Pages. There is no build step: GitHub Pages publishes the files in the repository root.

## Check-in and release loop

1. Make a focused change in a chat connected to this project.
2. Review the changed files and diff.
3. Create a Git commit as the check-in point. A commit records a snapshot locally; it does not publish the site by itself.
4. Push the commit to `main` or `master`. That push starts the GitHub Actions workflow in `.github/workflows/deploy.yml`.
5. When the workflow succeeds, GitHub Pages serves that commit. Open the Pages URL on the phone and refresh the installed PWA to pick up the update.

For changes you want to review before publishing, make a branch and merge it into the repository's default branch after review. Pushes to `main` or `master` deploy.

## One-time GitHub setup

1. Create a GitHub repository and push this project to its `main` branch.
2. In the repository, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
3. Open **Actions** and confirm that **Deploy PWA to GitHub Pages** completes. The deployment job exposes the published URL.
4. Open that URL on the phone, then use the browser's **Add to Home Screen** option to install it.

The workflow uploads the repository root as the Pages artifact. Keep credentials, local settings, and private data out of this repository.

## PWA notes

- Asset and manifest URLs are relative so the app works at a GitHub project URL such as `https://account.github.io/repository/`.
- The service worker caches the app shell for offline startup. Change `CACHE_NAME` in `sw.js` when changing the cached file list or cache behavior.
- This starter has no app data yet. When data is added, keep it separate from the service-worker cache and migrate it deliberately if its format changes.
