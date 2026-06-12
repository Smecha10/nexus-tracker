import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { homeDir, join } from "@tauri-apps/api/path";
import { Entry, PersonMeta, ProjectMeta, today } from "../vault";
import TerminalPane from "./TerminalPane";
import FilesSection from "./FilesSection";
import NotesBoard from "./NotesBoard";

const STATUSES: ProjectMeta["status"][] = ["idea", "active", "paused", "done", "archived"];

interface Props {
  entry: Entry<ProjectMeta>;
  people: Entry<PersonMeta>[];
  onSave: (entry: Entry<ProjectMeta>) => void;
  onDelete: (slug: string) => void;
  onLink: (projectSlug: string, personSlug: string, link: boolean) => void;
  onOpenPerson: (slug: string) => void;
}

export default function ProjectDetail({ entry, people, onSave, onDelete, onLink, onOpenPerson }: Props) {
  const [meta, setMeta] = useState(entry.meta);
  const [body, setBody] = useState(entry.body);
  const [tagsText, setTagsText] = useState((entry.meta.tags ?? []).join(", "));
  const [dirty, setDirty] = useState(false);
  const [rawMode, setRawMode] = useState(false);
  const [showTerminal, setShowTerminal] = useState(false);
  const [cloneDest, setCloneDest] = useState("");
  const [cloning, setCloning] = useState(false);
  const [cloneMsg, setCloneMsg] = useState("");

  useEffect(() => {
    setMeta(entry.meta);
    setBody(entry.body);
    setTagsText((entry.meta.tags ?? []).join(", "));
    setDirty(false);
    setShowTerminal(false);
    setCloneMsg("");
    (async () => {
      if (!entry.meta.local_path) {
        const home = await homeDir();
        setCloneDest(await join(home, "Projects", entry.slug));
      }
    })();
  }, [entry.slug]);

  const set = (patch: Partial<ProjectMeta>) => {
    setMeta((m) => ({ ...m, ...patch }));
    setDirty(true);
  };

  const save = () => {
    const tags = tagsText.split(",").map((t) => t.trim()).filter(Boolean);
    const updated = { ...meta, tags, updated: today() };
    setMeta(updated);
    onSave({ slug: entry.slug, meta: updated, body });
    setDirty(false);
  };

  const clone = async () => {
    setCloning(true);
    setCloneMsg("Cloning…");
    try {
      await invoke<string>("git_clone", { repo: meta.repo, dest: cloneDest });
      const updated = { ...meta, local_path: cloneDest, updated: today() };
      setMeta(updated);
      onSave({ slug: entry.slug, meta: updated, body });
      setCloneMsg("Cloned ✓");
    } catch (err) {
      setCloneMsg(String(err));
    } finally {
      setCloning(false);
    }
  };

  const linkedPeople = (meta.people ?? [])
    .map((slug) => people.find((p) => p.slug === slug))
    .filter(Boolean) as Entry<PersonMeta>[];
  const linkable = people.filter((p) => !(meta.people ?? []).includes(p.slug));

  return (
    <div className="detail">
      <div className="detail-header">
        <input
          className="title-input"
          value={meta.name}
          onChange={(e) => set({ name: e.target.value })}
        />
        <div className="header-actions">
          {dirty && <button className="primary" onClick={save}>Save</button>}
          <button
            className="danger"
            onClick={() => {
              if (confirm(`Delete project "${meta.name}"? The markdown file will be removed.`))
                onDelete(entry.slug);
            }}
          >
            Delete
          </button>
        </div>
      </div>

      <div className="field-grid">
        <label>Status</label>
        <select value={meta.status} onChange={(e) => set({ status: e.target.value as ProjectMeta["status"] })}>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        <label>Tags</label>
        <input
          value={tagsText}
          placeholder="comma, separated"
          onChange={(e) => { setTagsText(e.target.value); setDirty(true); }}
        />

        <label>GitHub repo</label>
        <input
          value={meta.repo}
          placeholder="https://github.com/user/repo"
          onChange={(e) => set({ repo: e.target.value })}
        />

        <label>Local clone</label>
        {meta.local_path ? (
          <input value={meta.local_path} onChange={(e) => set({ local_path: e.target.value })} />
        ) : (
          <div className="clone-row">
            <input value={cloneDest} onChange={(e) => setCloneDest(e.target.value)} />
            <button disabled={!meta.repo || cloning} onClick={clone}>
              {cloning ? "Cloning…" : "Clone"}
            </button>
          </div>
        )}
      </div>
      {cloneMsg && <div className="clone-msg">{cloneMsg}</div>}

      <section>
        <h3>People</h3>
        <div className="chips">
          {linkedPeople.map((p) => (
            <span key={p.slug} className="chip" onClick={() => onOpenPerson(p.slug)}>
              {p.meta.name}
              <button onClick={(e) => { e.stopPropagation(); onLink(entry.slug, p.slug, false); }}>×</button>
            </span>
          ))}
          {linkable.length > 0 && (
            <select
              value=""
              onChange={(e) => e.target.value && onLink(entry.slug, e.target.value, true)}
            >
              <option value="">+ link person…</option>
              {linkable.map((p) => (
                <option key={p.slug} value={p.slug}>{p.meta.name}</option>
              ))}
            </select>
          )}
        </div>
      </section>

      <section className="notes-section">
        <div className="notes-header">
          <h3>Notes</h3>
          <button className="ghost" onClick={() => setRawMode(!rawMode)}>
            {rawMode ? "Corkboard" : "Raw markdown"}
          </button>
        </div>
        {rawMode ? (
          <textarea
            value={body}
            onChange={(e) => { setBody(e.target.value); setDirty(true); }}
            spellCheck={false}
          />
        ) : (
          <NotesBoard
            body={body}
            onChange={(b) => {
              setBody(b);
              const tags = tagsText.split(",").map((t) => t.trim()).filter(Boolean);
              onSave({ slug: entry.slug, meta: { ...meta, tags, updated: today() }, body: b });
            }}
          />
        )}
      </section>

      <FilesSection slug={entry.slug} localPath={meta.local_path} />

      {meta.local_path && (
        <section className="terminal-section">
          <div className="notes-header">
            <h3>Terminal</h3>
            <button className="ghost" onClick={() => setShowTerminal(!showTerminal)}>
              {showTerminal ? "Close terminal" : `Open terminal at ${meta.local_path}`}
            </button>
          </div>
          {showTerminal && <TerminalPane cwd={meta.local_path} />}
        </section>
      )}

      <div className="meta-footer">
        created {meta.created} · updated {meta.updated} · vault file: projects/{entry.slug}.md
      </div>
    </div>
  );
}
