/** The first ten Playing Clusters, in cluster order. Later ones get a generated colour. */
export const CLUSTER_COLORS = [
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

/** Successive multiples of the golden angle never land on the same hue, so every cluster's colour is its own. */
const GOLDEN_ANGLE = 137.508;

/** Clusters are numbered largest first, so a cluster keeps its colour for as long as the data does. */
export function clusterColor(cluster: number): string {
  const index = cluster - 1;
  if (index < CLUSTER_COLORS.length) return CLUSTER_COLORS[Math.max(0, index)];
  const beyond = index - CLUSTER_COLORS.length;
  const hue = (beyond * GOLDEN_ANGLE + 20) % 360;
  // Alternating lightness keeps neighbouring hues apart once there are many.
  return `hsl(${hue.toFixed(1)}, 70%, ${beyond % 2 === 0 ? 62 : 48}%)`;
}

/** "1 session", "3 sessions", "1 person", "4 people". */
export function countOf(n: number, singular: string, plural = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : plural}`;
}
