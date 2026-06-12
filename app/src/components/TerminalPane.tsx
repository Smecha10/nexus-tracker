import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import "@xterm/xterm/css/xterm.css";

interface PtyOutput {
  id: number;
  data: string;
}

export default function TerminalPane({ cwd, run }: { cwd: string; run?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const term = new Terminal({
      fontSize: 13,
      fontFamily: "Cascadia Mono, Consolas, monospace",
      cursorBlink: true,
      theme: {
        background: "#10141c",
        foreground: "#d6deeb",
        cursor: "#7aa2f7",
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);
    fit.fit();

    let id: number | null = null;
    let disposed = false;
    // Buffer output that arrives between spawn and the id being known.
    const buffered: PtyOutput[] = [];
    let unlistenOut: UnlistenFn | undefined;
    let unlistenExit: UnlistenFn | undefined;

    (async () => {
      unlistenOut = await listen<PtyOutput>("pty-output", (e) => {
        if (id === null) buffered.push(e.payload);
        else if (e.payload.id === id) term.write(e.payload.data);
      });
      unlistenExit = await listen<number>("pty-exit", (e) => {
        if (e.payload === id) term.write("\r\n\x1b[90m[session ended]\x1b[0m\r\n");
      });
      try {
        const pid = await invoke<number>("pty_spawn", {
          cwd,
          cols: term.cols,
          rows: term.rows,
          run: run ?? null,
        });
        if (disposed) {
          invoke("pty_kill", { id: pid });
          return;
        }
        id = pid;
        for (const out of buffered) if (out.id === pid) term.write(out.data);
        buffered.length = 0;
      } catch (err) {
        term.write(`\r\n\x1b[31mFailed to start terminal: ${err}\x1b[0m\r\n`);
      }
    })();

    const dataDisp = term.onData((data) => {
      if (id !== null) invoke("pty_write", { id, data });
    });

    const ro = new ResizeObserver(() => {
      fit.fit();
      if (id !== null) invoke("pty_resize", { id, cols: term.cols, rows: term.rows });
    });
    ro.observe(el);

    return () => {
      disposed = true;
      ro.disconnect();
      dataDisp.dispose();
      unlistenOut?.();
      unlistenExit?.();
      if (id !== null) invoke("pty_kill", { id });
      term.dispose();
    };
  }, [cwd, run]);

  return <div className="terminal-pane" ref={ref} />;
}
