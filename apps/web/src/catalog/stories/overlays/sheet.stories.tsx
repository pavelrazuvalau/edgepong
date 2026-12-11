import { useState } from 'react';
import '../../../shared/i18n';
import { Button, Sheet } from '../../../shared/ui';
import type { CatalogItem } from '../../model/types';

const PARAGRAPHS = Array.from(
  { length: 24 },
  (_, i) =>
    `Rule note ${i + 1}: the umpire records the point, the server alternates every two points.`,
);

function SheetDemo({ long, filler }: { long: boolean; filler: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="p-4">
      <Button variant="primary" onClick={() => setOpen(true)}>
        Open sheet
      </Button>
      {filler ? <div aria-hidden="true" className="mt-4 h-[130dvh] rounded-card bg-rule" /> : null}
      <Sheet open={open} onClose={() => setOpen(false)} title={long ? 'Referee notes' : 'Referee'}>
        {long ? (
          <ul className="flex flex-col gap-3 text-body">
            {PARAGRAPHS.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col gap-3">
            <Button variant="secondary">Yellow card</Button>
            <Button variant="secondary">Timeout</Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

export const item: CatalogItem = {
  title: 'Sheet',
  description: 'A bottom sheet with short content, and with long content over a long page.',
  stories: [
    {
      id: 'overlays/sheet-short',
      title: 'Sheet with short content',
      surface: 'page',
      layout: 'screen',
      render: () => <SheetDemo long={false} filler={false} />,
    },
    {
      id: 'overlays/sheet-long',
      title: 'Sheet with long content over a long page',
      surface: 'page',
      layout: 'screen',
      render: () => <SheetDemo long filler />,
    },
  ],
};
