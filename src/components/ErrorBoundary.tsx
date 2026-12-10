import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMessage = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(displayMessage) as {
        error?: string;
        operationType?: string;
      };
      if (parsed?.error) {
        displayMessage = parsed.error.includes('Quota exceeded')
          ? 'Daily Firestore free-tier quota exceeded. Quota resets tomorrow.'
          : parsed.error;
      }
    } catch {
      // Keep plain error message
    }
    return { hasError: true, message: displayMessage };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Bhavesh AI ErrorBoundary caught:', error, info);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[100dvh] w-full items-center justify-center bg-[#02081f] px-4 text-white">
          <div className="neon-box-glow w-full max-w-md rounded-3xl border border-cyan-300/60 bg-gradient-to-b from-[#071f5c]/95 to-[#020b28]/98 p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/50 bg-amber-500/20 text-amber-200">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="font-display mt-4 text-lg font-bold text-white">
              Something went wrong
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-sky-100/80">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-cyan-300/60 bg-cyan-500/25 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-cyan-500/40"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Retry</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
