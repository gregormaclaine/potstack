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
import type { PlayingGraphPayload, PlayingGraphPerson, PlayingGraphWindow } from "@/lib/playing-graph";

type PersonNode = NodeObject & PlayingGraphPerson;
type SharedSessionsLink = LinkObject<PersonNode> & { sharedSessions: number };
type CanvasData = { nodes: PersonNode[]; links: SharedSessionsLink[] };

const AMBER = "#f59e0b";
const ZINC = "#71717a";
const NO_ACCOUNT_RADIUS = 4;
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

function paintNode(node: PersonNode, ctx: CanvasRenderingContext2D, scale: number) {
  const isUser = node.userId !== null;
  const r = nodeRadius(node);
  const x = node.x ?? 0;
  const y = node.y ?? 0;

  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = isUser ? AMBER : ZINC;
  ctx.fill();
  if (isUser) {
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  const fontSize = (isUser ? 12 : 10) / scale;
  ctx.font = `${isUser ? "600 " : ""}${fontSize}px sans-serif`;
  ctx.fillStyle = isUser ? "#e4e4e7" : "#a1a1aa";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(nodeText(node), x, y + r + 2 / scale);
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

function linkColor(link: SharedSessionsLink): string {
  const opacity = Math.min(0.75, 0.15 + Math.log2(link.sharedSessions + 1) * 0.1);
  return `rgba(212,212,216,${opacity})`;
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

  const query = `minSharedSessions=${minSharedSessions}&window=${timeWindow}`;
  const failed = failedQuery === query;
  const loading = !failed && loadedQuery !== query;

  const canvasData = useMemo(
    () => (payload ? toCanvasData(payload, showEveryone) : null),
    [payload, showEveryone],
  );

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
        .nodeCanvasObject(paintNode)
        .nodePointerAreaPaint(paintPointerArea)
        .linkColor(linkColor)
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

  useEffect(() => {
    if (!container || !graph) return;
    const obs = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      graph.width(width).height(height);
    });
    obs.observe(container);
    return () => obs.disconnect();
  }, [container, graph]);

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
          <span className="inline-block w-3.5 h-3.5 rounded-full bg-amber-500 border border-amber-900" />
          User, sized and numbered by people sat with
        </li>
        <li className="flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full bg-zinc-500" />
          Person without an account
        </li>
        <li className="flex items-center gap-1.5">
          <span className="inline-block w-6 h-px bg-zinc-500" />
          <span className="inline-block w-6 h-1 rounded bg-zinc-300" />
          Heavier line, more sessions together
        </li>
      </ul>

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
