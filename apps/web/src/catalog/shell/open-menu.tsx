import { useId } from 'react';
import { Button, Popover } from '../../shared/ui';
import { VIEWPORTS } from '../viewports';
import { LINK, storyHref } from './links';

/**
 * "Open" and a native popover menu: the story alone (`?story=<id>`), then in each viewport preset frame.
 * `name` (the story title) completes the button's accessible name, since a page has one menu per story.
 */
export function OpenMenu({ storyId, name }: { storyId: string; name: string }) {
  const buttonId = useId();
  const label = `Open ${name}`;
  return (
    <>
      <Button id={buttonId} variant="secondary" aria-label={label}>
        Open <span aria-hidden="true">▾</span>
      </Button>
      <Popover anchorId={buttonId} label={label}>
        <ul className="flex flex-col">
          <li>
            <a className={`${LINK} w-full px-2 font-semibold`} href={storyHref(storyId)}>
              Alone
            </a>
          </li>
          {VIEWPORTS.map((v) => (
            <li key={v.name}>
              <a className={`${LINK} w-full px-2`} href={storyHref(storyId, v.name)}>
                {`${v.name} ${v.width} × ${v.height}`}
              </a>
            </li>
          ))}
        </ul>
      </Popover>
    </>
  );
}
