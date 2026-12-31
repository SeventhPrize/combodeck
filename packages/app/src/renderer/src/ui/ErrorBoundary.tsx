/**
 * Keeps one part of the window (the ribbon, the slide list, the slide, the panel) from taking the
 * rest down when it hits an error while drawing: that part shows a short message and a button to
 * try again, and everything else keeps working. The error is logged for debugging.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  /** What this part is called in the message ("ribbon", "slide list"). */
  name: string;
  /** The grid area the part fills, so the message takes its place. */
  area: string;
  children: ReactNode;
}

export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`ComboDeck: the ${this.props.name} hit an error`, error, info.componentStack);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="error-boundary" style={{ gridArea: this.props.area }} role="alert">
        <span>
          The {this.props.name} hit an error: {error.message.split('\n')[0]}
        </span>
        <button type="button" onClick={() => this.setState({ error: null })}>
          Try Again
        </button>
      </div>
    );
  }
}
