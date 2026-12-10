import { useState, type ReactNode } from 'react';
import '../../shared/i18n';
import { Button, Dialog, Popover, Sheet } from '../../shared/ui';
import type { Story } from '../story';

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

function DialogDemo() {
  const [open, setOpen] = useState(false);
  return (
    <div className="p-4">
      <Button variant="primary" onClick={() => setOpen(true)}>
        Open dialog
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Discard this match?"
        actions={
          <>
            <Button variant="quiet" onClick={() => setOpen(false)}>
              Keep scoring
            </Button>
            <Button variant="primary" onClick={() => setOpen(false)}>
              Discard
            </Button>
          </>
        }
      >
        The score of this match will be lost and cannot be restored.
      </Dialog>
    </div>
  );
}

function PopoverDemo() {
  return (
    <div className="p-4">
      <Button id="rating-info" variant="secondary">
        What is the rating?
      </Button>
      <Popover anchorId="rating-info" label="About the rating">
        <p className="max-w-64 text-body">
          The rating changes after every confirmed match; a win against a stronger player moves it
          more.
        </p>
      </Popover>
    </div>
  );
}

const story = (id: string, title: string, render: () => ReactNode): Story => ({
  id: `overlays/${id}`,
  title,
  group: 'Overlays',
  surface: 'page',
  render,
});

export const overlaysStories: Story[] = [
  story('sheet-short', 'Sheet with short content', () => <SheetDemo long={false} filler={false} />),
  story('sheet-long', 'Sheet with long content over a long page', () => <SheetDemo long filler />),
  story('dialog', 'Dialog with two actions', () => <DialogDemo />),
  story('popover', 'Popover on an anchor', () => <PopoverDemo />),
];
