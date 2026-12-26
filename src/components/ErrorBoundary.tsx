import { Component, ErrorInfo, ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Driftline ErrorBoundary caught:', error, info);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  override render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        role="alert"
        className="flex h-screen w-screen flex-col items-center justify-center bg-[#14171c] px-6 text-center text-[#f4efe4]"
      >
        <h1 className="font-display text-4xl tracking-tight text-white">Driftline paused</h1>
        <p className="mt-3 max-w-md text-sm text-white/75">{this.state.message}</p>
        <button
          type="button"
          onClick={this.handleReload}
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#e8a45c] px-6 py-2.5 text-sm font-medium text-[#1b140d] hover:bg-[#f2b570] cursor-pointer"
        >
          <RotateCcw className="h-4 w-4" />
          Reload drive
        </button>
      </div>
    );
  }
}
