# Hermes UI

React frontend for Hermes Agent. The UI and its same-origin Hermes proxy can run together as a Node service or as a Docker container.

## Start Hermes

Set these values in `~/.hermes/.env` on the Hermes host and start the gateway.

```dotenv
API_SERVER_ENABLED=true
API_SERVER_KEY=<your-hermes-api-key>
```

```sh
hermes gateway
```

## Run Hermes UI

Use Node.js 24, the same version used in the production image.

```sh
npm ci
npm run dev
```

Development starts Vite and the Node proxy together. For production, run `npm run build` and then `npm start`. An interactive start prompts for the Hermes URL and key only when missing, masks the key, and saves the settings in a gitignored `.env` with owner-only permissions. For unattended starts, provide the values in the environment or copy `.env.example` to `.env` and fill it in.

| Variable | Purpose |
| --- | --- |
| `HERMES_URL` | Hermes API base URL as seen by the Node server. The setup prompt defaults to `http://127.0.0.1:8642`. |
| `HERMES_API_KEY` | The gateway's `API_SERVER_KEY`. Used only by the Node proxy. |
| `PORT` | Node proxy port. Defaults to `8080`. |
| `HOST` | Node bind address. Defaults to `127.0.0.1` locally and `0.0.0.0` inside Docker. |
| `PUBLIC_ORIGIN` | HTTPS origin of the UI when using an authenticated reverse proxy. Preserve the original Host header and disable buffering for SSE. |
| `HERMES_DASHBOARD_URL` | Optional private Web Dashboard URL for skills management. |
| `HERMES_DASHBOARD_TOKEN` | Optional Dashboard deployment session token. Supply it together with the Dashboard URL. |
| `HERMES_UI_ENV_FILE` | Optional path for setup persistence. Defaults to the repository's `.env` locally and `/config/.env` in Docker. |
| `VITE_USE_MOCKS` | Set to `true` before development or a build to enable the separate demo mode. |

The server adds the Hermes bearer token to requests under `/hermes/` and streams events directly. Keep the server on loopback or behind an authenticated reverse proxy when serving the UI remotely. `PUBLIC_ORIGIN` configures the browser origin check and does not supply authentication.

## Docker

```sh
docker build -t hermes-ui .
docker run -it --name hermes-ui -p 127.0.0.1:8080:8080 -v hermes-ui-config:/config hermes-ui
```

The named volume keeps settings across container replacements. Use a Hermes address reachable from the container. If Hermes is bound to Linux host loopback on the same machine, use `--network host -e HOST=127.0.0.1` in place of `-p 127.0.0.1:8080:8080`. For unattended deployments, provide the environment variables with `--env-file` or your deployment's secret manager.

## Connectivity and limitations

- Sessions and messages use the Sessions API. Chat uses the Runs API, targets the session with `session_id`, and sends a fresh idempotency key for each new turn. Stream reconnects resume with `Last-Event-ID`. The run accepts a per-turn model and provider. Where supported, Quick and Reason map to low and high reasoning effort.
- Jobs use the Jobs API for listing and controls. The create box sends the input unchanged in a new chat so Hermes can interpret its schedule. An agent without the cron tool cannot create that task from chat.
- Skills are listed by the Hermes API. Enablement, Hub search, and installs use allowlisted Web Dashboard routes when configured. An install calls the Dashboard's native background action, which runs `hermes skills install <identifier> --yes` on the Hermes host. Controls are disabled when the Dashboard is unavailable.
- Memory editing and uploads are not connected. A profile-scoped, read-only Dashboard memory plugin is proposed separately. Agent-owned browser state is kept separate from the demo fixtures in `src/mockup-data.ts`.
- API contracts were checked against the public Hermes documentation and implementation. Integration with a live instance still needs verification.

## Install on a phone

Serve the production app over HTTPS. On Android, open it in Chrome and choose **Install app**. On iPhone, open it in Safari and choose **Share → Add to Home Screen**. The service worker caches the built interface for offline reopening. Live Hermes requests require connectivity.
