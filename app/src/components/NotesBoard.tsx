import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { today } from "../vault";

// The corkboard: every "## <heading>" section of the markdown body is a sticky
// note. This matches the vault convention (agents append "## YYYY-MM-DD — Topic"
// sections), so agent-written notes show up as pinned notes automatically.

interface Note {
  heading: string;
  text: string;
}

export function parseBoard(body: string): { intro: string; notes: Note[] } {
  const lines = body.split(/\r?\n/);
  const notes: Note[] = [];
  const intro: string[] = [];
  let current: Note | null = null;
  for (const line of lines) {
    if (line.startsWith("## ")) {
      if (current) notes.push(current);
      current = { heading: line.slice(3).trim(), text: "" };
    } else if (current) {
      current.text += line + "\n";
    } else {
      intro.push(line);
    }
  }
  if (current) notes.push(current);
  return { intro: intro.join("\n").trim(), notes: notes.map((n) => ({ ...n, text: n.text.trim() })) };
}

export function serializeBoard(intro: string, notes: Note[]): string {
  const parts = [intro.trim()];
  for (const n of notes) parts.push(`## ${n.heading}\n\n${n.text.trim()}`);
  return parts.filter(Boolean).join("\n\n") + "\n";
}

const COLORS = ["note-yellow", "note-blue", "note-pink", "note-green", "note-orange"];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function splitDate(heading: string): { date: string | null; title: string } {
  const m = heading.match(/^(\d{4}-\d{2}-\d{2})\s*[—-]\s*(.*)$/);
  return m ? { date: m[1], title: m[2] } : { date: null, title: heading };
}

export default function NotesBoard({
  body,
  onChange,
}: {
  body: string;
  onChange: (body: string) => void;
}) {
  const { intro, notes } = parseBoard(body);
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newText, setNewText] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState("");

  const addNote = () => {
    const title = newTitle.trim() || "Note";
    const updated = [...notes, { heading: `${today()} — ${title}`, text: newText.trim() }];
    onChange(serializeBoard(intro, updated));
    setNewTitle("");
    setNewText("");
    setAdding(false);
  };

  const saveEdit = (i: number) => {
    const updated = notes.map((n, idx) => (idx === i ? { ...n, text: editText } : n));
    onChange(serializeBoard(intro, updated));
    setEditing(null);
  };

  const removeNote = (i: number) => {
    if (!confirm("Remove this note?")) return;
    onChange(serializeBoard(intro, notes.filter((_, idx) => idx !== i)));
  };

  return (
    <div className="corkboard">
      {notes.map((n, i) => {
        const { date, title } = splitDate(n.heading);
        const h = hash(n.heading);
        const size = n.text.length > 400 ? "note-lg" : n.text.length > 120 ? "note-md" : "note-sm";
        const tilt = ((h % 5) - 2) * 0.8;
        return (
          <div
            key={`${n.heading}-${i}`}
            className={`sticky-note ${COLORS[h % COLORS.length]} ${size}`}
            style={{ transform: `rotate(${tilt}deg)` }}
          >
            <div className="note-pin" />
            <div className="note-head">
              {date && <span className="note-date">{date}</span>}
              <span className="note-title">{title}</span>
              <span className="note-actions">
                <button onClick={() => { setEditing(i); setEditText(n.text); }} title="Edit">✎</button>
                <button onClick={() => removeNote(i)} title="Remove">×</button>
              </span>
            </div>
            {editing === i ? (
              <div className="note-edit">
                <textarea
                  autoFocus
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                />
                <div className="note-edit-actions">
                  <button onClick={() => saveEdit(i)}>Save</button>
                  <button onClick={() => setEditing(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="note-body">
                <ReactMarkdown>{n.text || "*empty*"}</ReactMarkdown>
              </div>
            )}
          </div>
        );
      })}

      {adding ? (
        <div className="sticky-note note-yellow note-md new-note">
          <div className="note-pin" />
          <input
            autoFocus
            placeholder="Title"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
          />
          <textarea
            placeholder="Write a note…"
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) addNote();
              if (e.key === "Escape") setAdding(false);
            }}
          />
          <div className="note-edit-actions">
            <button onClick={addNote}>Pin it</button>
            <button onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button className="add-note" onClick={() => setAdding(true)}>
          + New note
        </button>
      )}
    </div>
  );
}
