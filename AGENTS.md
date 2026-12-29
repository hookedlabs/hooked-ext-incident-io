# AGENTS.md for incident.io

This repository is the `incident-io` extension of [hooked](https://github.com/hookedlabs/hooked). hooked installs it from git and loads it at runtime, with no rebuild and no restart. What it does for a user is in [README.md](README.md); this file is for whoever changes it.

<!-- common:start — the same block in every hookedlabs extension; change it everywhere at once -->
## Contributing

- **Never push to `main`.** Everything lands through a pull request.
- Write all code in English: identifiers, comments, commit messages.
- A PR body is a plain list of the user-visible changes, one line each. Leave out implementation
  details: the diff already shows them.

## Rules every extension follows

The contract (`extension.json`, `ctx`, `tools.cjs`, `settings.json`, `contributes`, declarative
views) is hooked's [docs/extensions.md](https://github.com/hookedlabs/hooked/blob/main/docs/extensions.md).
Read the part you touch before changing it.

- **Import only `node:` modules and the extension's own files.** hooked refuses any other import
  and installs no dependencies: a library is copied into the extension. `devDependencies` are for
  the tests only.
- **Server code reaches hooked through `ctx` only**, never by importing one of hooked's files.
- **The extension runs inside the hooked service**, with access to every session and to the disk.
  Keep background work cheap, and make `stop()` undo what `start()` did.
- **Loops that launch sessions or processes run only in the service** (`ctx.service`), never in a
  dev server next to it.
- **Never mutate `process.env`**: the sessions the service resumes would inherit it.
- Keep the extension's data in its own folder under `ctx.hookedDir`.
- A page is a declarative view (`desktop.view`). Native UI needs code in hooked's apps, which an
  extension cannot bring (see "Code that lives in hooked" below).
- **Settings keys never move** once released. `settings.json` declares them; hooked keeps their
  values on disk while the extension is off or uninstalled.
- **Tools are part of every session's prompt prefix.** A tool's name, description, schema and place
  (`after`), and the text of `instructions(settings)`, stay byte for byte the same: any change costs
  every session launched or resumed afterwards one re-cache. Change them only on purpose, and say so
  in the PR.

## Check and release

```bash
npm test                                  # the tests
HOOKED_CHECKOUT=../hooked npm run check   # loads the extension into a real hooked
```

`HOOKED_CHECKOUT` is a clone of hookedlabs/hooked with `npm ci` done; the check only uses temporary
folders. Where the tests drive hooked's own modules, `npm test` needs it too: the README's Develop
section gives the exact commands. CI runs both on every pull request, and every Monday against hooked's `main`: a red Monday
run means hooked changed under the extension.

A release is a tag `vX.Y.Z` on `main`, with the same `version` in `extension.json`. hooked installs
the newest tag that is not a pre-release (`v2.0.0-rc.1` is one).
<!-- common:end -->

## Code that lives in hooked

None: the page is a declarative view. It needs a hooked whose views have selectable lists, badges
and notifications (hookedlabs/hooked from December 2026).

## Files

| File | What it is |
|---|---|
| `lib/client.js` | The MCP client of the incident.io binary: one process, one call at a time |
| `lib/model.js` | Scopes, tool arguments, the organisation document, merge plans |
| `server/incidents.js` | The reads and writes through the client |
| `server/view.js` | The page: lists, detail, merge form, and its actions |
| `server/index.js` | The background poll: badge and notifications |
| `server/store.js` | The sessions started on each incident |

## Rules and traps

- **The extension talks to the incident.io desktop app's binary** (`incident mcp`, MCP over stdio),
  at `~/.incidentio/incident` or inside `/Applications/incident.io.app`. Without it, `available`
  says no and there is no page.
- **`test/fake-incident` stands in for `incident mcp`**: the same tools, on made-up incidents kept
  in memory. `FAKE_INCIDENT_READONLY=1` answers as a read-only connection, `FAKE_INCIDENT_LOG=<file>`
  writes every tool call to a file. `npm run check` points hooked at it through `HOOKED_INCIDENT_BIN`.
- A release also gets a signed tag and a GitHub release with its notes:

  ```bash
  # after bumping "version" in extension.json on main
  git tag -s vX.Y.Z -m "incident.io for hooked X.Y.Z" && git push origin vX.Y.Z
  gh release create vX.Y.Z --title "X.Y.Z" --notes "What changed"
  ```
