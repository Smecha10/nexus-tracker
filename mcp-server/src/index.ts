#!/usr/bin/env node
// Nexus vault MCP server (stdio). Exposes the project/network vault as tools
// so Claude Code and other MCP agents can act as the data-filler "brain".

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  VAULT_PATH, appendNote, entryExists, listEntries, logEvent, readEntry,
  setLink, slugify, today, writeEntry,
} from "./vault.js";

const server = new McpServer({ name: "nexus-vault", version: "0.1.0" });

const ok = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
});
const fail = (message: string) => ({
  content: [{ type: "text" as const, text: message }],
  isError: true,
});

// ---------- read tools ----------

server.registerTool(
  "list_projects",
  {
    description:
      "List all projects in the vault with their metadata (name, status, tags, repo, linked people). Body text is omitted — use get_project for full notes.",
    inputSchema: {},
  },
  async () => ok(listEntries("projects").map(({ slug, meta }) => ({ slug, ...meta }))),
);

server.registerTool(
  "list_people",
  {
    description:
      "List all people in the network vault with their metadata (name, company, role, tags, linked projects). Body text is omitted — use get_person for full notes.",
    inputSchema: {},
  },
  async () => ok(listEntries("people").map(({ slug, meta }) => ({ slug, ...meta }))),
);

server.registerTool(
  "get_project",
  {
    description: "Get a project's full record: frontmatter metadata plus markdown notes body.",
    inputSchema: { slug: z.string().describe("Project slug, e.g. 'my-project'") },
  },
  async ({ slug }) => {
    try {
      return ok(readEntry("projects", slug));
    } catch (e) {
      return fail(String(e));
    }
  },
);

server.registerTool(
  "get_person",
  {
    description: "Get a person's full record: frontmatter metadata plus markdown notes body.",
    inputSchema: { slug: z.string().describe("Person slug, e.g. 'jane-doe'") },
  },
  async ({ slug }) => {
    try {
      return ok(readEntry("people", slug));
    } catch (e) {
      return fail(String(e));
    }
  },
);

// ---------- create tools ----------

server.registerTool(
  "add_project",
  {
    description:
      "Create a new project in the vault. Call this when the user mentions a new project or venture. Fails if the slug already exists.",
    inputSchema: {
      name: z.string().describe("Project display name"),
      status: z.enum(["idea", "active", "paused", "done", "archived"]).default("idea"),
      tags: z.array(z.string()).default([]),
      repo: z.string().default("").describe("GitHub repo URL if known"),
      notes: z.string().default("").describe("Initial markdown notes"),
    },
  },
  async ({ name, status, tags, repo, notes }) => {
    const slug = slugify(name);
    if (!slug) return fail("name produces an empty slug");
    if (entryExists("projects", slug)) return fail(`projects/${slug} already exists`);
    writeEntry("projects", {
      slug,
      meta: {
        type: "project", name, status, created: today(), updated: today(),
        tags, repo, local_path: "", people: [],
      },
      body: `# ${name}\n\n${notes}`.trimEnd() + "\n",
    });
    logEvent("create_entry", { kind: "projects", slug });
    return ok({ created: `projects/${slug}` });
  },
);

server.registerTool(
  "add_person",
  {
    description:
      "Add a person to the network vault. Call this when the user mentions a new contact, or when importing a person from research. Never invent data — leave unknown fields empty and cite sources in notes when source is 'agent'. Fails if the slug already exists.",
    inputSchema: {
      name: z.string().describe("Person's full name"),
      company: z.string().default(""),
      role: z.string().default(""),
      email: z.string().default(""),
      phone: z.string().default(""),
      linkedin: z.string().default(""),
      location: z.string().default(""),
      tags: z.array(z.string()).default([]),
      source: z.enum(["manual", "agent"]).default("agent")
        .describe("'agent' if you (an AI) are filling this in, 'manual' if relaying user-typed data"),
      notes: z.string().default("").describe("How they're known, context, and source citations if researched"),
    },
  },
  async ({ name, notes, source, tags, ...fields }) => {
    const slug = slugify(name);
    if (!slug) return fail("name produces an empty slug");
    if (entryExists("people", slug)) return fail(`people/${slug} already exists — use update_person`);
    writeEntry("people", {
      slug,
      meta: {
        type: "person", name, ...fields, tags,
        created: today(), updated: today(), source, projects: [],
      },
      body: `# ${name}\n\n${notes}`.trimEnd() + "\n",
    });
    logEvent("create_entry", { kind: "people", slug });
    return ok({ created: `people/${slug}` });
  },
);

// ---------- update tools ----------

const projectFields = {
  name: z.string().optional(),
  status: z.enum(["idea", "active", "paused", "done", "archived"]).optional(),
  tags: z.array(z.string()).optional(),
  repo: z.string().optional(),
  local_path: z.string().optional(),
};

const personFields = {
  name: z.string().optional(),
  company: z.string().optional(),
  role: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().optional(),
  linkedin: z.string().optional(),
  location: z.string().optional(),
  tags: z.array(z.string()).optional(),
  import_status: z.enum(["pending", "done"]).optional(),
};

server.registerTool(
  "update_project",
  {
    description:
      "Update a project's metadata fields. Only provided fields change; the slug and created date never change.",
    inputSchema: { slug: z.string(), ...projectFields },
  },
  async ({ slug, ...patch }) => {
    try {
      const entry = readEntry("projects", slug);
      for (const [k, v] of Object.entries(patch)) if (v !== undefined) entry.meta[k] = v;
      entry.meta.updated = today();
      writeEntry("projects", entry);
      logEvent("update_entry", { kind: "projects", slug });
      return ok({ updated: `projects/${slug}`, meta: entry.meta });
    } catch (e) {
      return fail(String(e));
    }
  },
);

server.registerTool(
  "update_person",
  {
    description:
      "Update a person's metadata fields. Only provided fields change; the slug and created date never change. When completing a research import, set import_status to 'done' and cite sources via append_note.",
    inputSchema: { slug: z.string(), ...personFields },
  },
  async ({ slug, ...patch }) => {
    try {
      const entry = readEntry("people", slug);
      for (const [k, v] of Object.entries(patch)) if (v !== undefined) entry.meta[k] = v;
      entry.meta.updated = today();
      writeEntry("people", entry);
      logEvent("update_entry", { kind: "people", slug });
      return ok({ updated: `people/${slug}`, meta: entry.meta });
    } catch (e) {
      return fail(String(e));
    }
  },
);

server.registerTool(
  "append_note",
  {
    description:
      "Append a dated note section to a project or person. Use this instead of rewriting notes — existing body text is preserved. The note lands as '## <date> — <heading>'.",
    inputSchema: {
      kind: z.enum(["projects", "people"]),
      slug: z.string(),
      heading: z.string().describe("Short topic, e.g. 'Call follow-up'"),
      text: z.string().describe("Markdown note content"),
    },
  },
  async ({ kind, slug, heading, text }) => {
    try {
      appendNote(kind, slug, heading, text);
      logEvent("append_note", { kind, slug, heading });
      return ok({ appended: `${kind}/${slug}` });
    } catch (e) {
      return fail(String(e));
    }
  },
);

// ---------- linking ----------

server.registerTool(
  "link_person_to_project",
  {
    description:
      "Link a person to a project (bidirectional — updates both files). Call when the user says someone is involved in / working on / connected to a project.",
    inputSchema: { project_slug: z.string(), person_slug: z.string() },
  },
  async ({ project_slug, person_slug }) => {
    try {
      setLink(project_slug, person_slug, true);
      logEvent("link", { project: project_slug, person: person_slug });
      return ok({ linked: [project_slug, person_slug] });
    } catch (e) {
      return fail(String(e));
    }
  },
);

server.registerTool(
  "unlink_person_from_project",
  {
    description: "Remove the link between a person and a project (bidirectional).",
    inputSchema: { project_slug: z.string(), person_slug: z.string() },
  },
  async ({ project_slug, person_slug }) => {
    try {
      setLink(project_slug, person_slug, false);
      logEvent("unlink", { project: project_slug, person: person_slug });
      return ok({ unlinked: [project_slug, person_slug] });
    } catch (e) {
      return fail(String(e));
    }
  },
);

// ---------- import workflow ----------

server.registerTool(
  "list_pending_imports",
  {
    description:
      "List people awaiting agent import (import_status: pending). The app creates these stubs when the user pastes a LinkedIn URL. For each: research the person from PUBLIC sources (LinkedIn blocks scraping — use company sites, news, GitHub, personal sites), fill fields via update_person, cite sources via append_note, then set import_status to 'done'.",
    inputSchema: {},
  },
  async () =>
    ok(
      listEntries("people")
        .filter((e) => e.meta.import_status === "pending")
        .map(({ slug, meta }) => ({ slug, name: meta.name, linkedin: meta.linkedin })),
    ),
);

// ---------- start ----------

const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`nexus-vault MCP server running (vault: ${VAULT_PATH})`);
