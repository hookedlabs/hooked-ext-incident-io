# incident.io for hooked

A [hooked](https://github.com/hookedlabs/hooked) extension that shows your incident.io incidents in
hooked, through the incident.io desktop app.

- **Lists** by scope: Open, Mine, Post-incident, Closed, Merged.
- **Detail** of an incident: summary, AI investigation, roles, alerts, updates, custom fields, and
  links to incident.io, its Slack channel and its call.
- **Actions**: merge several incidents into one (and undo it), take a role, pin an incident,
  and start a session that investigates it, read only.
- **In the background**: the count of your open incidents next to the page, and a system
  notification for each new open incident.

## Requirements

- hooked with declarative views that have selectable lists, badges and notifications
  (hookedlabs/hooked from December 2026).
- The incident.io desktop app, signed in. The extension talks to its binary (`incident mcp`), at
  `~/.incidentio/incident` or inside `/Applications/incident.io.app`. Without it, the extension
  is not available and shows no page.

## Install

In hooked, open the Extensions page, then Install from git, and type:

```text
https://github.com/hookedlabs/hooked-ext-incident-io
```

hooked lists the versions of the repository and installs the latest release. The detail view of
the extension then offers "Update to vX.Y.Z" when a newer release is out.

## Versions

A release is a tag `vX.Y.Z` on `main`, with the same version in `extension.json`, and a GitHub
release with its notes. hooked picks the newest tag that is not a pre-release (`v2.0.0-rc.1` is
one), so a release candidate is only installed when someone picks it.

## Settings

| Setting | What it does |
|---|---|
| Notify new incidents | A system notification for each new open incident, checked every 2 minutes. On by default. |
| Folder of new sessions | Where "Investigate in a session" starts its session. Your home folder when empty. |

## Develop

```bash
npm test                                  # model and page, against a fake incident.io server
HOOKED_CHECKOUT=../hooked npm run check   # loads the extension into a real hooked
```

Contributing: see [AGENTS.md](AGENTS.md).
