import type { CatalogItem } from '../../model/types';
import { MotionTokens } from './motion-tokens';

export const item: CatalogItem = {
  title: 'Motion',
  description: 'Durations and easings; reduced motion jumps to the final frame.',
  order: 4,
  stories: [
    { id: 'foundations/motion', title: 'Motion', surface: 'page', render: () => <MotionTokens /> },
  ],
};
