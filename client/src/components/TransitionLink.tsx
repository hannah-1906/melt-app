import { Link, useLocation } from 'wouter';
import { ReactNode, MouseEvent } from 'react';
import { navigateWithTransition, setTransitionType, clearTransitionType, type TransitionDirection } from '@/lib/transitions';

interface TransitionLinkProps {
  href: string;
  children: ReactNode;
  className?: string;
  'data-testid'?: string;
  direction?: TransitionDirection;
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
}

/**
 * A Link component that uses View Transitions API for smooth navigation
 * Falls back to regular navigation if View Transitions aren't supported
 */
export function TransitionLink({ 
  href, 
  children, 
  className,
  'data-testid': dataTestId,
  direction = 'forward',
  onClick,
  ...props 
}: TransitionLinkProps) {
  const [, setLocation] = useLocation();

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    // Allow external onClick handler to run first
    if (onClick) {
      onClick(e);
    }

    // Don't intercept modified clicks (cmd+click, etc.)
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }

    // Don't intercept if default was prevented
    if (e.defaultPrevented) {
      return;
    }

    e.preventDefault();
    
    // Set transition direction for CSS styling
    setTransitionType(direction);
    
    // Navigate with view transition
    navigateWithTransition(setLocation, href);
    
    // Clear transition type after animation
    setTimeout(() => clearTransitionType(), 500);
  };

  return (
    <Link 
      href={href} 
      onClick={handleClick}
      className={className}
      data-testid={dataTestId}
      {...props}
    >
      {children}
    </Link>
  );
}
