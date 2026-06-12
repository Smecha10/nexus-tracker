// Vault access shared by all MCP tools. The vault is plain markdown files
// with YAML frontmatter — same schema as documented in AGENTS.md.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const VAULT_PATH =
  process.env.VAULT_PATH ?? path.resolve(__dirname, "..", "..", "vault");

export type Kind = "projects" | "people";

export interface Entry {
  slug: string;
  meta: Record<string, any>;
  body: string;
}

export const today = () => new Date().toISOString().slice(0, 10);

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function validSlug(slug: string): boolean {
  return /^[a-z0-9-]+$/.test(slug);
}

function entryPath(kind: Kind, slug: string): string {
  if (!validSlug(slug)) throw new Error(`invalid slug: ${slug}`);
  return path.join(VAULT_PATH, kind, `${slug}.md`);
}

export function parseEntry(content: string): { meta: Record<string, any>; body: string } {
  const m = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: content };
  return { meta: YAML.parse(m[1]) ?? {}, body: m[2].replace(/^\r?\n/, "") };
}

export function serializeEntry(meta: Record<string, any>, body: string): string {
  return `---\n${YAML.stringify(meta)}---\n\n${body.replace(/^\s+/, "")}`;
}

export function listEntries(kind: Kind): Entry[] {
  const dir = path.join(VAULT_PATH, kind);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => {
      const slug = f.slice(0, -3);
      const { meta, body } = parseEntry(fs.readFileSync(path.join(dir, f), "utf8"));
      return { slug, meta, body };
    })
    .filter((e) => validSlug(e.slug))
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

export function readEntry(kind: Kind, slug: string): Entry {
  const p = entryPath(kind, slug);
  if (!fs.existsSync(p)) throw new Error(`${kind}/${slug} not found`);
  const { meta, body } = parseEntry(fs.readFileSync(p, "utf8"));
  return { slug, meta, body };
}

export function writeEntry(kind: Kind, entry: Entry): void {
  const p = entryPath(kind, entry.slug);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, serializeEntry(entry.meta, entry.body), "utf8");
}

export function entryExists(kind: Kind, slug: string): boolean {
  return validSlug(slug) && fs.existsSync(entryPath(kind, slug));
}

export function appendNote(kind: Kind, slug: string, heading: string, text: string): Entry {
  const entry = readEntry(kind, slug);
  entry.body = `${entry.body.trimEnd()}\n\n## ${today()} — ${heading}\n\n${text.trim()}\n`;
  entry.meta.updated = today();
  writeEntry(kind, entry);
  return entry;
}

/** Append an agent-actor event to the shared activity journal. */
export function logEvent(action: string, detail: Record<string, unknown>): void {
  const event = {
    ts: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    actor: "agent",
    action,
    detail,
  };
  fs.appendFileSync(path.join(VAULT_PATH, "events.jsonl"), JSON.stringify(event) + "\n");
}

/** Maintain bidirectional person↔project links. */
export function setLink(projectSlug: string, personSlug: string, on: boolean): void {
  const project = readEntry("projects", projectSlug);
  const person = readEntry("people", personSlug);
  const people = new Set<string>(project.meta.people ?? []);
  const projects = new Set<string>(person.meta.projects ?? []);
  if (on) {
    people.add(personSlug);
    projects.add(projectSlug);
  } else {
    people.delete(personSlug);
    projects.delete(projectSlug);
  }
  project.meta.people = [...people];
  project.meta.updated = today();
  person.meta.projects = [...projects];
  person.meta.updated = today();
  writeEntry("projects", project);
  writeEntry("people", person);
}
