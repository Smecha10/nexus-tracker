# Nexus — Projects & Network

A local-first desktop app for keeping everything about your projects and your network in
one place — built to be equally readable by you and by AI agents.

## The two layers

- **Projects** — one page per project/venture: status, tags, markdown notes, the GitHub
  repo, a one-click local clone, and an embedded terminal opened at that clone. Your go-to
  space per project.
- **Network** — one page per person: contact info, notes, tags, and links to the projects
  they're involved in. Add people manually, or paste a LinkedIn URL and let your agent
  research and fill the record.

## How data is stored

Everything lives in a **vault**: plain markdown files with YAML frontmatter
(`vault/projects/*.md`, `vault/people/*.md`). No database. Open it in Obsidian, grep it,
version it with git, or point any AI agent at it. The full schema is in [AGENTS.md](AGENTS.md).

## Parts

| Path | What |
|---|---|
| `app/` | Tauri 2 + React desktop app (Rust backend: vault IO, PTY terminal, git clone) |
| `mcp-server/` | MCP server exposing the vault as agent tools (`add_person`, `link_person_to_project`, …) |
| `vault/` | The data — markdown files |
| `AGENTS.md` | Vault schema + rules for AI agents |
| `.mcp.json` | Registers the MCP server for Claude Code in this folder |

## Run it

```sh
# Desktop app (dev)
cd app
npm run tauri dev

# MCP server (built automatically by Claude Code via .mcp.json)
cd mcp-server
npm run build
```

Requires Node 18+, Rust (MSVC toolchain on Windows), and git on PATH.

## Agent integration

Three ways in — use whichever fits your agent:

1. **MCP** — Claude Code auto-detects `.mcp.json` here and gets tools to list/create/
   update projects and people, link them, append dated notes, and process pending
   LinkedIn imports.
2. **Plain files** — any agent (e.g. a FastAPI/Hermes service) reads and writes the
   vault markdown directly, following the schema in [AGENTS.md](AGENTS.md).
3. **Events** — every action is appended to `vault/events.jsonl` (`actor: user|agent`).
   Your agent tails that file — or set a **webhook URL** in the app's Agent tab and
   every manual user action is POSTed to your agent as JSON immediately:

```python
# FastAPI example — receive Nexus events
from fastapi import FastAPI, Request

app = FastAPI()

@app.post("/nexus-events")
async def nexus_event(req: Request):
    event = await req.json()
    # {"ts": "...", "actor": "user", "action": "update_entry",
    #  "detail": {"kind": "projects", "slug": "my-project"}}
    ...  # update your agent's context / memory
    return {"ok": True}
```

## Raspberry Pi 5 (ARM64 Linux) install

Tauri builds natively on the Pi 5. On Raspberry Pi OS (64-bit):

```sh
# 1. System dependencies
sudo apt update && sudo apt install -y \
  libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev git

# 2. Rust + Node (if not installed)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs

# 3. Clone and build
git clone <this-repo-url>
cd <repo>/app
npm install
npm run tauri build     # produces .deb / binary under src-tauri/target/release
# or run directly:
npm run tauri dev
```

Notes for the Pi:
- The embedded terminal spawns your default shell via a real PTY (`bash` on Linux,
  PowerShell on Windows).
- In release builds the vault defaults to `~/Documents/ProjectVault`; change it in the
  app config (`vault.json` in the app config dir) or keep a vault anywhere and point
  `vault_path` at it.
- First build on the Pi takes a while (Rust compiles everything once); subsequent
  builds are fast.
