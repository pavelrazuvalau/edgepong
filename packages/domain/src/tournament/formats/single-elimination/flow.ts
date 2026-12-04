/**
 * Feasibility of a flow network with lower and upper bounds on its edges (a circulation with a
 * fixed source → sink return edge), by the standard reduction to one max-flow (Dinic) from a
 * super source to a super sink. Small, allocation-light: the draw search calls it per placement.
 */

export interface Network {
  nodes: number;
  edges: { from: number; to: number; low: number; high: number }[];
}

export function createNetwork(): Network {
  return { nodes: 0, edges: [] };
}

export function addNode(net: Network): number {
  net.nodes += 1;
  return net.nodes - 1;
}

/** Lower and upper bound of an edge. */
export type Bounds = readonly [number, number];

export function addEdge(net: Network, from: number, to: number, [low, high]: Bounds): void {
  net.edges.push({ from, to, low, high });
}

/** Dinic's max-flow on typed arrays sized up front (`edges` = most edges that will be added). */
class MaxFlow {
  private readonly head: Int32Array;
  private readonly to: Int32Array;
  private readonly next: Int32Array;
  private readonly cap: Float64Array;
  private readonly level: Int32Array;
  private readonly iter: Int32Array;
  private readonly queue: Int32Array;
  private count = 0;

  constructor(
    private readonly n: number,
    edges: number,
  ) {
    this.head = new Int32Array(n).fill(-1);
    this.to = new Int32Array(2 * edges);
    this.next = new Int32Array(2 * edges);
    this.cap = new Float64Array(2 * edges);
    this.level = new Int32Array(n);
    this.iter = new Int32Array(n);
    this.queue = new Int32Array(n);
  }

  add(u: number, v: number, c: number): void {
    this.link(u, v, c);
    this.link(v, u, 0);
  }

  private link(u: number, v: number, c: number): void {
    const e = this.count;
    this.to[e] = v;
    this.cap[e] = c;
    this.next[e] = this.head[u] as number;
    this.head[u] = e;
    this.count += 1;
  }

  private bfs(s: number, t: number): boolean {
    const { level, queue, head, next, to, cap } = this;
    level.fill(-1);
    level[s] = 0;
    queue[0] = s;
    let size = 1;
    for (let qi = 0; qi < size; qi += 1) {
      const u = queue[qi] as number;
      for (let e = head[u] as number; e !== -1; e = next[e] as number) {
        const v = to[e] as number;
        if ((cap[e] as number) > 0 && level[v] === -1) {
          level[v] = (level[u] as number) + 1;
          queue[size] = v;
          size += 1;
        }
      }
    }
    return level[t] !== -1;
  }

  private dfs(u: number, t: number, f: number): number {
    if (u === t) return f;
    const { iter, next, to, cap, level } = this;
    for (; iter[u] !== -1; iter[u] = next[iter[u] as number] as number) {
      const e = iter[u] as number;
      const v = to[e] as number;
      if ((cap[e] as number) > 0 && level[v] === (level[u] as number) + 1) {
        const d = this.dfs(v, t, Math.min(f, cap[e] as number));
        if (d > 0) {
          cap[e] = (cap[e] as number) - d;
          cap[e ^ 1] = (cap[e ^ 1] as number) + d;
          return d;
        }
      }
    }
    return 0;
  }

  run(s: number, t: number): number {
    let total = 0;
    while (this.bfs(s, t)) {
      this.iter.set(this.head);
      for (let f = this.dfs(s, t, Infinity); f > 0; f = this.dfs(s, t, Infinity)) total += f;
    }
    return total;
  }
}

/** True when some flow from `source` to `sink` keeps every edge within its bounds. */
export function feasible(net: Network, source: number, sink: number): boolean {
  const superSource = net.nodes;
  const superSink = net.nodes + 1;
  const flow = new MaxFlow(net.nodes + 2, net.edges.length + net.nodes + 1);
  const excess = Array.from({ length: net.nodes }, () => 0);
  for (const { from, to, low, high } of net.edges) {
    if (low > high) return false;
    if (high > low) flow.add(from, to, high - low);
    excess[to] = (excess[to] as number) + low;
    excess[from] = (excess[from] as number) - low;
  }
  flow.add(sink, source, Infinity);
  let demand = 0;
  excess.forEach((x, v) => {
    if (x > 0) {
      flow.add(superSource, v, x);
      demand += x;
    } else if (x < 0) flow.add(v, superSink, -x);
  });
  return flow.run(superSource, superSink) === demand;
}
