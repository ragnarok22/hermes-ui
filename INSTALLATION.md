# Install Hermes UI

Use a recent [Hermes Agent](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart) installation with a configured model provider for live use. You also need Git and either [Node.js 24](https://nodejs.org/en/download) with npm or [Docker](https://docs.docker.com/get-docker/). Node.js 24 matches the Docker image. To try the interface without an agent, skip to [Demo mode](#demo-mode).

## Enable the Hermes API

1. Edit the `.env` for the profile you want to connect. The default is `~/.hermes/.env`. A standard named profile uses `~/.hermes/profiles/<name>/.env`. Update the relevant entries in place. Keep the current API key and port if they are already configured. Otherwise, create a strong random key and keep it private.

   ```dotenv
   API_SERVER_ENABLED=true
   API_SERVER_HOST=127.0.0.1
   API_SERVER_PORT=8642
   API_SERVER_KEY=<your-private-key>
   ```

2. Start the gateway with `hermes gateway run` in a separate terminal. If it already runs as a service, restart it through its existing service manager to pick up changes. For a named profile, pass `-p <name>` before `gateway`.
3. On the Hermes host, check that `curl -fsS http://127.0.0.1:8642/health` returns `{"status":"ok"}`. Use the configured port if it differs.

The [Hermes API reference](https://hermes-agent.nousresearch.com/docs/user-guide/features/api-server) and [profile guide](https://hermes-agent.nousresearch.com/docs/user-guide/profiles) cover the gateway settings.

## Get the source

```sh
git clone https://github.com/ragnarok22/hermes-ui.git
cd hermes-ui
```

Run the commands below from this directory.

## Node.js

```sh
npm ci
npm run build
npm start
```

At the first interactive start, enter the Hermes API base URL and the gateway's `API_SERVER_KEY`. On the same machine, the URL is normally `http://127.0.0.1:8642`. Use the base URL without a `/v1` suffix. The prompt masks the key and saves missing settings to the gitignored `.env`.

For unattended starts, provide these variables in the service environment or create a private `.env` using [`.env.example`](.env.example). On Linux and macOS, use `chmod 600 .env` to limit file access to its owner.

```dotenv
HERMES_URL=http://127.0.0.1:8642
HERMES_API_KEY=<same-key-as-API_SERVER_KEY>
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080). The local server binds to `127.0.0.1` by default. Set `PORT` in the UI environment if `8080` is in use.

For development, run `npm run dev` and open the URL Vite prints, normally `http://localhost:5173`. This starts Vite and the API proxy together.

## Docker

```sh
docker build -t hermes-ui .
```

If the gateway runs on the same Linux host and binds to loopback, use [host networking](https://docs.docker.com/engine/network/drivers/host/). This gives the container access to the host's gateway while the UI itself binds to loopback.

```sh
docker run -it --name hermes-ui --network host -e HOST=127.0.0.1 \
  -v hermes-ui-config:/config hermes-ui
```

If the gateway already has a private address reachable from the container, publish the UI on host loopback and enter that private API URL at setup. In this mode `127.0.0.1` inside the container refers to the container itself. Use the Node.js setup if Docker cannot reach your loopback-only gateway. See [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/).

```sh
docker run -it --name hermes-ui -p 127.0.0.1:8080:8080 \
  -v hermes-ui-config:/config hermes-ui
```

Choose one command above, then open [http://127.0.0.1:8080](http://127.0.0.1:8080). The named volume retains the setup file between container replacements. For unattended startup, supply the UI variables with `--env-file .env` or a secret manager. Keep the volume private because it can contain the API key. Use `docker stop hermes-ui` to stop the container and `docker start hermes-ui` to resume it after initial setup.

## Verify and use the UI

Check the proxy from the UI host.

```sh
curl -fsS http://127.0.0.1:8080/hermes/v1/capabilities
```

A JSON capabilities response confirms that the proxy reached the gateway with its server-side key. A `401` points to a mismatched API key, a `404` may indicate an unsupported endpoint or an incorrect base URL, and a `502` indicates an upstream connection problem or redirect. Adjust the URL or settings and restart the UI server after changing its environment.

- Open **Nuevo chat** and send a short message to verify that the reply streams. The sidebar lists previous sessions.
- Open **Skills** to see the installed skills. The optional Dashboard connection enables changes and catalog search.
- Open **Tareas programadas** to see and manage jobs. Creating a task opens a chat for Hermes to interpret the schedule. The agent needs its cron tool enabled to create the job.

## Optional Skills management

The UI server can use an existing private Dashboard that supports deployment session-token authentication. Keep the Dashboard bound to loopback when running it on the same host with `hermes dashboard --no-open --host 127.0.0.1 --port 9119`. Provision a Dashboard token separately from the gateway key using the [Hermes Dashboard session-token instructions](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#deployment-session-token-provider-token-only-deployments).

Once the Dashboard accepts that token, add both settings to the UI server's environment and restart it. For Docker, use the Dashboard URL as seen from the container.

```dotenv
HERMES_DASHBOARD_URL=http://127.0.0.1:9119
HERMES_DASHBOARD_TOKEN=<dashboard-deployment-session-token>
```

Hermes UI sends this secret from the server in `X-Hermes-Session-Token`. Confirm the connection with `curl -fsS http://127.0.0.1:8080/hermes/dashboard/api/skills`. If the Dashboard rejects the token, leave both settings unset to use the read-only skills list from the gateway.

## Install on a phone

Serve the production UI at the root of an HTTPS site behind an **authenticated reverse proxy**. Keep the UI backend private and forward the original Host header. Disable response buffering for server-sent events so chat replies stream as they arrive. Set `PUBLIC_ORIGIN=https://your-ui-host.example` on the UI server to match the browser URL. The reverse proxy supplies authentication. `PUBLIC_ORIGIN` only configures the UI server's origin check.

- **Android** — Open the HTTPS URL in Chrome and choose **Install app**, or **Add to Home screen → Install**. [PWA installation guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)
- **iPhone** — Open the HTTPS URL in Safari and choose **Share → Add to Home Screen**. Enable **Open as Web App** if shown. [Apple's Safari guide](https://support.apple.com/guide/iphone/iphea86e5236/ios)

After the first online visit, the cached interface can reopen offline. Live chats and other live Hermes operations require a connection.

## Demo mode

Set `VITE_USE_MOCKS=true` in the UI's `.env` and run `npm run dev`. Open `/c/staging-deploy` for a sample chat with tool activity and an approval. To run the demo as a production build, keep the flag set for both `npm run build` and `npm start`. Rebuild after changing the flag.

For a Docker demo, use a separate image and container.

```sh
docker build --build-arg VITE_USE_MOCKS=true -t hermes-ui-demo .
docker run --rm -e VITE_USE_MOCKS=true -p 127.0.0.1:8081:8080 hermes-ui-demo
```

Open [http://127.0.0.1:8081/c/staging-deploy](http://127.0.0.1:8081/c/staging-deploy). Demo data lives in [`src/mockup-data.ts`](src/mockup-data.ts), and changes are saved in the current browser.
