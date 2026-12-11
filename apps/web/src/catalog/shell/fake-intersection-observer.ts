import { act } from '@testing-library/react';
import { vi } from 'vitest';

/** A test double for IntersectionObserver: records what each instance observes and lets the test report entries. */
export class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];
  readonly observed = new Set<Element>();
  disconnected = false;

  constructor(
    private readonly callback: IntersectionObserverCallback,
    readonly options: IntersectionObserverInit = {},
  ) {
    FakeIntersectionObserver.instances.push(this);
  }

  observe(el: Element): void {
    this.observed.add(el);
  }

  unobserve(el: Element): void {
    this.observed.delete(el);
  }

  disconnect(): void {
    this.disconnected = true;
    this.observed.clear();
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  /** Reports `isIntersecting` for the given element ids (each must be observed by this instance). */
  report(changes: Record<string, boolean>, ratio = 1): void {
    const entries = Object.entries(changes).map(([id, isIntersecting]) => {
      const target = [...this.observed].find((el) => el.id === id);
      if (!target) throw new Error(`#${id} is not observed`);
      return {
        target,
        isIntersecting,
        intersectionRatio: isIntersecting ? ratio : 0,
      } as unknown as IntersectionObserverEntry;
    });
    act(() => {
      this.callback(entries, this as unknown as IntersectionObserver);
    });
  }
}

/** Installs the fake as the global IntersectionObserver; call in `beforeEach`. */
export function installFakeIntersectionObserver(): void {
  FakeIntersectionObserver.instances = [];
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
}

/** The live instances observing an element with this id. */
export const observersOf = (id: string): FakeIntersectionObserver[] =>
  FakeIntersectionObserver.instances.filter(
    (o) => !o.disconnected && [...o.observed].some((el) => el.id === id),
  );
