import { useEffect, useRef, useState } from "react";
import { Entry, PersonMeta, ProjectMeta } from "../vault";

// The combined view: a force-laid-out web of projects and the people
// connected to them. Drag nodes to rearrange; click to open.

interface Node {
  id: string;
  kind: "project" | "person";
  slug: string;
  label: string;
  x: number;
  y: number;
}

const W = 1000;
const H = 640;

function computeLayout(
  projects: Entry<ProjectMeta>[],
  people: Entry<PersonMeta>[],
): { nodes: Node[]; edges: [string, string][] } {
  const nodes: Node[] = [
    ...projects.map((p) => ({
      id: `p:${p.slug}`, kind: "project" as const, slug: p.slug, label: p.meta.name, x: 0, y: 0,
    })),
    ...people.map((p) => ({
      id: `h:${p.slug}`, kind: "person" as const, slug: p.slug, label: p.meta.name, x: 0, y: 0,
    })),
  ];
  const n = nodes.length;
  nodes.forEach((node, i) => {
    const a = (2 * Math.PI * i) / Math.max(n, 1);
    node.x = W / 2 + 280 * Math.cos(a);
    node.y = H / 2 + 210 * Math.sin(a);
  });

  const personIds = new Set(people.map((p) => `h:${p.slug}`));
  const edges: [string, string][] = [];
  for (const proj of projects)
    for (const s of proj.meta.people ?? [])
      if (personIds.has(`h:${s}`)) edges.push([`p:${proj.slug}`, `h:${s}`]);

  const byId = new Map(nodes.map((node) => [node.id, node]));

  // simple force simulation: repulsion + edge springs + center gravity
  for (let iter = 0; iter < 250; iter++) {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = nodes[j].x - nodes[i].x;
        let dy = nodes[j].y - nodes[i].y;
        const d2 = dx * dx + dy * dy || 1;
        const d = Math.sqrt(d2);
        const f = Math.min(9000 / d2, 12);
        dx /= d;
        dy /= d;
        nodes[i].x -= dx * f;
        nodes[i].y -= dy * f;
        nodes[j].x += dx * f;
        nodes[j].y += dy * f;
      }
    }
    for (const [aId, bId] of edges) {
      const a = byId.get(aId)!;
      const b = byId.get(bId)!;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - 150) * 0.04;
      dx /= d;
      dy /= d;
      a.x += dx * f;
      a.y += dy * f;
      b.x -= dx * f;
      b.y -= dy * f;
    }
    for (const node of nodes) {
      node.x += (W / 2 - node.x) * 0.012;
      node.y += (H / 2 - node.y) * 0.012;
      node.x = Math.max(50, Math.min(W - 50, node.x));
      node.y = Math.max(40, Math.min(H - 40, node.y));
    }
  }
  return { nodes, edges };
}

interface Props {
  projects: Entry<ProjectMeta>[];
  people: Entry<PersonMeta>[];
  onOpenProject: (slug: string) => void;
  onOpenPerson: (slug: string) => void;
}

export default function WebGraph({ projects, people, onOpenProject, onOpenPerson }: Props) {
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<[string, string][]>([]);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; moved: boolean } | null>(null);

  useEffect(() => {
    const { nodes, edges } = computeLayout(projects, people);
    setNodes(nodes);
    setEdges(edges);
  }, [projects, people]);

  const toSvg = (e: React.PointerEvent) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const { x, y } = toSvg(e);
    drag.current.moved = true;
    setNodes((ns) => ns.map((n) => (n.id === drag.current!.id ? { ...n, x, y } : n)));
  };

  const onPointerUp = () => {
    if (drag.current && !drag.current.moved) {
      const node = nodes.find((n) => n.id === drag.current!.id);
      if (node) (node.kind === "project" ? onOpenProject : onOpenPerson)(node.slug);
    }
    drag.current = null;
  };

  const byId = new Map(nodes.map((n) => [n.id, n]));

  if (nodes.length === 0)
    return (
      <div className="placeholder">
        <h2>Your web</h2>
        <p>Add projects and people, link them together, and your network web appears here.</p>
      </div>
    );

  return (
    <div className="web-view">
      <div className="web-legend">
        <span><span className="legend-dot project" /> project</span>
        <span><span className="legend-dot person" /> person</span>
        <span className="muted">drag to arrange · click to open</span>
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="web-svg"
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
      >
        {edges.map(([a, b], i) => {
          const na = byId.get(a);
          const nb = byId.get(b);
          if (!na || !nb) return null;
          return (
            <line key={i} x1={na.x} y1={na.y} x2={nb.x} y2={nb.y} className="web-edge" />
          );
        })}
        {nodes.map((n) => (
          <g
            key={n.id}
            transform={`translate(${n.x},${n.y})`}
            className={`web-node ${n.kind}`}
            onPointerDown={(e) => {
              e.preventDefault();
              drag.current = { id: n.id, moved: false };
            }}
          >
            {n.kind === "project" ? (
              <rect x={-13} y={-13} width={26} height={26} rx={7} />
            ) : (
              <circle r={12} />
            )}
            <text y={n.kind === "project" ? 30 : 28}>{n.label}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
