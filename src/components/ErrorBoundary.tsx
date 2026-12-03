import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Unexpected application error.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep diagnostics on-device; no telemetry or remote logging is used.
    console.error('SmartCommute UI error', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 px-6 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-3xl bg-rose-500/10 text-rose-400">
          <AlertTriangle size={26} />
        </span>
        <div>
          <p className="text-lg font-extrabold">Something unexpected happened</p>
          <p className="muted mt-1 max-w-sm text-xs leading-relaxed">
            Your local records are safe. Reload the app to continue; no data was uploaded anywhere.
          </p>
          <p className="muted mt-2 max-w-sm break-words text-[10px]">{this.state.message}</p>
        </div>
        <button className="btn-secondary" onClick={() => window.location.reload()}>
          <RefreshCw size={15} /> Reload app
        </button>
      </div>
    );
  }
}
