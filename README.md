# Hermes UI

Frontend for Hermes built with React, Vite, and TypeScript.

## Development

```sh
npm ci
npm run dev
npm run lint
npm run build
```

Vite requires Node.js 20.19+ or 22.12+.

## Install on a phone

Serve the contents of `dist/` over HTTPS after running `npm run build`. On Android, open the app in Chrome and choose **Install app** from the browser menu. On iPhone, open it in Safari, choose **Share → Add to Home Screen**, and enable **Open as Web App** if offered.

For local testing, run `npm run build` and then `npm run preview`. The service worker caches the built interface so it can reopen offline after the first successful visit.

## Frontend foundation

- Tailwind CSS and shadcn/ui with Radix primitives for buttons, dialogs, dropdown menus, and switches.
- TanStack Query is configured at the app root for REST data. Zustand is available for interface state as screens are added.
- `ResponseMarkdown` renders Markdown with GFM support and loads Shiki on demand for fenced code blocks. Unrecognized languages render as plain code.
