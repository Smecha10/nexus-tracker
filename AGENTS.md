# Agent Guide — Project & Network Vault

This app stores everything in a **vault**: a folder of plain markdown files with YAML
frontmatter. There is no database. If you are an AI agent, you interact with this app
by reading and writing these files (directly, or through the MCP server in `mcp-server/`).

## Vault layout

```
vault/
  projects/        one .md file per project
    <slug>.md
  people/          one .md file per person
    <slug>.md
  attachments/     binary files, grouped by owner slug
    <slug>/...
```

- **Slug rules:** lowercase kebab-case of the name (`Jane Doe` → `jane-doe`). Slug = filename without `.md`. Slugs are unique per folder.
- Markdown bodies are free-form notes. `[[slug]]` wikilinks are allowed and resolve against both `projects/` and `people/`.

## Project file schema (`vault/projects/<slug>.md`)

```markdown
---
type: project
name: My Project
status: idea          # idea | active | paused | done | archived
created: 2026-06-12   # ISO date, set once
updated: 2026-06-12   # ISO date, bump on EVERY edit
tags: [saas, ai]
repo: https://github.com/user/repo   # optional GitHub URL
local_path: ""        # optional absolute path of local clone (set by the app)
people: [jane-doe]    # slugs of linked people
---

# My Project

Free-form notes, ideas, decisions, links.
```

## Person file schema (`vault/people/<slug>.md`)

```markdown
---
type: person
name: Jane Doe
company: Acme Corp
role: CTO
email: jane@acme.com      # optional
phone: ""                 # optional
linkedin: https://www.linkedin.com/in/janedoe   # optional
location: Austin, TX      # optional
tags: [investor, engineer]
created: 2026-06-12
updated: 2026-06-12
source: manual            # manual | agent
projects: [my-project]    # slugs of linked projects
---

# Jane Doe

How we met, conversation notes, follow-ups.
```

## Rules for agents

1. **Never invent data.** Unknown fields stay `""` or are omitted. When you import a
   person from research, set `source: agent` and cite where each fact came from in the
   notes body.
2. **Keep links bidirectional.** Adding `jane-doe` to a project's `people:` list means
   you must also add that project's slug to Jane's `projects:` list. Same on removal.
3. **Bump `updated`** to today's ISO date on every edit. Never change `created`.
4. **Don't rename slugs.** Renaming a person/project changes `name:` only; the slug and
   filename stay stable so links don't break.
5. **Append, don't clobber.** When adding notes, append a dated section
   (`## 2026-06-12 — <topic>`) to the body rather than rewriting existing notes.
6. **Valid YAML always.** Quote values containing `:` or special characters.

## LinkedIn / person import

LinkedIn blocks automated scraping. When given a LinkedIn URL, do **best-effort public
research** (company sites, news, GitHub, personal sites), fill in what you can verify,
store the URL in `linkedin:`, set `source: agent`, and list your sources in the notes.

**Import workflow:** when the user pastes a LinkedIn URL in the app, it creates a person
stub with `import_status: pending`. Agents should check `list_pending_imports` (MCP) or
scan for that frontmatter key, research the person, fill the fields, append a sourced
note, and set `import_status: done`.

## Activity journal — how agents stay informed

Every mutation is appended to **`vault/events.jsonl`** (one JSON object per line):

```json
{"ts":"2026-06-12T18:30:00Z","actor":"user","action":"update_entry","detail":{"kind":"projects","slug":"my-project"}}
{"ts":"2026-06-12T18:31:12Z","actor":"agent","action":"link","detail":{"project":"my-project","person":"jane-doe"}}
```

- `actor` is `user` (manual action in the app) or `agent`.
- Actions: `create_entry`, `update_entry`, `delete_entry`, `append_note`, `link`,
  `unlink`, `git_clone`, `attach_files`, `remove_attachment`.
- **If you are an agent integrating with this vault: tail or poll this file** to learn
  about the user's manual actions, and **append your own events** (actor `agent`) when
  you mutate the vault directly, so the journal stays complete.
- Optionally the app POSTs each user event as JSON to a configured webhook URL
  (set in the app's Agent tab) — point it at your agent's HTTP endpoint for push
  instead of polling.

## MCP server

`mcp-server/` exposes the vault as MCP tools (`list_projects`, `add_person`,
`link_person_to_project`, `append_note`, ...). Prefer the MCP tools when available;
they enforce the rules above. Direct file edits are fine too if you follow this doc.
