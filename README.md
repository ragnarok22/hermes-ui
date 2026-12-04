# Hermes UI

<img src="public/icons/hermes-192.png" alt="Hermes mascot" width="96" height="96" />

[![Node.js 24](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/en/download)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev/)
[![Docker](https://img.shields.io/badge/Docker-supported-2496ed?logo=docker&logoColor=white)](INSTALLATION.md#docker)
[![PWA](https://img.shields.io/badge/PWA-installable-5a0fc8)](INSTALLATION.md#install-on-a-phone)
[![License: MIT](https://img.shields.io/badge/License-MIT-green)](LICENSE)

A self-hosted web interface for [Hermes Agent](https://hermes-agent.nousresearch.com/). Chat with your agent, revisit conversations, browse skills, and manage scheduled jobs from a browser.

## What works

- **Chat** streams replies and tool activity, shows model rates and conversation cost estimates from Hermes, and supports approvals, clarifications, and stopping a run. Attach PNG or JPEG images with a vision-capable model, or UTF-8 text files such as Markdown, CSV, JSON, and source code.
- **Server diagnostics** shows live gateway readiness, database and disk checks, and active API runs. Open it from the server status in the sidebar.
- **Run recovery** lets you review an unknown run after a gateway restart and continue the chat. It remembers the run ID in the same browser.
- **Memory** shows the active profile's `USER.md` and `MEMORY.md` through an optional [read-only Dashboard plugin](INSTALLATION.md#optional-read-only-memory).
- **Skills** lists installed skills. The read-only Tools tab shows the Hermes API server's toolsets and their availability. Connecting a private Hermes Dashboard adds catalog search, installation, and enablement controls.
- **Scheduled tasks** can be listed, paused, resumed, and run on demand. New schedules are sent to Hermes as chat requests.

## Installation

Install the published image with Docker Compose. See the [installation guide](INSTALLATION.md), or copy this prompt into Hermes Agent:

```text
Install Hermes UI for my active profile using https://github.com/ragnarok22/hermes-ui/blob/main/INSTALLATION.md.
```

Installing on a NAS? See the [CasaOS and Unraid templates](INSTALLATION.md#casaos-and-unraid).

On **UmbrelOS**, add the Community App Store packaged by Carlos Lugones and install Hermes UI alongside your existing Hermes Agent. [UmbrelOS setup guide](https://github.com/CarlosLugones/hermes-ui-umbrel-app#setup)
