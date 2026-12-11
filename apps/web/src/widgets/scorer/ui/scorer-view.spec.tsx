import { appError } from '@edgepong/app-core';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ScorerSession } from '../../../features/score-match';
import '../../../shared/i18n';
import { ScorerView } from './scorer-view';

const session = (over: Partial<ScorerSession>): ScorerSession => ({
  view: null,
  pending: null,
  error: null,
  letCalled: false,
  point: vi.fn(),
  undo: vi.fn(),
  referee: vi.fn(),
  applyEdit: vi.fn(),
  confirm: vi.fn(),
  backToScoring: vi.fn(),
  ...over,
});

describe('ScorerView', () => {
  it('a match that cannot be loaded says so, with the code (nothing was being saved)', () => {
    render(
      <ScorerView
        session={session({ error: appError('MATCH_DELETED', { matchId: 'm' }) })}
        names={{ A: 'Ann', B: 'Bob' }}
        onFinished={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The match could not be opened (MATCH_DELETED)',
    );
    expect(screen.queryByText(/not saved/)).toBeNull();
  });
});
