import '../../../shared/i18n';
import { Court, GameEndOverlay } from '../../../shared/ui';
import { Frame } from './court-frame';
import { CYRILLIC, NAME_45, side } from './sides';
import { tableStory } from './table-story';
import type { CatalogItem } from '../../model/types';

export const item: CatalogItem = {
  title: 'Game end overlay',
  description: 'The game-end card over the court, with a long Cyrillic title.',
  order: 4,
  stories: [
    tableStory('game-end-overlay/default', 'Game end over the court', () => (
      <Frame>
        <div className="relative flex min-h-0 min-w-0 flex-1">
          <Court left={side('Anna', 11, 1)} right={side('Boris', 8, 0)} server={null} swapKey={0} />
          <GameEndOverlay
            title="Game to Anna"
            detail="11 : 8 · games 1 : 0"
            actionLabel="Next game"
            onAction={() => undefined}
          />
        </div>
      </Frame>
    )),
    tableStory('game-end-overlay/long', 'Game end with a long Cyrillic title', () => (
      <Frame>
        <div className="relative flex min-h-0 min-w-0 flex-1">
          <Court
            left={side(CYRILLIC, 11, 2)}
            right={side(NAME_45, 9, 1)}
            server={null}
            swapKey={0}
          />
          <GameEndOverlay
            title={`Game: ${CYRILLIC}`}
            detail="11 : 9 · games 2 : 1"
            actionLabel="Next game"
            onAction={() => undefined}
          />
        </div>
      </Frame>
    )),
  ],
};
