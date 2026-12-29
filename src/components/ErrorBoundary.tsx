import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Kushim ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAFAF8] text-[#141619] flex items-center justify-center p-8">
          <div className="max-w-xl w-full bg-white border border-[#E4E2DC] p-8">
            <p className="text-xs font-mono text-[#B91C1C] mb-2">RUNTIME EXCEPTION</p>
            <h1 className="font-serif text-2xl font-medium mb-3">
              Verification workspace encountered an interruption
            </h1>
            <p className="text-sm text-[#5C626B] mb-6 leading-relaxed break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.reload();
              }}
              className="px-4 py-2 text-sm font-medium bg-[#1B3B6F] text-white hover:bg-[#132C54] transition-colors cursor-pointer"
            >
              Reload Ledger Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
