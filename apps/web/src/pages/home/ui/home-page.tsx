import { useTranslation } from 'react-i18next';
import { useServerHealth } from '../../../entities/server-health';
import { APP_VERSION } from '../../../shared/config';

export function HomePage() {
  const { t } = useTranslation();
  const health = useServerHealth();

  let status: string;
  if (health.isPending) status = t('home.server.checking');
  else if (health.isError) status = t('home.server.unreachable');
  else status = t('home.server.ok', { version: health.data.version });

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 p-6">
      <h1 className="text-3xl font-bold">{t('home.title')}</h1>
      <p className="text-sm text-neutral-500">{t('home.version', { version: APP_VERSION })}</p>
      <p role="status">{status}</p>
    </main>
  );
}
