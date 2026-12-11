import type { ReactNode } from 'react';
import type { Story } from '../../model/types';

/** A story on the table surface. */
export const tableStory = (id: string, title: string, render: () => ReactNode): Story => ({
  id,
  title,
  surface: 'table',
  render,
});
