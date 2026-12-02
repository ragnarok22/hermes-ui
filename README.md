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

## Frontend foundation

- Tailwind CSS and shadcn/ui with Radix primitives for buttons, dialogs, dropdown menus, and switches.
- TanStack Query is configured at the app root for REST data. Zustand is available for interface state as screens are added.
- `ResponseMarkdown` renders Markdown with GFM support and loads Shiki on demand for fenced code blocks. Unrecognized languages render as plain code.
