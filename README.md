# Hermes UI

[![Node.js 24](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/en/download)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev/)
[![Docker](https://img.shields.io/badge/Docker-supported-2496ed?logo=docker&logoColor=white)](INSTALLATION.md#docker)
[![PWA](https://img.shields.io/badge/PWA-installable-5a0fc8)](INSTALLATION.md#install-on-a-phone)

A self-hosted web interface for [Hermes Agent](https://hermes-agent.nousresearch.com/). Chat with your agent, revisit conversations, browse skills, and manage scheduled jobs from a browser.

## What works

- **Chat** streams replies and tool activity, shows model rates and conversation cost estimates from Hermes, and supports approvals, clarifications, and stopping a run.
- **Server diagnostics** shows live gateway readiness, database and disk checks, and active API runs. Open it from the server status in the sidebar.
- **Run recovery** lets you review an unknown run after a gateway restart and continue the chat. It remembers the run ID in the same browser.
- **Memory** shows the active profile's `USER.md` and `MEMORY.md` through an optional [read-only Dashboard plugin](INSTALLATION.md#optional-read-only-memory).
- **Skills** lists installed skills. The read-only Tools tab shows the Hermes API server's toolsets and their availability. Connecting a private Hermes Dashboard adds catalog search, installation, and enablement controls.
- **Scheduled tasks** can be listed, paused, resumed, and run on demand. New schedules are sent to Hermes as chat requests.
- **Demo mode** works with sample data and includes filename-only attachments. File uploads are pending.

## Quick start

[Enable the API on your Hermes gateway](INSTALLATION.md#enable-the-hermes-api), then run these commands with Node.js 24.

```sh
git clone https://github.com/ragnarok22/hermes-ui.git
cd hermes-ui
npm ci
npm run build
npm start
```

On the first run, open the private setup link printed by the server and enter the gateway URL and API key. Once configured, open [http://127.0.0.1:8080](http://127.0.0.1:8080) and start a chat.

[Installation guide](INSTALLATION.md) covers Docker, unattended setup, demo mode, and phone installation.

## Ask Hermes to set it up

Copy this prompt into your Hermes Agent.

```text
Install and configure Hermes UI for my active Hermes profile. Follow https://github.com/ragnarok22/hermes-ui/blob/main/INSTALLATION.md and use the local Node.js setup unless I ask for Docker. Reuse my gateway and API key when available, preserve my existing configuration, keep the services on loopback, and keep credentials out of chat and logs. If restarting the gateway would interrupt this conversation, tell me how to resume first. Verify the UI can reach the gateway, then give me the local URL and show me how to start a chat, browse skills, and manage scheduled tasks.
```
