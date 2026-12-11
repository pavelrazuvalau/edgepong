import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FakeIntersectionObserver,
  installFakeIntersectionObserver,
} from './fake-intersection-observer';
import { useScrollSpy } from './use-scroll-spy';

const IDS = ['court', 'saving-ball', 'score-digit'] as const;

function Page({ ids = IDS }: { ids?: readonly string[] }) {
  const active = useScrollSpy(ids);
  return (
    <>
      <output>{active ?? 'none'}</output>
      {IDS.map((id) => (
        <section key={id} id={id} />
      ))}
    </>
  );
}

// The band observer watches every section crossing a band near the top of the viewport; the end observer watches the last
// section being wholly visible (the end of the page, where a short last section never reaches the band).
const band = () => {
  const o = FakeIntersectionObserver.instances.find((i) => i.options.rootMargin !== undefined);
  if (!o) throw new Error('no band observer');
  return o;
};
const end = () => {
  const o = FakeIntersectionObserver.instances.find((i) => i.options.threshold === 1);
  if (!o) throw new Error('no end observer');
  return o;
};
const active = () => screen.getByRole('status').textContent;

beforeEach(installFakeIntersectionObserver);
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useScrollSpy', () => {
  it('is undefined until a section is reported in view', () => {
    render(<Page />);
    expect(active()).toBe('none');
    expect([...band().observed].map((el) => el.id)).toEqual([...IDS]);
    expect([...end().observed].map((el) => el.id)).toEqual(['score-digit']);
  });

  it('returns the id reported visible', () => {
    render(<Page />);
    band().report({ 'saving-ball': true });
    expect(active()).toBe('saving-ball');
  });

  it('prefers the first of several sections in view, in page order', () => {
    render(<Page />);
    band().report({ 'score-digit': true, court: true });
    expect(active()).toBe('court');
    band().report({ court: false });
    expect(active()).toBe('score-digit');
  });

  it('is undefined again once no section is in the band (above the first one)', () => {
    render(<Page />);
    band().report({ court: true });
    band().report({ court: false });
    expect(active()).toBe('none');
  });

  it('picks the last section once it is wholly visible at the end of the page', () => {
    render(<Page />);
    band().report({ 'saving-ball': true });
    end().report({ 'score-digit': true });
    expect(active()).toBe('score-digit');
    end().report({ 'score-digit': false });
    expect(active()).toBe('saving-ball');
  });

  it('skips ids with no element and disconnects on unmount', () => {
    const { unmount } = render(<Page ids={['missing', 'court']} />);
    expect([...band().observed].map((el) => el.id)).toEqual(['court']);
    unmount();
    expect(FakeIntersectionObserver.instances.every((o) => o.disconnected)).toBe(true);
  });
});
