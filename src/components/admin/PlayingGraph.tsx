"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type ForceGraph from "force-graph";
import type { LinkObject, NodeObject } from "force-graph";
import {
  DEFAULT_MIN_SHARED_SESSIONS,
  DEFAULT_PLAYING_GRAPH_WINDOW,
  PLAYING_GRAPH_WINDOWS,
} from "@/lib/playing-graph";
import PlayingGraphDataQuality from "./PlayingGraphDataQuality";
import type {
  PlayingCluster,
  PlayingGraphPayload,
  PlayingGraphPerson,
  PlayingGraphWindow,
} from "@/lib/playing-graph";

type PersonNode = NodeObject & PlayingGraphPerson;
type SharedSessionsLink = LinkObject<PersonNode> & { sharedSessions: number };
type CanvasData = { nodes: PersonNode[]; links: SharedSessionsLink[] };

/** One per Playing Cluster, in cluster order; reused in turn if there are more clusters than colours. */
const CLUSTER_COLORS = [
  "#f59e0b",
  "#38bdf8",
  "#34d399",
  "#fb7185",
  "#a78bfa",
  "#a3e635",
  "#fb923c",
  "#2dd4bf",
  "#f472b6",
  "#94a3b8",
];
const NO_ACCOUNT_RADIUS = 4;
/** How much of a node or line outside the selected Person's table still shows. */
const DIMMED_ALPHA = 0.12;

/** The selected Person and the People they share a line with, by id. Null when nobody is selected. */
type Highlight = { selectedId: string; ids: Set<string> } | null;
/** Space between a cluster's outermost nodes and its outline. */
const OUTLINE_PADDING = 10;

/** Clusters are numbered largest first, so a cluster keeps its colour for as long as the data does. */
function clusterColor(cluster: number): string {
  return CLUSTER_COLORS[(cluster - 1) % CLUSTER_COLORS.length];
}
/** A Person without an account shows on the canvas by default only when this many users know them. */
const SHARED_BETWEEN_USERS = 2;

const WINDOW_LABELS: Record<PlayingGraphWindow, string> = {
  all: "All time",
  "12m": "Last 12 months",
  "90d": "Last 90 days",
};

/** Users are sized by how many People they have sat with. */
function nodeRadius(node: PlayingGraphPerson): number {
  if (node.userId === null) return NO_ACCOUNT_RADIUS;
  return 6 + Math.sqrt(node.peopleSatWith) * 1.5;
}

function nodeText(node: PlayingGraphPerson): string {
  return node.userId === null ? node.label : `${node.label} · ${node.peopleSatWith}`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** force-graph renders this as HTML, and names are user-supplied. */
function nodeTooltip(node: PersonNode): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return [
    `<strong>${escapeHtml(node.label)}</strong>`,
    node.userId === null ? "No account" : "User",
    `${plural(node.sessionsAttended, "session")} attended`,
    `sat with ${node.peopleSatWith === 1 ? "1 person" : `${node.peopleSatWith} people`}`,
  ].join(" · ");
}

function paintNode(
  node: PersonNode,
  ctx: CanvasRenderingContext2D,
  scale: number,
  highlight: Highlight,
) {
  const isUser = node.userId !== null;
  const r = nodeRadius(node);
  const x = node.x ?? 0;
  const y = node.y ?? 0;

  ctx.save();
  if (highlight && !highlight.ids.has(node.id)) ctx.globalAlpha = DIMMED_ALPHA;

  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = clusterColor(node.cluster);
  ctx.fill();
  if (isUser) {
    ctx.strokeStyle = "#fafafa";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  if (highlight?.selectedId === node.id) {
    ctx.beginPath();
    ctx.arc(x, y, r + 3 / scale, 0, 2 * Math.PI);
    ctx.strokeStyle = "#fafafa";
    ctx.lineWidth = 1.5 / scale;
    ctx.stroke();
  }

  const fontSize = (isUser ? 12 : 10) / scale;
  ctx.font = `${isUser ? "600 " : ""}${fontSize}px sans-serif`;
  ctx.fillStyle = isUser ? "#e4e4e7" : "#a1a1aa";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(nodeText(node), x, y + r + 2 / scale);
  ctx.restore();
}

type Point = [number, number];

/** Andrew's monotone chain. Returns the hull anticlockwise, without repeating the first point. */
function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o: Point, a: Point, b: Point) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (ordered: Point[]) => {
    const chain: Point[] = [];
    for (const point of ordered) {
      while (chain.length >= 2 && cross(chain[chain.length - 2], chain[chain.length - 1], point) <= 0) {
        chain.pop();
      }
      chain.push(point);
    }
    chain.pop();
    return chain;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** An outline around each cluster's visible nodes, painted before the links and nodes. */
function paintClusterOutlines(nodes: PersonNode[], ctx: CanvasRenderingContext2D, scale: number) {
  const ring = Array.from({ length: 12 }, (_, i) => (i / 12) * 2 * Math.PI);
  const pointsOf = new Map<number, Point[]>();
  for (const node of nodes) {
    if (node.x === undefined || node.y === undefined) continue;
    const { x, y } = node;
    const reach = nodeRadius(node) + OUTLINE_PADDING;
    const points = pointsOf.get(node.cluster) ?? [];
    for (const angle of ring) points.push([x + Math.cos(angle) * reach, y + Math.sin(angle) * reach]);
    pointsOf.set(node.cluster, points);
  }

  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineWidth = 1.5 / scale;
  for (const [cluster, points] of pointsOf) {
    const hull = convexHull(points);
    if (hull.length < 3) continue;
    ctx.beginPath();
    ctx.moveTo(hull[0][0], hull[0][1]);
    for (const [x, y] of hull.slice(1)) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = clusterColor(cluster);
    ctx.strokeStyle = clusterColor(cluster);
    ctx.globalAlpha = 0.08;
    ctx.fill();
    ctx.globalAlpha = 0.6;
    ctx.stroke();
  }
  ctx.restore();
}

function paintPointerArea(node: PersonNode, color: string, ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(node.x ?? 0, node.y ?? 0, nodeRadius(node) + 1, 0, 2 * Math.PI);
  ctx.fill();
}

/** Line weight shows the number of shared Sessions. */
function linkWidth(link: SharedSessionsLink): number {
  return Math.min(8, 0.5 + Math.log2(link.sharedSessions) * 1.2);
}

/** force-graph swaps a link's end from an id to the node itself once the data is loaded. */
function endId(end: SharedSessionsLink["source"]): string | undefined {
  if (typeof end === "string") return end;
  return typeof end === "object" ? end.id : undefined;
}

/** A line stays lit only when both its ends are the selected Person or their neighbours. */
function linkColor(link: SharedSessionsLink, highlight: Highlight): string {
  const source = endId(link.source);
  const target = endId(link.target);
  const lit =
    !highlight ||
    (source !== undefined && target !== undefined && highlight.ids.has(source) && highlight.ids.has(target));
  const opacity = Math.min(0.75, 0.15 + Math.log2(link.sharedSessions + 1) * 0.1);
  return `rgba(212,212,216,${lit ? opacity : opacity * DIMMED_ALPHA})`;
}

function toCanvasData(payload: PlayingGraphPayload, showEveryone: boolean): CanvasData {
  const nodes: PersonNode[] = payload.people
    .filter((p) => showEveryone || p.userId !== null || p.knownToUserCount >= SHARED_BETWEEN_USERS)
    .map((p) => ({ ...p }));
  const visible = new Set(nodes.map((n) => n.id));
  const links: SharedSessionsLink[] = payload.edges
    .filter((e) => visible.has(e.source) && visible.has(e.target))
    .map((e) => ({ source: e.source, target: e.target, sharedSessions: e.sharedSessions }));
  return { nodes, links };
}

export default function PlayingGraph() {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [graph, setGraph] = useState<ForceGraph<PersonNode, SharedSessionsLink> | null>(null);
  const needsFitRef = useRef(false);

  const [minSharedSessions, setMinSharedSessions] = useState(DEFAULT_MIN_SHARED_SESSIONS);
  const [showEveryone, setShowEveryone] = useState(false);
  const [timeWindow, setTimeWindow] = useState<PlayingGraphWindow>(DEFAULT_PLAYING_GRAPH_WINDOW);
  const [payload, setPayload] = useState<PlayingGraphPayload | null>(null);
  /** The query `payload` answers, so a change of minimum or window shows as loading. */
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
  /** The query whose fetch failed, so a new minimum or window clears the error by itself. */
  const [failedQuery, setFailedQuery] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const query = `minSharedSessions=${minSharedSessions}&window=${timeWindow}`;
  const failed = failedQuery === query;
  const loading = !failed && loadedQuery !== query;

  const canvasData = useMemo(
    () => (payload ? toCanvasData(payload, showEveryone) : null),
    [payload, showEveryone],
  );

  /** Null as soon as the selected Person leaves the canvas, so the panel never shows stale figures. */
  const selected = useMemo(
    () => canvasData?.nodes.find((node) => node.id === selectedId) ?? null,
    [canvasData, selectedId],
  );

  const highlight = useMemo<Highlight>(() => {
    if (!payload || !canvasData || !selected) return null;
    const visible = new Set(canvasData.nodes.map((node) => node.id));
    const ids = new Set([selected.id]);
    for (const edge of payload.edges) {
      if (!visible.has(edge.source) || !visible.has(edge.target)) continue;
      if (edge.source === selected.id) ids.add(edge.target);
      if (edge.target === selected.id) ids.add(edge.source);
    }
    return { selectedId: selected.id, ids };
  }, [payload, canvasData, selected]);

  const setContainerRef = useCallback((node: HTMLDivElement | null) => setContainer(node), []);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/admin/playing-graph?${query}`)
      .then((r) => {
        if (!r.ok) throw new Error(`Playing Graph request failed with ${r.status}`);
        return r.json() as Promise<PlayingGraphPayload>;
      })
      .then((next) => {
        if (cancelled) return;
        setPayload(next);
        setLoadedQuery(query);
      })
      .catch(() => {
        if (!cancelled) setFailedQuery(query);
      });
    return () => {
      cancelled = true;
    };
  }, [query]);

  useEffect(() => {
    if (!container) return;
    let cancelled = false;
    let instance: ForceGraph<PersonNode, SharedSessionsLink> | null = null;

    import("force-graph").then(({ default: ForceGraphCtor }) => {
      if (cancelled) return;
      instance = new ForceGraphCtor<PersonNode, SharedSessionsLink>(container)
        .width(container.clientWidth)
        .height(container.clientHeight)
        .backgroundColor("#18181b")
        .nodeId("id")
        .nodeLabel(nodeTooltip)
        .nodeCanvasObjectMode(() => "replace")
        .nodePointerAreaPaint(paintPointerArea)
        .onNodeClick((node) => setSelectedId(node.id))
        .onBackgroundClick(() => setSelectedId(null))
        .onRenderFramePre((ctx, scale) => {
          if (instance) paintClusterOutlines(instance.graphData().nodes, ctx, scale);
        })
        .linkWidth(linkWidth)
        .cooldownTicks(120)
        .d3AlphaDecay(0.03)
        .d3VelocityDecay(0.3)
        .onEngineStop(() => {
          if (!needsFitRef.current) return;
          needsFitRef.current = false;
          instance?.zoomToFit(400, 40);
        });
      setGraph(instance);
    });

    return () => {
      cancelled = true;
      instance?._destructor();
      setGraph(null);
    };
  }, [container]);

  // Every new set of nodes is laid out afresh, then fitted to the canvas once it settles.
  useEffect(() => {
    if (!graph || !canvasData) return;
    needsFitRef.current = true;
    graph.graphData(canvasData);
  }, [graph, canvasData]);

  // Setting the painters again is also what makes a settled canvas redraw.
  useEffect(() => {
    if (!graph) return;
    graph
      .nodeCanvasObject((node, ctx, scale) => paintNode(node, ctx, scale, highlight))
      .linkColor((link) => linkColor(link, highlight));
  }, [graph, highlight]);

  useEffect(() => {
    if (!container || !graph) return;
    const obs = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      graph.width(width).height(height);
    });
    obs.observe(container);
    return () => obs.disconnect();
  }, [container, graph]);

  const visibleClusters = useMemo(
    () => new Set(canvasData?.nodes.map((node) => node.cluster)),
    [canvasData],
  );

  const focusCluster = (cluster: PlayingCluster) => {
    if (!graph || !visibleClusters.has(cluster.number)) return;
    // Settling must not pull the view back out to the whole graph.
    needsFitRef.current = false;
    graph.zoomToFit(400, 60, (node) => node.cluster === cluster.number);
  };

  const hiddenCount = payload && canvasData ? payload.people.length - canvasData.nodes.length : 0;
  const empty = !loading && !failed && canvasData !== null && canvasData.nodes.length === 0;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-3 text-sm text-zinc-300">
        <label className="flex items-center gap-2">
          Min sessions together
          <input
            type="number"
            inputMode="numeric"
            min={1}
            value={minSharedSessions}
            onChange={(e) => setMinSharedSessions(Math.max(1, parseInt(e.target.value, 10) || 1))}
            className="w-16 rounded px-2 py-1 bg-zinc-900 border border-zinc-600 text-zinc-100 text-base sm:text-sm"
          />
        </label>
        <label className="flex items-center gap-2">
          Time window
          <select
            value={timeWindow}
            onChange={(e) => {
              const next = PLAYING_GRAPH_WINDOWS.find((option) => option === e.target.value);
              if (next) setTimeWindow(next);
            }}
            className="rounded px-2 py-1 bg-zinc-900 border border-zinc-600 text-zinc-100 text-base sm:text-sm"
          >
            {PLAYING_GRAPH_WINDOWS.map((option) => (
              <option key={option} value={option}>
                {WINDOW_LABELS[option]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showEveryone}
            onChange={(e) => setShowEveryone(e.target.checked)}
            className="accent-amber-400"
          />
          Show everyone
          {!showEveryone && hiddenCount > 0 && (
            <span className="text-zinc-500">({hiddenCount} known to one user hidden)</span>
          )}
        </label>
      </div>

      <div className="relative">
        <div
          ref={setContainerRef}
          className="w-full h-150 rounded-lg overflow-hidden bg-zinc-900 border border-zinc-800"
        />
        {selected && (
          <aside
            aria-label={`Details for ${selected.label}`}
            className="absolute top-2 right-2 bottom-2 w-72 max-w-[calc(100%-1rem)] overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-950/95 p-4 text-sm text-zinc-300"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-zinc-100 break-words">{selected.label}</h3>
                <p className="text-xs text-zinc-500">
                  {selected.userId === null ? "No account" : "Has an account"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close details"
                className="-mt-1 -mr-1 rounded px-2 py-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p
              className="mt-3 flex items-center gap-2 font-medium"
              style={{ color: clusterColor(selected.cluster) }}
            >
              <span
                className="inline-block w-3 h-3 rounded-full"
                style={{ backgroundColor: clusterColor(selected.cluster) }}
              />
              Playing cluster {selected.cluster}
            </p>

            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
              <dt className="text-zinc-400">Sessions attended</dt>
              <dd className="text-right tabular-nums text-zinc-100">{selected.sessionsAttended}</dd>
              <dt className="text-zinc-400">People sat with</dt>
              <dd className="text-right tabular-nums text-zinc-100">{selected.peopleSatWith}</dd>
              {selected.playerCount !== null && (
                <>
                  <dt className="text-zinc-500">Players on their list</dt>
                  <dd className="text-right tabular-nums text-zinc-400">{selected.playerCount}</dd>
                </>
              )}
            </dl>

            <h4 className="mt-4 text-xs font-medium text-zinc-500">Held as a player by</h4>
            {selected.heldBy.length > 0 ? (
              <ul className="mt-1 space-y-0.5">
                {selected.heldBy.map((holder, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span className="text-zinc-100">{holder.username}</span>
                    <span className="text-zinc-400 text-right break-words min-w-0">
                      as “{holder.playerName}”
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-zinc-500">No user holds a player for them.</p>
            )}

            <h4 className="mt-4 text-xs font-medium text-zinc-500">Plays most with</h4>
            {selected.topCoAttendees.length > 0 ? (
              <ol className="mt-1 space-y-0.5">
                {selected.topCoAttendees.map((other) => (
                  <li key={other.personId} className="flex justify-between gap-3">
                    <span className="text-zinc-100 break-words min-w-0">{other.label}</span>
                    <span className="tabular-nums text-zinc-400 whitespace-nowrap">
                      {other.sharedSessions} {other.sharedSessions === 1 ? "session" : "sessions"}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-1 text-zinc-500">Nobody yet.</p>
            )}
          </aside>
        )}
        {(loading || failed || empty) && (
          <div
            className={`absolute inset-0 flex items-center justify-center rounded-lg bg-zinc-900/80 text-zinc-500 ${
              loading ? "animate-pulse" : ""
            }`}
          >
            {loading
              ? "Loading Playing Graph..."
              : failed
                ? "Failed to load the Playing Graph."
                : "Nobody has played together this often. Try a lower minimum, a longer time window or show everyone."}
          </div>
        )}
      </div>

      <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 mt-3 text-xs text-zinc-400">
        <li className="flex items-center gap-1.5">
          <span className="inline-block w-3.5 h-3.5 rounded-full bg-zinc-500 border-2 border-zinc-50" />
          User, sized and numbered by people sat with
        </li>
        <li className="flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full bg-zinc-500" />
          Person without an account
        </li>
        <li className="flex items-center gap-1.5">
          <span className="flex items-center gap-0.5 rounded-full border border-zinc-500 px-1 py-0.5">
            {CLUSTER_COLORS.slice(0, 3).map((color) => (
              <span
                key={color}
                className="inline-block w-2 h-2 rounded-full"
                style={{ backgroundColor: color }}
              />
            ))}
          </span>
          Colour and outline, one per playing cluster
        </li>
        <li className="flex items-center gap-1.5">
          <span className="inline-block w-6 h-px bg-zinc-500" />
          <span className="inline-block w-6 h-1 rounded bg-zinc-300" />
          Heavier line, more sessions together
        </li>
      </ul>

      {payload && payload.clusters.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm text-left text-zinc-300">
            <caption className="text-left text-xs text-zinc-500 mb-1">
              Playing clusters, largest first. Select one to focus the graph on it.
            </caption>
            <thead className="text-xs text-zinc-500 border-b border-zinc-800">
              <tr>
                <th scope="col" className="py-1.5 pr-4 font-medium">Cluster</th>
                <th scope="col" className="py-1.5 pr-4 font-medium">Users</th>
                <th scope="col" className="py-1.5 pr-4 font-medium text-right">People</th>
                <th scope="col" className="py-1.5 font-medium text-right">Sessions</th>
              </tr>
            </thead>
            <tbody>
              {payload.clusters.map((cluster) => {
                const onCanvas = visibleClusters.has(cluster.number);
                return (
                  <tr
                    key={cluster.number}
                    onClick={() => focusCluster(cluster)}
                    className={`border-b border-zinc-800/60 ${
                      onCanvas ? "cursor-pointer hover:bg-zinc-800/50" : "text-zinc-500"
                    }`}
                  >
                    <th scope="row" className="py-1.5 pr-4 font-normal whitespace-nowrap">
                      <button
                        type="button"
                        disabled={!onCanvas}
                        title={onCanvas ? undefined : "Hidden until “Show everyone” is on"}
                        className="flex items-center gap-2 enabled:cursor-pointer"
                      >
                        <span
                          className="inline-block w-3 h-3 rounded-full"
                          style={{ backgroundColor: clusterColor(cluster.number) }}
                        />
                        Cluster {cluster.number}
                      </button>
                    </th>
                    <td className="py-1.5 pr-4">
                      {cluster.users.length > 0
                        ? cluster.users.map((u) => u.username).join(", ")
                        : "No users"}
                    </td>
                    <td className="py-1.5 pr-4 text-right tabular-nums">{cluster.peopleCount}</td>
                    <td className="py-1.5 text-right tabular-nums">{cluster.sessionCount}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {payload && payload.inactiveUsers.length > 0 && (
        <p className="mt-2 text-xs text-zinc-500">
          No players or links yet: {payload.inactiveUsers.map((u) => u.username).join(", ")}
        </p>
      )}

      {payload && (
        <PlayingGraphDataQuality
          possibleSamePerson={payload.possibleSamePerson}
          identityConflicts={payload.identityConflicts}
        />
      )}
    </div>
  );
}
