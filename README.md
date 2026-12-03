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

## Try the demo

Open `/` for a new conversation or `/c/staging-deploy` for a chat with tool activity and an approval. The sidebar also links to Skills, Memory, and Scheduled Tasks.

The demo uses `src/mockup-data.ts` for its fixtures and simulated outcomes. Chat history and changes to skills, memory, and tasks are saved in the current browser. Attachments are represented by their filenames in the demo.

## Docker

Build and start the production image from the repository root.

```sh
docker build -t hermes-ui .
docker run --rm --name hermes-ui -p 8080:8080 hermes-ui
```

Open `http://localhost:8080` to check the container. For phone installation, serve the app at the root of an HTTPS domain and forward requests from your HTTPS reverse proxy to the container on port `8080`.

## Install on a phone

Serve the contents of `dist/` over HTTPS after running `npm run build`. On Android, open the app in Chrome and choose **Install app** from the browser menu. On iPhone, open it in Safari, choose **Share → Add to Home Screen**, and enable **Open as Web App** if offered.

For local testing, run `npm run build` and then `npm run preview`. The service worker caches the built interface so it can reopen offline after the first successful visit.

## Frontend foundation

- Tailwind CSS and shadcn/ui with Radix primitives for buttons, dialogs, dropdown menus, and switches.
- TanStack Query is configured at the app root for REST data. Zustand manages interface state and persists local demo changes.
- `ResponseMarkdown` renders Markdown with GFM support and loads Shiki on demand for fenced code blocks. Unrecognized languages render as plain code.
