import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openPath } from "@tauri-apps/plugin-opener";

export interface FileEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size: number;
}

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Lazy-expanding read-only tree of the project's local repo. */
function RepoTree({ path, depth = 0 }: { path: string; depth?: number }) {
  const [entries, setEntries] = useState<FileEntry[] | null>(null);
  const [openDirs, setOpenDirs] = useState<Set<string>>(new Set());

  useEffect(() => {
    invoke<FileEntry[]>("list_dir", { path }).then(setEntries).catch(() => setEntries([]));
  }, [path]);

  if (!entries) return <div className="file-row muted">loading…</div>;

  return (
    <div className="repo-tree" style={{ marginLeft: depth ? 14 : 0 }}>
      {entries.map((e) =>
        e.is_dir ? (
          <div key={e.path}>
            <div
              className="file-row dir"
              onClick={() =>
                setOpenDirs((s) => {
                  const next = new Set(s);
                  next.has(e.path) ? next.delete(e.path) : next.add(e.path);
                  return next;
                })
              }
            >
              {openDirs.has(e.path) ? "▾" : "▸"} 📁 {e.name}
            </div>
            {openDirs.has(e.path) && <RepoTree path={e.path} depth={depth + 1} />}
          </div>
        ) : (
          <div key={e.path} className="file-row" onClick={() => openPath(e.path)} title="Open">
            <span>📄 {e.name}</span>
            <span className="file-size">{fmtSize(e.size)}</span>
          </div>
        ),
      )}
      {entries.length === 0 && <div className="file-row muted">empty</div>}
    </div>
  );
}

export default function FilesSection({ slug, localPath }: { slug: string; localPath: string }) {
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [showRepo, setShowRepo] = useState(false);

  const reload = useCallback(() => {
    invoke<FileEntry[]>("list_attachments", { slug }).then(setFiles).catch(() => setFiles([]));
  }, [slug]);

  useEffect(() => {
    reload();
    setShowRepo(false);
  }, [reload]);

  const attach = async () => {
    const picked = await openDialog({ multiple: true, title: "Attach files to project" });
    if (!picked) return;
    const paths = Array.isArray(picked) ? picked : [picked];
    await invoke("attach_files", { slug, paths });
    reload();
  };

  return (
    <section>
      <div className="notes-header">
        <h3>Files</h3>
        <button className="ghost" onClick={attach}>+ Attach files</button>
      </div>
      <div className="attachments">
        {files.map((f) => (
          <div key={f.name} className="file-row" onClick={() => openPath(f.path)} title="Open">
            <span>{f.is_dir ? "📁" : "📄"} {f.name}</span>
            <span className="file-size">{f.is_dir ? "" : fmtSize(f.size)}</span>
            <button
              className="file-remove"
              onClick={(e) => {
                e.stopPropagation();
                if (confirm(`Remove "${f.name}" from this project's files?`))
                  invoke("remove_attachment", { slug, name: f.name }).then(reload);
              }}
            >
              ×
            </button>
          </div>
        ))}
        {files.length === 0 && <div className="file-row muted">No files attached yet.</div>}
      </div>

      {localPath && (
        <>
          <button className="ghost repo-toggle" onClick={() => setShowRepo(!showRepo)}>
            {showRepo ? "▾" : "▸"} Browse repo files
          </button>
          {showRepo && <RepoTree path={localPath} />}
        </>
      )}
    </section>
  );
}
