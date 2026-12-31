/** A node as the layout sees it: where it is, how fast it is moving, and which cluster it is in. */
export type LayoutNode = {
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  cluster: number;
};

export type LayoutForce<N> = ((alpha: number) => void) & { initialize: (nodes: N[]) => void };

/** Two nodes exactly on top of each other have no direction to part in, so they are given one. */
function direction(dx: number, dy: number, distance: number, seed: number): [number, number] {
  if (distance > 1e-6) return [dx / distance, dy / distance];
  const angle = seed * 2.399963;
  return [Math.cos(angle), Math.sin(angle)];
}

/** Keeps every pair of nodes at least their two radii plus `padding` apart. */
export function collideForce<N extends LayoutNode>(
  radius: (node: N) => number,
  padding: number,
): LayoutForce<N> {
  let nodes: N[] = [];
  const force = () => {
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = (b.x ?? 0) + (b.vx ?? 0) - (a.x ?? 0) - (a.vx ?? 0);
        const dy = (b.y ?? 0) + (b.vy ?? 0) - (a.y ?? 0) - (a.vy ?? 0);
        const distance = Math.hypot(dx, dy);
        const overlap = radius(a) + radius(b) + padding - distance;
        if (overlap <= 0) continue;
        const [ux, uy] = direction(dx, dy, distance, i + j);
        const push = overlap / 2;
        a.vx = (a.vx ?? 0) - ux * push;
        a.vy = (a.vy ?? 0) - uy * push;
        b.vx = (b.vx ?? 0) + ux * push;
        b.vy = (b.vy ?? 0) + uy * push;
      }
    }
  };
  return Object.assign(force, {
    initialize: (next: N[]) => {
      nodes = next;
    },
  });
}

type ClusterCircle<N> = { members: N[]; x: number; y: number; radius: number };

/**
 * Treats each cluster as one circle around its members: pulls the members in towards its middle,
 * and moves whole clusters apart until their circles are `gap` clear of each other.
 */
export function clusterForce<N extends LayoutNode>(
  radius: (node: N) => number,
  gap: number,
): LayoutForce<N> {
  /** How much of the way to its cluster's middle a member is pulled each tick, at full heat. */
  const COHESION = 0.15;
  /** How much of two clusters' overlap is undone each tick. */
  const SEPARATION = 0.2;

  let nodes: N[] = [];
  const force = (alpha: number) => {
    const membersOf = new Map<number, N[]>();
    for (const node of nodes) {
      const members = membersOf.get(node.cluster);
      if (members) members.push(node);
      else membersOf.set(node.cluster, [node]);
    }

    const circles: ClusterCircle<N>[] = [];
    for (const members of membersOf.values()) {
      const x = members.reduce((sum, node) => sum + (node.x ?? 0), 0) / members.length;
      const y = members.reduce((sum, node) => sum + (node.y ?? 0), 0) / members.length;
      let reach = 0;
      for (const node of members) {
        reach = Math.max(reach, Math.hypot((node.x ?? 0) - x, (node.y ?? 0) - y) + radius(node));
        node.vx = (node.vx ?? 0) + (x - (node.x ?? 0)) * COHESION * alpha;
        node.vy = (node.vy ?? 0) + (y - (node.y ?? 0)) * COHESION * alpha;
      }
      circles.push({ members, x, y, radius: reach });
    }

    for (let i = 0; i < circles.length; i++) {
      const a = circles[i];
      for (let j = i + 1; j < circles.length; j++) {
        const b = circles[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy);
        const overlap = a.radius + b.radius + gap - distance;
        if (overlap <= 0) continue;
        const [ux, uy] = direction(dx, dy, distance, i + j);
        const push = (overlap / 2) * SEPARATION;
        for (const node of a.members) {
          node.vx = (node.vx ?? 0) - ux * push;
          node.vy = (node.vy ?? 0) - uy * push;
        }
        for (const node of b.members) {
          node.vx = (node.vx ?? 0) + ux * push;
          node.vy = (node.vy ?? 0) + uy * push;
        }
      }
    }
  };
  return Object.assign(force, {
    initialize: (next: N[]) => {
      nodes = next;
    },
  });
}
