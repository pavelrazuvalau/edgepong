import { Component, Fragment, type ReactNode } from 'react';
import { i18n } from '../i18n';
import { InlineError } from './inline-error';
import type { Surface } from './surface';

export type ErrorBoundaryProps = {
  children: ReactNode;
  surface?: Surface;
};

type State = {
  /** What was thrown; `null` while the children render. */
  readonly failed: { readonly thrown: unknown } | null;
  /** Grows with each "Try again": the children are keyed on it, so they mount afresh. */
  readonly attempt: number;
};

/** A storage failure of the app core (`StorageError`, 07 error catalog): a code starting with `STORAGE_`. */
function storageCode(thrown: unknown): string | null {
  if (!(thrown instanceof Error) || !('code' in thrown)) return null;
  const { code } = thrown;
  return typeof code === 'string' && code.startsWith('STORAGE_') ? code : null;
}

function describe(thrown: unknown): string {
  const code = storageCode(thrown);
  if (code !== null) return i18n.t('errorBoundary.storage', { code });
  const message = thrown instanceof Error ? thrown.message : String(thrown);
  return i18n.t('errorBoundary.other', { message });
}

/**
 * Where a render throws (a session's storage failure, a bug), shows the error in words instead of an empty page:
 * a storage failure with its code, anything else with its message, and "Try again", which mounts the children
 * afresh. React reports each caught error itself (`onCaughtError`, console by default); the boundary adds no
 * second report. A class component: React has no hook for catching render errors.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, State> {
  override state: State = { failed: null, attempt: 0 };

  static getDerivedStateFromError(thrown: unknown): Partial<State> {
    return { failed: { thrown } };
  }

  private readonly retry = () => {
    this.setState((s) => ({ failed: null, attempt: s.attempt + 1 }));
  };

  override render() {
    const { failed, attempt } = this.state;
    if (failed !== null) {
      return (
        <InlineError
          message={describe(failed.thrown)}
          onRetry={this.retry}
          surface={this.props.surface ?? 'page'}
        />
      );
    }
    return <Fragment key={attempt}>{this.props.children}</Fragment>;
  }
}
