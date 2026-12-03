# Contributing to Hermes UI

Thanks for contributing to Hermes UI. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md) when participating.

## Report a bug or suggest a change

Search [existing issues](https://github.com/ragnarok22/hermes-ui/issues) before opening one. Use the [bug report or feature request form](https://github.com/ragnarok22/hermes-ui/issues/new/choose). For larger changes, open an issue first to discuss the approach.

Report suspected vulnerabilities privately using the [security policy](SECURITY.md).

## Run the project locally

Use Node.js 24 or later and npm. Fork and clone the repository, then run:

```sh
npm ci
npm run dev
```

Open the URL printed by Vite, usually `http://localhost:5173`. To work without a Hermes Agent, add `VITE_USE_MOCKS=true` to your local `.env` before starting. For a live connection, follow the [Node.js setup](INSTALLATION.md#nodejs).

The web app lives in `src/`, the UI server in `server/`, and the optional Hermes Dashboard plugin in `plugins/`. Follow the naming conventions in [AGENTS.md](AGENTS.md).

## Open a pull request

1. Make a focused change on a branch. Update the relevant docs if usage or setup changes.
2. Run the checks relevant to your change. Use `npm run typecheck` and `npm run lint:check` for code changes, and `npm run format:check -- path/to/changed-file` to check formatting (replace the example path). Run `npm test` for affected tests, or select a file with `npm test -- tests/updates.test.mjs`. For changes that affect the production build, also run `npm run build`.
3. Describe what changed, why, and how you verified it in the pull request. Link any related issue and include screenshots for visible changes when helpful.

Keep API keys, Dashboard tokens, private setup links, and real chat data out of commits, logs, and screenshots.
