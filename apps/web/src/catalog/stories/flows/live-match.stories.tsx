import type { CatalogItem } from '../../model/types';
import { flowStory } from './flow-story';

export const item: CatalogItem = {
  title: 'Live match',
  description: 'Settings, toss, scorer and summary over the in-memory core.',
  order: 1,
  stories: [
    flowStory(
      'live-match',
      'Live match: settings → toss → scorer → summary (in-memory core)',
      (p) => p.igor,
    ),
  ],
};
