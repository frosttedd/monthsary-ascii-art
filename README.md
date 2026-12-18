# ASCII Monthsary

A mobile-first, all-ASCII monthsary gift. React + Vite + Tailwind, canvas grids, no images.
Builds to **one static `dist/index.html`** (font + JS + CSS inlined).

## Edit your content
Everything personal lives in **`src/config.ts`**: `LETTER`, `TO_NAME`, `FROM_NAME`, title lines, palette, timings.

## Run locally
```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # outputs dist/
npm run preview    # serve the production build
```

## Deploy free
**Netlify (fastest):** run `npm run build`, open https://app.netlify.com/drop and drag the `dist` folder in. You get a `*.netlify.app` link; rename it in Site settings.

**Vercel:** push to GitHub → vercel.com → Add New Project → import the repo. Framework: Vite, build `npm run build`, output `dist`. Deploy.

**GitHub Pages:** push to GitHub → Settings → Pages → Source: *GitHub Actions* → pick the "Static HTML / Vite" workflow
(build `npm run build`, publish `dist`). Link: `https://<user>.github.io/<repo>/`.
Everything is inlined into one HTML file, so subpath hosting works with no config changes.
