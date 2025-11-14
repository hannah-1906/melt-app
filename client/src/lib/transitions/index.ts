import { flushSync } from 'react-dom';

/**
 * Check if View Transitions API is supported
 */
export function supportsViewTransitions(): boolean {
  return typeof document !== 'undefined' && 'startViewTransition' in document;
}

/**
 * Execute a state update with view transition
 * @param callback - Function that updates the state
 */
export function withViewTransition(callback: () => void): void {
  if (!supportsViewTransitions()) {
    callback();
    return;
  }

  document.startViewTransition(() => {
    flushSync(() => {
      callback();
    });
  });
}

/**
 * Navigate with view transition
 * @param navigate - The navigate function from wouter
 * @param path - The path to navigate to
 */
export function navigateWithTransition(
  navigate: (path: string) => void,
  path: string
): void {
  withViewTransition(() => {
    navigate(path);
  });
}

/**
 * Type for transition direction
 */
export type TransitionDirection = 'forward' | 'back' | 'none';

/**
 * Add transition type attribute to the document element
 * This allows CSS to style transitions differently based on direction
 */
export function setTransitionType(type: TransitionDirection): void {
  if (typeof document === 'undefined') return;
  
  document.documentElement.setAttribute('data-transition-type', type);
}

/**
 * Clear transition type attribute
 */
export function clearTransitionType(): void {
  if (typeof document === 'undefined') return;
  
  document.documentElement.removeAttribute('data-transition-type');
}
