import type { PlayingCluster } from "@/lib/playing-graph";
import { clusterColor } from "./playingGraphDisplay";

/** Every Playing Cluster, largest first. Selecting one that has a node on the canvas focuses it. */
export default function PlayingGraphClustersTable({
  clusters,
  visibleClusters,
  onFocus,
}: {
  clusters: PlayingCluster[];
  /** The `number` of each cluster with at least one node on the canvas. */
  visibleClusters: Set<number>;
  onFocus: (cluster: PlayingCluster) => void;
}) {
  return (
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
          {clusters.map((cluster) => {
            const onCanvas = visibleClusters.has(cluster.number);
            return (
              <tr
                key={cluster.number}
                onClick={() => onFocus(cluster)}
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
  );
}
