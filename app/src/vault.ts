import { invoke } from "@tauri-apps/api/core";
import YAML from "yaml";

export interface ProjectMeta {
  type: "project";
  name: string;
  status: "idea" | "active" | "paused" | "done" | "archived";
  created: string;
  updated: string;
  tags: string[];
  repo: string;
  local_path: string;
  people: string[];
}

export interface PersonMeta {
  type: "person";
  name: string;
  company: string;
  role: string;
  email: string;
  phone: string;
  linkedin: string;
  location: string;
  tags: string[];
  created: string;
  updated: string;
  source: "manual" | "agent";
  projects: string[];
  import_status?: "pending" | "done";
}

export interface Entry<M> {
  slug: string;
  meta: M;
  body: string;
}

export type Kind = "projects" | "people";

interface EntryFile {
  slug: string;
  content: string;
}

export function parseEntry(content: string): { meta: any; body: string } {
  const m = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: content };
  let meta: any = {};
  try {
    meta = YAML.parse(m[1]) ?? {};
  } catch {
    // keep raw body readable even if frontmatter is broken
  }
  return { meta, body: m[2].replace(/^\r?\n/, "") };
}

export function serializeEntry(meta: any, body: string): string {
  return `---\n${YAML.stringify(meta)}---\n\n${body.replace(/^\s+/, "")}`;
}

export async function loadEntries<M>(kind: Kind): Promise<Entry<M>[]> {
  const files = await invoke<EntryFile[]>("list_entries", { kind });
  return files.map((f) => {
    const { meta, body } = parseEntry(f.content);
    return { slug: f.slug, meta: meta as M, body };
  });
}

export async function saveEntry(kind: Kind, entry: Entry<any>): Promise<void> {
  await invoke("write_entry", {
    kind,
    slug: entry.slug,
    content: serializeEntry(entry.meta, entry.body),
  });
}

export async function deleteEntry(kind: Kind, slug: string): Promise<void> {
  await invoke("delete_entry", { kind, slug });
}

export async function getVaultPath(): Promise<string> {
  return invoke<string>("get_vault_path");
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const today = () => new Date().toISOString().slice(0, 10);

export function newProject(name: string): Entry<ProjectMeta> {
  return {
    slug: slugify(name),
    meta: {
      type: "project",
      name,
      status: "idea",
      created: today(),
      updated: today(),
      tags: [],
      repo: "",
      local_path: "",
      people: [],
    },
    body: `# ${name}\n`,
  };
}

export function newPerson(name: string): Entry<PersonMeta> {
  return {
    slug: slugify(name),
    meta: {
      type: "person",
      name,
      company: "",
      role: "",
      email: "",
      phone: "",
      linkedin: "",
      location: "",
      tags: [],
      created: today(),
      updated: today(),
      source: "manual",
      projects: [],
    },
    body: `# ${name}\n`,
  };
}
