import { StorageError } from '@edgepong/app-core';
import '../../../shared/i18n';
import { ErrorBoundary } from '../../../shared/ui';
import type { CatalogItem, Story } from '../../model/types';

/** Throws during render, as a scorer session does when the device's storage fails. */
function Thrower({ thrown }: { thrown: unknown }): never {
  throw thrown;
}

const story = (id: string, title: string, surface: Story['surface'], thrown: unknown): Story => ({
  id: `structure/${id}`,
  title,
  surface,
  render: () => (
    <ErrorBoundary surface={surface}>
      <Thrower thrown={thrown} />
    </ErrorBoundary>
  ),
});

export const item: CatalogItem = {
  title: 'Error boundary',
  description:
    'What a screen shows when its render throws: a storage failure with its code, any other error with its message, and Try again. React logs each caught error to the console.',
  stories: [
    story(
      'error-boundary-storage',
      'Error boundary: storage failure (table)',
      'table',
      new StorageError('STORAGE_UNAVAILABLE', { reason: 'closed' }),
    ),
    story(
      'error-boundary-other',
      'Error boundary: any other error (page)',
      'page',
      new Error('match 0190 is not at its start'),
    ),
  ],
};
