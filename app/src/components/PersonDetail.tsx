import { useEffect, useState } from "react";
import { Entry, PersonMeta, ProjectMeta, today } from "../vault";
import NotesBoard from "./NotesBoard";

interface Props {
  entry: Entry<PersonMeta>;
  projects: Entry<ProjectMeta>[];
  onSave: (entry: Entry<PersonMeta>) => void;
  onDelete: (slug: string) => void;
  onLink: (projectSlug: string, personSlug: string, link: boolean) => void;
  onOpenProject: (slug: string) => void;
}

const FIELDS: [keyof PersonMeta, string][] = [
  ["company", "Company"],
  ["role", "Role"],
  ["email", "Email"],
  ["phone", "Phone"],
  ["linkedin", "LinkedIn"],
  ["location", "Location"],
];

export default function PersonDetail({ entry, projects, onSave, onDelete, onLink, onOpenProject }: Props) {
  const [meta, setMeta] = useState(entry.meta);
  const [body, setBody] = useState(entry.body);
  const [tagsText, setTagsText] = useState((entry.meta.tags ?? []).join(", "));
  const [dirty, setDirty] = useState(false);
  const [rawMode, setRawMode] = useState(false);

  useEffect(() => {
    setMeta(entry.meta);
    setBody(entry.body);
    setTagsText((entry.meta.tags ?? []).join(", "));
    setDirty(false);
  }, [entry.slug]);

  const set = (patch: Partial<PersonMeta>) => {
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

  const linkedProjects = (meta.projects ?? [])
    .map((slug) => projects.find((p) => p.slug === slug))
    .filter(Boolean) as Entry<ProjectMeta>[];
  const linkable = projects.filter((p) => !(meta.projects ?? []).includes(p.slug));

  return (
    <div className="detail">
      <div className="detail-header">
        <input
          className="title-input"
          value={meta.name}
          onChange={(e) => set({ name: e.target.value })}
        />
        <div className="header-actions">
          {meta.import_status === "pending" && (
            <span className="badge pending">⏳ awaiting agent import</span>
          )}
          {meta.source === "agent" && meta.import_status !== "pending" && (
            <span className="badge agent">filled by agent</span>
          )}
          {dirty && <button className="primary" onClick={save}>Save</button>}
          <button
            className="danger"
            onClick={() => {
              if (confirm(`Delete "${meta.name}" from your network?`)) onDelete(entry.slug);
            }}
          >
            Delete
          </button>
        </div>
      </div>

      <div className="field-grid">
        {FIELDS.map(([key, label]) => (
          <div className="field-pair" key={key}>
            <label>{label}</label>
            <input
              value={(meta[key] as string) ?? ""}
              onChange={(e) => set({ [key]: e.target.value } as Partial<PersonMeta>)}
            />
          </div>
        ))}
        <div className="field-pair">
          <label>Tags</label>
          <input
            value={tagsText}
            placeholder="comma, separated"
            onChange={(e) => { setTagsText(e.target.value); setDirty(true); }}
          />
        </div>
      </div>

      <section>
        <h3>Projects</h3>
        <div className="chips">
          {linkedProjects.map((p) => (
            <span key={p.slug} className="chip" onClick={() => onOpenProject(p.slug)}>
              {p.meta.name}
              <button onClick={(e) => { e.stopPropagation(); onLink(p.slug, entry.slug, false); }}>×</button>
            </span>
          ))}
          {linkable.length > 0 && (
            <select
              value=""
              onChange={(e) => e.target.value && onLink(e.target.value, entry.slug, true)}
            >
              <option value="">+ link project…</option>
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

      <div className="meta-footer">
        created {meta.created} · updated {meta.updated} · source: {meta.source} · vault file: people/{entry.slug}.md
      </div>
    </div>
  );
}
