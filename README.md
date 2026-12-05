# Spel

A browser game for children, built with Vite + vanilla JS and hosted on GitHub Pages.

## Develop
```bash
npm install
npm run dev      # hot-reload at http://localhost:5173
npm test
npm run build    # output in dist/
```

## Layout
- `src/game/` – pure game logic (testable, no DOM)
- `src/main.js` – canvas rendering and input
- `public/` – static files copied as-is (favicon, later: sounds, images)
- `assets/` – source art/audio not shipped directly
- `tests/` – unit tests (Vitest)
- `.github/workflows/` – CI (every branch/PR) and deploy (push to `main`)

## Deploy
1. Repo **Settings → Pages → Source: GitHub Actions** (one-time).
2. Push/merge to `main`. The site appears at `https://<user>.github.io/spel/`.
3. The footer of the page shows the commit and build time, to confirm the deploy is current.
