import type { ReactNode } from 'react';

/** The scorer's frame: the court fills the screen below a header line. */
export function Frame({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="mx-auto flex h-dvh max-h-[60rem] w-full flex-col gap-3 p-3">
      <p className="font-text text-body text-line/80">League night · Best of 5 · Game 3</p>
      <div
        className={wide ? 'mx-auto flex min-h-0 w-full max-w-4xl flex-1' : 'flex min-h-0 flex-1'}
      >
        {children}
      </div>
    </div>
  );
}
