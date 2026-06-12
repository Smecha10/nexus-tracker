import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Entry, PersonMeta, ProjectMeta, deleteEntry, getVaultPath, loadEntries,
  newPerson, newProject, saveEntry, slugify, today,
} from "./vault";
import ProjectDetail from "./components/ProjectDetail";
import PersonDetail from "./components/PersonDetail";
import WebGraph from "./components/WebGraph";
import TerminalPane from "./components/TerminalPane";
import "./App.css";

type Layer = "projects" | "network" | "web" | "agent";

export default function App() {
  const [layer, setLayer] = useState<Layer>("projects");
  const [projects, setProjects] = useState<Entry<ProjectMeta>[]>([]);
  const [people, setPeople] = useState<Entry<PersonMeta>[]>([]);
  const [selProject, setSelProject] = useState<string | null>(null);
  const [selPerson, setSelPerson] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [importing, setImporting] = useState(false);
  const [importUrl, setImportUrl] = useState("");
  const [vaultPath, setVaultPath] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookSaved, setWebhookSaved] = useState(false);

  const reload = async () => {
    const [p, n] = await Promise.all([
      loadEntries<ProjectMeta>("projects"),
      loadEntries<PersonMeta>("people"),
    ]);
    setProjects(p);
    setPeople(n);
  };

  useEffect(() => {
    reload();
    getVaultPath().then(setVaultPath).catch(() => {});
    invoke<{ agent_webhook_url?: string }>("get_settings")
      .then((s) => setWebhookUrl(s.agent_webhook_url ?? ""))
      .catch(() => {});
  }, []);

  const saveWebhook = async () => {
    await invoke("set_agent_webhook", { url: webhookUrl.trim() });
    setWebhookSaved(true);
    setTimeout(() => setWebhookSaved(false), 1500);
  };

  // workspace root = vault's parent folder (holds .mcp.json + AGENTS.md)
  const workspaceRoot = useMemo(
    () => vaultPath.replace(/[\\/]vault[\\/]?$/, ""),
    [vaultPath],
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    const match = (name: string, tags: string[]) =>
      !q || name.toLowerCase().includes(q) || (tags ?? []).some((t) => t.toLowerCase().includes(q));
    return layer === "network"
      ? people.filter((p) => match(p.meta.name, p.meta.tags))
      : projects.filter((p) => match(p.meta.name, p.meta.tags));
  }, [layer, search, projects, people]);

  const selected =
    layer === "projects"
      ? projects.find((p) => p.slug === selProject)
      : layer === "network"
        ? people.find((p) => p.slug === selPerson)
        : undefined;

  const saveProject = async (entry: Entry<ProjectMeta>) => {
    await saveEntry("projects", entry);
    reload();
  };
  const savePerson = async (entry: Entry<PersonMeta>) => {
    await saveEntry("people", entry);
    reload();
  };

  const removeProject = async (slug: string) => {
    // unlink from all people first so links stay consistent
    for (const per of people.filter((p) => (p.meta.projects ?? []).includes(slug))) {
      await saveEntry("people", {
        ...per,
        meta: { ...per.meta, projects: per.meta.projects.filter((s) => s !== slug), updated: today() },
      });
    }
    await deleteEntry("projects", slug);
    setSelProject(null);
    reload();
  };

  const removePerson = async (slug: string) => {
    for (const proj of projects.filter((p) => (p.meta.people ?? []).includes(slug))) {
      await saveEntry("projects", {
        ...proj,
        meta: { ...proj.meta, people: proj.meta.people.filter((s) => s !== slug), updated: today() },
      });
    }
    await deleteEntry("people", slug);
    setSelPerson(null);
    reload();
  };

  const link = async (projectSlug: string, personSlug: string, on: boolean) => {
    const proj = projects.find((p) => p.slug === projectSlug);
    const per = people.find((p) => p.slug === personSlug);
    if (!proj || !per) return;
    const pp = new Set(proj.meta.people ?? []);
    const pj = new Set(per.meta.projects ?? []);
    if (on) { pp.add(personSlug); pj.add(projectSlug); }
    else { pp.delete(personSlug); pj.delete(projectSlug); }
    await saveEntry("projects", { ...proj, meta: { ...proj.meta, people: [...pp], updated: today() } });
    await saveEntry("people", { ...per, meta: { ...per.meta, projects: [...pj], updated: today() } });
    reload();
  };

  const create = async () => {
    const name = newName.trim();
    if (!name) return;
    if (layer === "projects") {
      const entry = newProject(name);
      await saveEntry("projects", entry);
      setSelProject(entry.slug);
    } else {
      const entry = newPerson(name);
      await saveEntry("people", entry);
      setSelPerson(entry.slug);
    }
    setNewName("");
    setCreating(false);
    reload();
  };

  const importFromLinkedIn = async () => {
    const url = importUrl.trim();
    const m = url.match(/linkedin\.com\/in\/([^/?#]+)/i);
    if (!m) {
      alert("Paste a LinkedIn profile URL like https://www.linkedin.com/in/handle");
      return;
    }
    const handle = decodeURIComponent(m[1]);
    const name = handle
      .replace(/-\d+$/, "")
      .split("-")
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
      .join(" ");
    const entry = newPerson(name || handle);
    entry.slug = slugify(name || handle);
    entry.meta.linkedin = url;
    entry.meta.source = "agent";
    entry.meta.import_status = "pending";
    entry.body =
      `# ${entry.meta.name}\n\n> Import requested ${today()}. An agent should research this person ` +
      `(public sources only), fill in the frontmatter fields, cite sources below, and set ` +
      "`import_status: done`.\n";
    await saveEntry("people", entry);
    setImportUrl("");
    setImporting(false);
    setSelPerson(entry.slug);
    reload();
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">Nexus</div>
        <div className="layer-tabs">
          <button className={layer === "projects" ? "active" : ""} onClick={() => setLayer("projects")}>
            Projects
          </button>
          <button className={layer === "network" ? "active" : ""} onClick={() => setLayer("network")}>
            Network
          </button>
        </div>
        <div className="layer-tabs">
          <button className={layer === "web" ? "active" : ""} onClick={() => setLayer("web")}>
            ⛶ Web
          </button>
          <button className={layer === "agent" ? "active" : ""} onClick={() => setLayer("agent")}>
            ✦ Agent
          </button>
        </div>
        {layer === "agent" ? (
          <div className="agent-info">
            <p>Your agent runs <b>inside</b> the app, connected to this vault:</p>
            <ul>
              <li><b>MCP tools</b> via <code>.mcp.json</code> — add/update projects &amp; people, link them, append notes, process imports</li>
              <li><b>Schema rules</b> from <code>AGENTS.md</code></li>
            </ul>
            <p className="muted">Try: "add the person I just met at Acme — Jane Doe, CTO — and link her to Sample Project"</p>
            <div className="webhook-setting">
              <label>Agent webhook (POST events to your agent)</label>
              <input
                placeholder="http://localhost:8000/nexus-events"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && saveWebhook()}
              />
              <button onClick={saveWebhook}>{webhookSaved ? "Saved ✓" : "Save"}</button>
              <p className="muted">
                Every manual action you take here is appended to{" "}
                <code>vault/events.jsonl</code> and POSTed to this URL.
              </p>
            </div>
          </div>
        ) : (
        <>
        <input
          className="search"
          placeholder={`Search ${layer === "network" ? "people" : "projects"}…`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="list">
          {filtered.map((e) => (
            <div
              key={e.slug}
              className={
                "list-item" +
                ((layer === "projects" ? selProject : selPerson) === e.slug ? " selected" : "")
              }
              onClick={() => {
                if (layer === "network") setSelPerson(e.slug);
                else {
                  if (layer === "web") setLayer("projects");
                  setSelProject(e.slug);
                }
              }}
            >
              <div className="item-name">{e.meta.name}</div>
              <div className="item-sub">
                {layer === "network"
                  ? (e.meta as PersonMeta).import_status === "pending"
                    ? "⏳ importing"
                    : (e.meta as PersonMeta).company || (e.meta as PersonMeta).role || "—"
                  : (e.meta as ProjectMeta).status}
              </div>
            </div>
          ))}
          {filtered.length === 0 && <div className="empty">Nothing here yet.</div>}
        </div>
        {layer !== "web" && (creating ? (
          <div className="create-row">
            <input
              autoFocus
              placeholder={layer === "projects" ? "Project name" : "Person name"}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") create();
                if (e.key === "Escape") setCreating(false);
              }}
            />
            <button className="primary" onClick={create}>Add</button>
          </div>
        ) : (
          <button className="new-btn" onClick={() => setCreating(true)}>
            + New {layer === "projects" ? "project" : "person"}
          </button>
        ))}
        {layer === "network" &&
          (importing ? (
            <div className="create-row">
              <input
                autoFocus
                placeholder="https://www.linkedin.com/in/…"
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") importFromLinkedIn();
                  if (e.key === "Escape") setImporting(false);
                }}
              />
              <button className="primary" onClick={importFromLinkedIn}>Import</button>
            </div>
          ) : (
            <button className="new-btn ghost" onClick={() => setImporting(true)}>
              ⤓ Import from LinkedIn URL
            </button>
          ))}
        </>
        )}
        <div className="vault-path" title={vaultPath}>vault: {vaultPath}</div>
      </aside>

      <main className="main">
        {layer === "web" ? (
          <WebGraph
            projects={projects}
            people={people}
            onOpenProject={(slug) => { setLayer("projects"); setSelProject(slug); }}
            onOpenPerson={(slug) => { setLayer("network"); setSelPerson(slug); }}
          />
        ) : layer === "agent" ? (
          <div className="agent-view">
            {workspaceRoot ? (
              <TerminalPane cwd={workspaceRoot} run="claude" />
            ) : (
              <div className="placeholder"><p>Loading workspace…</p></div>
            )}
          </div>
        ) : selected ? (
          layer === "projects" ? (
            <ProjectDetail
              entry={selected as Entry<ProjectMeta>}
              people={people}
              onSave={saveProject}
              onDelete={removeProject}
              onLink={link}
              onOpenPerson={(slug) => { setLayer("network"); setSelPerson(slug); }}
            />
          ) : (
            <PersonDetail
              entry={selected as Entry<PersonMeta>}
              projects={projects}
              onSave={savePerson}
              onDelete={removePerson}
              onLink={link}
              onOpenProject={(slug) => { setLayer("projects"); setSelProject(slug); }}
            />
          )
        ) : (
          <div className="placeholder">
            <h2>{layer === "projects" ? "Projects" : "Network"}</h2>
            <p>
              {layer === "projects"
                ? "Select a project, or create one. Each project is a markdown file in your vault — notes, repo, people, and a terminal in one place."
                : "Select a person, add one manually, or paste a LinkedIn URL and let your agent fill in the details."}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
