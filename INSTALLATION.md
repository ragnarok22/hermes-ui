# Install Hermes UI

Use a recent [Hermes Agent](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart) installation with a configured model provider for live use. You also need Git and either [Node.js 24](https://nodejs.org/en/download) with npm or [Docker](https://docs.docker.com/get-docker/). Node.js 24 matches the Docker image. To try the interface without an agent, skip to [Demo mode](#demo-mode).

## When Hermes installs the UI

1. Configure Hermes UI for the active Hermes profile. Use the local [Node.js setup](#nodejs) unless the user asks for [Docker](#docker).
2. Reuse the existing gateway and API key when available, preserve the profile's configuration, keep services on loopback, and keep credentials out of chat and logs.
3. If restarting the gateway would interrupt the current conversation, tell the user how to resume before restarting it.
4. [Verify that the UI can reach the gateway](#verify-and-use-the-ui), then give the user the local URL and show them how to start a chat, browse skills, and manage scheduled tasks.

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

If the gateway address or key is missing, the UI server starts and prints a private setup link. Open that link and fill in the missing values. On the same machine, the API base URL is normally `http://127.0.0.1:8642`. Use the base URL without a `/v1` suffix and enter the gateway's `API_SERVER_KEY` if prompted.

Hermes UI checks the gateway and key, then saves the missing settings to its gitignored `.env` with owner-only permissions. The browser does not persist the key. The setup link is valid until setup succeeds or the UI server restarts. Keep it private.

To skip browser setup, provide these variables in the service environment or create a private `.env` using [`.env.example`](.env.example). On Linux and macOS, use `chmod 600 .env` to limit file access to its owner.

```dotenv
HERMES_URL=http://127.0.0.1:8642
HERMES_API_KEY=<same-key-as-API_SERVER_KEY>
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080). The local server binds to `127.0.0.1` by default. Set `PORT` in the UI environment if `8080` is in use.

For development, run `npm run dev`. Use the private setup link if the server prints one. Otherwise open the URL Vite prints, normally `http://localhost:5173`.

## Docker

```sh
docker build -t hermes-ui .
```

If the gateway runs on the same Linux host and binds to loopback, use [host networking](https://docs.docker.com/engine/network/drivers/host/). This gives the container access to the host's gateway while the UI itself binds to loopback.

```sh
docker run -it --name hermes-ui --network host -e HOST=127.0.0.1 \
  -v hermes-ui-config:/config hermes-ui
```

If the gateway has a private address reachable from the container, use a dedicated bridge network and publish the UI on host loopback. Use Docker Engine 28 or later for loopback port publishing. Add the bridge gateway's exact IP to `TRUSTED_PROXY_IPS` so the UI accepts the host's forwarded connection. Enter the gateway address as seen from the container during setup. See [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/).

```sh
docker network create hermes-ui-private
bridge_gateway=$(docker network inspect -f '{{ (index .IPAM.Config 0).Gateway }}' hermes-ui-private)
docker run -it --name hermes-ui --network hermes-ui-private \
  -e HOST=0.0.0.0 -e "TRUSTED_PROXY_IPS=${bridge_gateway:?Missing Docker bridge gateway IP}" \
  -p 127.0.0.1:8080:8080 \
  -v hermes-ui-config:/config hermes-ui
```

Choose one command above. On first run, open the private setup link from the container output or `docker logs hermes-ui`. If the UI uses a different host port, use that port in the link and keep its fragment. The named volume retains the setup file between container replacements. To skip setup, supply the UI variables with `--env-file .env` or a secret manager. Keep the volume private because it can contain the API key. Use `docker stop hermes-ui` to stop the container and `docker start hermes-ui` to resume it after initial setup.

## Verify and use the UI

Check the proxy from the UI host.

```sh
curl -fsS http://127.0.0.1:8080/hermes/v1/capabilities
```

A JSON capabilities response confirms that the proxy reached the gateway with its server-side key. A `401` points to a mismatched API key, a `404` may indicate an unsupported endpoint or an incorrect base URL, and a `502` indicates an upstream connection problem or redirect. Adjust the URL or settings and restart the UI server after changing its environment.

- Open **New chat** and send a short message to verify that the reply streams. The sidebar lists previous sessions.
- Open **Skills** to see the installed skills. The optional Dashboard connection enables changes and catalog search.
- Open **Scheduled tasks** to see and manage jobs. Creating a task opens a chat for Hermes to interpret the schedule. The agent needs its cron tool enabled to create the job.

## Optional Skills management

The UI server can use an existing private Dashboard that supports deployment session-token authentication. Keep the Dashboard bound to loopback when running it on the same host with `hermes dashboard --no-open --host 127.0.0.1 --port 9119`. Provision a Dashboard token separately from the gateway key using the [Hermes Dashboard session-token instructions](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#deployment-session-token-provider-token-only-deployments).

Once the Dashboard accepts that token, add both settings to the UI server's environment and restart it. For Docker, use the Dashboard URL as seen from the container.

```dotenv
HERMES_DASHBOARD_URL=http://127.0.0.1:9119
HERMES_DASHBOARD_TOKEN=<dashboard-deployment-session-token>
```

Hermes UI sends this secret from the server in `X-Hermes-Session-Token`. Confirm the connection with `curl -fsS http://127.0.0.1:8080/hermes/dashboard/api/skills`. If the Dashboard rejects the token, leave both settings unset to use the read-only skills list from the gateway.

## Optional read-only Memory

Run these commands on the Hermes host as the user who runs the Dashboard.

```sh
mkdir -p ~/.hermes/plugins
cp -R plugins/hermes-ui-memory ~/.hermes/plugins/
```

Add `hermes-ui-memory` to `plugins.enabled` in the active profile's `config.yaml` and keep the existing entries. Provide two separate secrets in the Dashboard service environment or the profile's `.env`.

```dotenv
HERMES_DASHBOARD_SESSION_TOKEN=<dashboard-session-secret>
HERMES_MEMORY_READ_TOKEN=<separate-memory-read-secret>
```

Start or restart the Dashboard with `hermes dashboard --host 127.0.0.1 --port 9119 --no-open`. For a named profile, use `hermes --profile <name> dashboard --isolated --host 127.0.0.1 --port 9119 --no-open`. Use the same profile as the gateway, and verify that port 9119 listens on loopback.

Set `HERMES_DASHBOARD_URL=http://127.0.0.1:9119` and `HERMES_DASHBOARD_TOKEN` as described above. Add the separate `HERMES_MEMORY_READ_TOKEN` to the UI environment and restart Hermes UI. The UI and Dashboard both require loopback when Memory is enabled. For Docker on the same Linux host, use the host-network command with `HOST=127.0.0.1`. Open **Memory** to read both files. To change an entry, ask Hermes in chat.

## Install on a phone

For access from an authorized phone, keep the UI on loopback and run `tailscale serve --bg http://127.0.0.1:8080` on the UI host. Limit access in your tailnet policy, leave Funnel off for the UI, and set `PUBLIC_ORIGIN` to the HTTPS URL assigned by Serve.

An authenticated reverse proxy can also serve the UI at the root of a private HTTPS site. Forward the original Host header and disable response buffering so chat replies stream as they arrive. Set `PUBLIC_ORIGIN` to match the browser URL. Keep direct access to the UI port restricted to the proxy.

Hermes UI accepts loopback connections by default. If the proxy connects from another address, set `TRUSTED_PROXY_IPS` to its exact socket peer IP. Use comma-separated IPv4 or IPv6 literals for multiple proxies. This grants those peers access to the UI and its API. The proxy supplies user authentication. Hermes UI takes the peer address from the TCP socket and ignores forwarding headers for access decisions. `PUBLIC_ORIGIN` validates the browser origin separately.

- **Android** — Open the HTTPS URL in Chrome and choose **Install app**, or **Add to Home screen → Install**. [PWA installation guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)
- **iPhone** — Open the HTTPS URL in Safari and choose **Share → Add to Home Screen**. Enable **Open as Web App** if shown. [Apple's Safari guide](https://support.apple.com/guide/iphone/iphea86e5236/ios)

After the first online visit, the cached interface can reopen offline. Live chats and other live Hermes operations require a connection.

## Demo mode

Set `VITE_USE_MOCKS=true` in the UI's `.env` and run `npm run dev`. Open `/c/staging-deploy` for a sample chat with tool activity and an approval. To run the demo as a production build, keep the flag set for both `npm run build` and `npm start`. Rebuild after changing the flag.

For a Docker demo on Linux, use a separate image and a loopback listener with host networking.

```sh
docker build --build-arg VITE_USE_MOCKS=true -t hermes-ui-demo .
docker run --rm --network host -e PORT=8081 -e VITE_USE_MOCKS=true hermes-ui-demo
```

Open [http://127.0.0.1:8081/c/staging-deploy](http://127.0.0.1:8081/c/staging-deploy). Demo data lives in [`src/mockup-data.ts`](src/mockup-data.ts), and changes are saved in the current browser.
