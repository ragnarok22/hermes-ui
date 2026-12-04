# Install Hermes UI

Use a recent [Hermes Agent](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart) installation with a configured model provider. The recommended install uses [Docker](https://docs.docker.com/get-docker/) with Docker Compose v2.24.4 or later. For development or a local build, see [Node.js](#nodejs).

Keep the [Hermes gateway running with its API enabled](#enable-the-hermes-api). It handles scheduled tasks, including schedules, time zones, skills, delivery, and run status. To choose a configured delivery channel, create or edit script-only tasks, or choose a model per task, also connect the [Hermes Dashboard](#optional-dashboard-connection) for the same profile.

## When Hermes installs the UI

1. Configure Hermes UI for the active Hermes profile and any other profiles the user wants to connect. Use the published [Docker image](#docker) when Docker Compose can reach the gateway, or use the [Node.js setup](#nodejs).
2. Reuse the existing gateway and API keys when available. If you can already read the selected profiles' keys on this host, set them directly in Hermes UI's private service configuration using [unattended setup](#use-multiple-profiles). Preserve each profile's configuration, keep services on loopback, and keep credentials out of chat and logs.
3. If restarting the gateway would interrupt the current conversation, tell the user how to resume before restarting it.
4. [Verify that the UI can reach the gateway](#verify-and-use-the-ui), then give the user the local URL and show them how to start a chat, browse skills, and manage scheduled tasks.

## Enable the Hermes API

If the API is already enabled and its health check passes, skip to [Docker](#docker).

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

If you use a shared gateway, enable its API listener once. In each named profile's `.env`, set a separate `API_SERVER_KEY`; that profile doesn't need its own listener.

## Docker

The published image supports Linux on x86-64 and ARM64. If the gateway runs on the same Linux host and listens on loopback, use the default Compose file. It uses [host networking](https://docs.docker.com/engine/network/drivers/host/) so the UI can reach the gateway and listen only on `127.0.0.1`. For a gateway at a private address reachable from the container, see [Private bridge network](#private-bridge-network) before starting the UI. If no release is available yet, use [Node.js](#nodejs).

1. Download `compose.yaml` from the [latest release](https://github.com/ragnarok22/hermes-ui/releases/latest) into an empty directory, or run:

   ```sh
   mkdir -p hermes-ui
   cd hermes-ui
   curl -fsSLo compose.yaml https://github.com/ragnarok22/hermes-ui/releases/latest/download/compose.yaml
   ```

2. Start Hermes UI and find the private setup link.

   ```sh
   docker compose up -d
   docker compose logs hermes-ui
   ```

3. Open the private link and enter the profile's `API_SERVER_KEY`. The setup screen already uses `http://127.0.0.1:8642`; change the address if the gateway listens elsewhere. You can [connect more profiles](#use-multiple-profiles) now or later.

The setup link works until setup succeeds or the container restarts. Keep it private. Compose stores the connection in the `hermes-ui-config` volume, which is reused when the container is replaced. For an unattended install, put `HERMES_URL` and `HERMES_API_KEY` in a private `.env.docker` next to `compose.yaml`; Compose also reads other server settings from that file. Use `docker compose stop` and `docker compose start` to stop and resume the service.

If you previously installed with `docker run`, stop the old container before starting Compose. Compose reuses its `hermes-ui-config` volume.

### Private bridge network

Use this option when the gateway has a private address reachable from the container. The UI is published on host loopback; use Docker Engine 28 or later for loopback port publishing.

```sh
docker network create hermes-ui-private
docker network inspect -f '{{ (index .IPAM.Config 0).Gateway }}' hermes-ui-private
```

Set `TRUSTED_PROXY_IPS` in `.env.docker` to the exact bridge gateway IP printed above. Save this override as `compose.override.yaml` next to `compose.yaml`:

```yaml
services:
  hermes-ui:
    network_mode: !reset null
    networks:
      - private
    environment:
      HOST: 0.0.0.0
    ports:
      - '127.0.0.1:8080:8080'

networks:
  private:
    name: hermes-ui-private
    external: true
```

Continue with step 2 above. During setup, use the gateway address as seen from the container. If you change the published host port, use that port in the private setup link and keep the link's fragment.

### Update Hermes UI

From the directory containing `compose.yaml`, run:

```sh
docker compose pull && docker compose up -d
```

The default `stable` tag tracks the latest stable image. To pin a specific release, set `HERMES_UI_TAG` in the Compose project's `.env` to a published tag such as `v1.2.3`. To upgrade a pinned install, change that tag before running the update command. The `hermes-ui-config` volume retains the gateway connection.

To try a preview, download `compose.yaml` from its prerelease page or pin your existing install to its tag, such as `v1.3.0-beta.1`.

Open **Server diagnostics** to see the installed versions of Hermes Agent and Hermes UI. The UI checks GitHub for stable releases when opened and hourly while in use. Select **Check for updates** to check on demand; results are cached for five minutes. When an update is available, the yellow sidebar link opens the version details and release notes.

For GitHub notifications, select **Watch → Custom → Releases** on the [repository](https://github.com/ragnarok22/hermes-ui). Releases are announced after their Docker images are publicly accessible.

### Publish a release

Maintainers push a new `v`-prefixed, Docker-compatible tag from a commit containing the release workflow. A tag like `v1.2.3` updates `stable` and becomes the latest GitHub Release. Tags like `v1.3.0-beta.1` or `v1.3.0-rc.1` publish only their own image tag and are marked as prereleases.

The tagged commit must pass the same Node.js 24 checks and Docker smoke test as pull requests before any image is published. The workflow then checks anonymous access to the image before publishing the GitHub Release with generated notes and `compose.yaml` attached. To add a Markdown description above the generated notes, use an annotated tag: `git tag -a v1.2.3 --cleanup=verbatim -F release-notes.md`. GitHub creates the package as private on its first push: make the package public in its settings, then rerun the failed workflow.

## UmbrelOS

1. In the Umbrel App Store, add [Carlos Lugones’s Community App Store](https://github.com/CarlosLugones/hermes-ui-umbrel-app) and install **Hermes UI** alongside **Hermes Agent**.
2. In the Hermes Agent app’s data folder, open `hermes/.env`. Set `API_SERVER_HOST=0.0.0.0` and restart **Hermes Agent** so the API can listen on Umbrel’s app network. Keep the API port internal to that network.
3. In Umbrel, go to **Settings → Troubleshoot** and open the **Hermes UI** logs. Open the newest link labeled `Open the private first-run setup link`. It uses your Umbrel’s `.local` hostname and port `18891`. Keep the `#token=…` part when copying the link.
4. Paste the `API_SERVER_KEY` from the same Hermes Agent `.env` file and select **Connect**. The package already points to `http://hermes-agent_web_1:8642` inside Umbrel. Port `8080` is the internal web port of Hermes UI.

- **The app won’t open:** Use the `.local` address printed in the logs; the current package accepts that browser address rather than the device IP or a Tailscale address.
- **Hermes UI can’t reach the gateway:** Check that Hermes Agent is running, `API_SERVER_ENABLED=true` is set, and you restarted Hermes Agent after changing `API_SERVER_HOST`.
- **Hermes rejects the key:** Copy only the value of `API_SERVER_KEY` from the Hermes Agent profile you are connecting.

## CasaOS and Unraid

Both templates use the stable Docker image and host networking. Hermes UI listens on `127.0.0.1:8080` and needs an existing [Hermes Agent gateway with its API enabled](#enable-the-hermes-api). If Hermes Agent runs directly on the NAS, the UI can reach its gateway on `http://127.0.0.1:8642`. For an agent in a separate container or on another machine, use a private gateway URL reachable from the NAS.

- **CasaOS** — Open **App Store → Custom Install → Import**, paste the [CasaOS Compose template](deploy/casaos/docker-compose.yml), and install. To change `PORT` or `PUBLIC_ORIGIN`, edit the app's environment variables in CasaOS.
- **Unraid** — Copy the [Unraid XML template](deploy/unraid/hermes-ui.xml) to `/boot/config/plugins/dockerMan/templates-user/my-hermes-ui.xml` on your Unraid server. Open **Docker → Add Container**, select **Hermes-UI** under **User Templates**, and apply. Use the template's **Listen port** and **Browser origin** settings to change `PORT` and `PUBLIC_ORIGIN`.

For browser access from another device, set up an SSH tunnel, [Tailscale Serve, or an authenticated reverse proxy](#install-on-a-phone). For an SSH tunnel, run `ssh -N -L 127.0.0.1:8080:127.0.0.1:8080 user@nas` from your computer, substituting your NAS login and address. For an HTTPS proxy, set `PUBLIC_ORIGIN` to the exact HTTPS URL that you will open in the browser and apply the container settings. If you change the listen port, update the tunnel or proxy target to match.

Open the private setup link from the container logs and enter the gateway URL and its `API_SERVER_KEY`. Use the resulting browser URL to [verify the connection](#verify-and-use-the-ui). The `hermes-ui-config` Docker volume retains setup when the container is replaced.

## Node.js

Install Git and [Node.js 24](https://nodejs.org/en/download) with npm, then get the source:

```sh
git clone https://github.com/ragnarok22/hermes-ui.git
cd hermes-ui
```

Run the commands below from the source directory:

```sh
npm ci
npm run build
npm start
```

If no connection is configured, the UI server starts and prints a private setup link. Open it and enter the profile's `API_SERVER_KEY` if prompted. The setup screen uses `http://127.0.0.1:8642` unless you change the address or already configured it.

Hermes UI checks the gateway and key, then saves the missing settings to its gitignored `.env` with owner-only permissions. The browser does not persist the key. The setup link is valid until setup succeeds or the UI server restarts. Keep it private.

To skip browser setup, provide these variables in the service environment or create a private `.env` using [`.env.example`](.env.example). On Linux and macOS, use `chmod 600 .env` to limit file access to its owner.

```dotenv
HERMES_URL=http://127.0.0.1:8642
HERMES_API_KEY=<same-key-as-API_SERVER_KEY>
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080). The local server binds to `127.0.0.1` by default. Set `PORT` in the UI environment if `8080` is in use.

For development, run `npm run dev`. Use the private setup link if the server prints one. Otherwise open the URL Vite prints, normally `http://localhost:5173`.

## Use multiple profiles

With a [shared Hermes gateway](https://hermes-agent.nousresearch.com/docs/user-guide/multi-profile-gateways), use **Add another profile** during setup or **Connect another profile** in the sidebar profile menu. Enter the profile's name in Hermes and its own `API_SERVER_KEY`. If Hermes UI already has a Dashboard connection, it suggests profiles the Dashboard can see. All profiles use the same gateway address; Hermes UI adds `/p/<profile>/` itself. The UI remembers the last profile you opened, and a conversation link always opens the profile it belongs to.

For unattended setup, set `HERMES_PROFILE_KEYS` in the UI server's private `.env` (`.env.docker` for Compose) along with the shared `HERMES_URL`:

```dotenv
HERMES_URL=http://127.0.0.1:8642
HERMES_API_KEY=<default-profile-key>
HERMES_PROFILE_KEYS='{"work":"<work-key>","personal":"<personal-key>"}'
```

Omit `HERMES_API_KEY` if you only want to connect the named profiles in `HERMES_PROFILE_KEYS`. For an existing Dashboard connection, the optional Dashboard features are available on its original profile. To bind it to another profile, set `HERMES_DASHBOARD_PROFILE` to the profile served by that Dashboard.

Anyone with access to a Hermes UI instance can switch between its connected profiles. Use separate UI instances if different users should have access to different profiles.

## Verify and use the UI

Check the UI process and the gateway from the UI host.

```sh
curl -fsS http://127.0.0.1:8080/ui-api/health
curl -fsS http://127.0.0.1:8080/hermes/v1/capabilities
```

For a named profile, add `-H 'X-Hermes-Profile: work'` to the gateway check. Hermes UI supplies the API key.

The health endpoint returns `{"status":"ok"}` when the UI server can respond, even if Hermes is down. A JSON capabilities response confirms that the proxy reached the gateway with its server-side key. A `401` points to a mismatched API key, a `404` may indicate an unsupported endpoint or an incorrect base URL, a `502` indicates an upstream connection problem or redirect, and a `504` indicates a timeout. Adjust the URL or settings and restart the UI server after changing its environment.

- Open **New chat** and send a short message to verify that the reply streams. The sidebar lists previous sessions.
- If a send cannot be confirmed, retry from the same chat with the original message and files in the same order. After a reload, enter the message and select the files again. If the Hermes profile or API key changed, check the existing chat before retrying.
- **Search chats** matches the titles and previews already loaded. Select **Load older chats** to search another page of history.
- Open **Skills** to see the installed skills. The optional Dashboard connection enables changes and catalog search.
- Open **Scheduled tasks → New task** to set a schedule and choose skills. New tasks default to your browser's time zone. With the Dashboard connected, **Deliver to** lists configured channels and **Advanced** lets you run only a script or pin a model. Choose **Ask Hermes** to describe a task in chat instead; that path requires Hermes's cron tool. The task list shows run status, the last error, and consecutive execution failures when the gateway reports them.

## Optional Dashboard connection

The UI server can use an existing private Dashboard that supports deployment session-token authentication. Connect the Dashboard for the **same Hermes profile as the gateway**.

- Default profile: `hermes dashboard --no-open --host 127.0.0.1 --port 9119`
- Named profile on a dedicated gateway: `hermes --profile <name> dashboard --isolated --no-open --host 127.0.0.1 --port 9119`

Provision a Dashboard token separately from the gateway key using the [Hermes Dashboard session-token instructions](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#deployment-session-token-provider-token-only-deployments).

Once the Dashboard accepts that token, add both settings to the UI server's environment. For Docker, use the Dashboard URL as seen from the container, add the settings to `.env.docker`, and run `docker compose up -d` to apply them. For Node.js, restart the server.

```dotenv
HERMES_DASHBOARD_URL=http://127.0.0.1:9119
HERMES_DASHBOARD_TOKEN=<dashboard-deployment-session-token>
```

Hermes UI sends this secret from the server in `X-Hermes-Session-Token`. Verify the connection for Skills and scheduled tasks:

```sh
curl -fsS http://127.0.0.1:8080/hermes/dashboard/api/skills
curl -fsS http://127.0.0.1:8080/hermes/dashboard/api/cron/delivery-targets
```

The delivery check should return a JSON object with `targets`. With only the gateway connected, the editor offers **Local only** as a new destination. Editing another field keeps any previously saved destination. Script-only tasks reference an existing file in the selected profile's `scripts` directory.

## Optional read-only Memory

Run these commands from a [source checkout](#nodejs) on the Hermes host as the user who runs the Dashboard.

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

Set `HERMES_DASHBOARD_URL=http://127.0.0.1:9119` and `HERMES_DASHBOARD_TOKEN` as described above. Add the separate `HERMES_MEMORY_READ_TOKEN` to the UI environment and apply the settings the same way. The UI and Dashboard both require loopback when Memory is enabled. For Docker on the same Linux host, use the default Compose configuration. Open **Memory** to read both files. To change an entry, ask Hermes in chat.

## Install on a phone

For access from an authorized phone, keep the UI on loopback and run `tailscale serve --bg http://127.0.0.1:8080` on the UI host. Limit access in your tailnet policy, leave Funnel off for the UI, and set `PUBLIC_ORIGIN` to the HTTPS URL assigned by Serve.

An authenticated reverse proxy can also serve the UI at the root of a private HTTPS site. Forward the original Host header and disable response buffering so chat replies stream as they arrive. Set `PUBLIC_ORIGIN` to match the browser URL. Keep direct access to the UI port restricted to the proxy.

Hermes UI accepts loopback connections by default. If the proxy connects from another address, set `TRUSTED_PROXY_IPS` to its exact socket peer IP. Use comma-separated IPv4 or IPv6 literals for multiple proxies. This grants those peers access to the UI and its API. The proxy supplies user authentication. Hermes UI takes the peer address from the TCP socket and ignores forwarding headers for access decisions. `PUBLIC_ORIGIN` validates the browser origin separately.

- **Android** — Open the HTTPS URL in Chrome and choose **Install app**, or **Add to Home screen → Install**. [PWA installation guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)
- **iPhone** — Open the HTTPS URL in Safari and choose **Share → Add to Home Screen**. Enable **Open as Web App** if shown. [Apple's Safari guide](https://support.apple.com/guide/iphone/iphea86e5236/ios)

After the first online visit, the cached interface can reopen offline. Live chats and other live Hermes operations require a connection. When the app offers an update, activating it keeps open tabs running. From a tab with an unfinished chat or form, open the updated app in a new tab to keep your work. If you are upgrading from a version that does not show update notices, close all Hermes UI tabs and reopen the app.
