import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Top-level error boundary preventing uncaught React render errors from
 * unmounting the entire application into a blank screen.
 */
export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('[Cadence ErrorBoundary]', error, info.componentStack);
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--cadence-bg)] px-4 py-12 text-[var(--cadence-text)]">
          <div
            role="alert"
            className="glass-panel w-full max-w-md space-y-4 rounded-3xl border border-[var(--cadence-error-border)] p-6 text-center shadow-[var(--cadence-shadow-elevated)]"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--cadence-error-bg)] text-[var(--cadence-error)]">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-display text-xl font-bold">Something went wrong</h1>
            <p className="text-xs leading-relaxed text-[var(--cadence-text-secondary)]">
              {this.state.message}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-pink-500 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Try Again
              </button>
              <a
                href="/"
                className="inline-flex items-center gap-2 rounded-full border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] px-4 py-2 text-xs font-semibold text-[var(--cadence-text)] hover:bg-[var(--cadence-surface-muted)]"
              >
                <Home className="h-3.5 w-3.5" aria-hidden="true" />
                Return Home
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
