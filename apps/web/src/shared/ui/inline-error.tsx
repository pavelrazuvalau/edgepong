import { useTranslation } from 'react-i18next';
import '../i18n';
import { Button } from './button';
import type { Surface } from './surface';

export type InlineErrorProps = {
  message: string;
  /** Shows a "Try again" button. */
  onRetry?: (() => void) | undefined;
  surface?: Surface;
};

/** An error shown where the content would be, announced to assistive technology. */
export function InlineError({ message, onRetry, surface = 'page' }: InlineErrorProps) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="font-text flex flex-col items-center gap-3 px-4 py-8 text-center break-words"
    >
      <p className="text-lead max-w-full font-semibold">{message}</p>
      {onRetry ? (
        <Button variant="secondary" surface={surface} onClick={onRetry}>
          {t('structure.list.retry')}
        </Button>
      ) : null}
    </div>
  );
}
