import { Component, ErrorInfo, ReactNode } from 'react';

interface SceneErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  label?: string;
}

interface SceneErrorBoundaryState {
  hasError: boolean;
}

/**
 * Isolates optional 3D subtrees (character models, enemies, VFX) so a missing
 * or slow asset never blanks out the terrain and sky canvas.
 */
export class SceneErrorBoundary extends Component<
  SceneErrorBoundaryProps,
  SceneErrorBoundaryState
> {
  public state: SceneErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): SceneErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[SceneErrorBoundary]', this.props.label ?? '3D Subtree', error, info);
  }

  public componentDidUpdate(prevProps: SceneErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.children !== this.props.children) {
      this.setState({ hasError: false });
    }
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}
