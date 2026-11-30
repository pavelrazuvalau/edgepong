import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createNetwork, feasible, type Network } from './flow.js';

/** source → a, b → sink with the given bounds on the four edges. */
function diamond(bounds: [number, number][]): [Network, number, number] {
  const net = createNetwork();
  const [s, a, b, t] = [addNode(net), addNode(net), addNode(net), addNode(net)];
  const [sa, sb, at, bt] = bounds as [
    [number, number],
    [number, number],
    [number, number],
    [number, number],
  ];
  addEdge(net, s, a, sa);
  addEdge(net, s, b, sb);
  addEdge(net, a, t, at);
  addEdge(net, b, t, bt);
  return [net, s, t];
}

describe('feasible (flow with lower and upper bounds)', () => {
  it('finds a flow meeting every lower bound', () => {
    expect(
      feasible(
        ...diamond([
          [2, 2],
          [1, 3],
          [0, 5],
          [3, 3],
        ]),
      ),
    ).toBe(true);
  });

  it('fails when a lower bound cannot be met downstream', () => {
    expect(
      feasible(
        ...diamond([
          [2, 2],
          [0, 0],
          [0, 5],
          [1, 1],
        ]),
      ),
    ).toBe(false);
  });

  it('fails when an upper bound blocks the forced supply', () => {
    expect(
      feasible(
        ...diamond([
          [3, 3],
          [0, 0],
          [0, 2],
          [0, 9],
        ]),
      ),
    ).toBe(false);
  });

  it('fails at once on an edge whose lower bound exceeds its upper bound', () => {
    expect(
      feasible(
        ...diamond([
          [2, 1],
          [0, 0],
          [0, 9],
          [0, 9],
        ]),
      ),
    ).toBe(false);
  });

  it('accepts unbounded edges', () => {
    expect(
      feasible(
        ...diamond([
          [4, 4],
          [0, Infinity],
          [0, Infinity],
          [4, 4],
        ]),
      ),
    ).toBe(true);
  });
});
