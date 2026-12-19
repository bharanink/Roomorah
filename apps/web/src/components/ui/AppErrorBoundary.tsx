import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useLocale } from '../../contexts/LocaleContext';
import { Button, buttonClassName } from './Button';

interface InnerProps {
  children: ReactNode;
  title: string;
  description: string;
  reloadLabel: string;
  homeLabel: string;
  homeHref: string;
  onReset?: () => void;
}

interface InnerState {
  hasError: boolean;
}

class InnerErrorBoundary extends Component<InnerProps, InnerState> {
  override state: InnerState = { hasError: false };

  static getDerivedStateFromError(): InnerState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('Roomorah UI boundary captured error:', error, info.componentStack);
    }
  }

  private handleReset = (): void => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        data-testid="app-error-boundary"
        className="mx-auto my-8 flex max-w-lg flex-col items-center justify-center rounded-2xl border border-red-300/70 bg-[var(--status-error-bg)] px-6 py-10 text-center dark:border-red-800/60"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-300">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-ink-primary">{this.props.title}</h2>
        <p className="mt-2 text-sm text-ink-secondary">{this.props.description}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button type="button" variant="primary" size="sm" onClick={this.handleReset}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{this.props.reloadLabel}</span>
          </Button>
          <a
            href={this.props.homeHref}
            className={buttonClassName({ variant: 'outline', size: 'sm' })}
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>{this.props.homeLabel}</span>
          </a>
        </div>
      </div>
    );
  }
}

export function AppErrorBoundary({
  children,
  homeHref,
  onReset,
}: {
  children: ReactNode;
  homeHref?: string;
  onReset?: () => void;
}) {
  const { t, localizedPath } = useLocale();

  return (
    <InnerErrorBoundary
      title={t('errorBoundary.title')}
      description={t('errorBoundary.description')}
      reloadLabel={t('errorBoundary.reload')}
      homeLabel={t('errorBoundary.goDashboard')}
      homeHref={homeHref ?? localizedPath('/app')}
      onReset={onReset}
    >
      {children}
    </InnerErrorBoundary>
  );
}
