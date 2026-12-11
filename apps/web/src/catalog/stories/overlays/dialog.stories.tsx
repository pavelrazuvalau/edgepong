import { useState } from 'react';
import '../../../shared/i18n';
import { Button, Dialog } from '../../../shared/ui';
import type { CatalogItem } from '../../model/types';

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

export const item: CatalogItem = {
  title: 'Dialog',
  description: 'A modal dialog with two actions.',
  stories: [
    {
      id: 'overlays/dialog',
      title: 'Dialog with two actions',
      surface: 'page',
      layout: 'screen',
      render: () => <DialogDemo />,
    },
  ],
};
