import { useState, useEffect, useMemo } from 'react';
import { AlertTriangle, ShieldAlert, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { moderateText, type TextModerationResult } from '@/lib/textModeration';

interface ModeratedTextProps {
  content: string;
  className?: string;
  context?: {
    category?: string;
    tags?: string[];
  };
  useML?: boolean;
  onModerationComplete?: (result: TextModerationResult) => void;
}

export default function ModeratedText({
  content,
  className = '',
  context,
  useML = true,
  onModerationComplete,
}: ModeratedTextProps) {
  const [isChecking, setIsChecking] = useState(false); // Start false, show loading only if check takes >100ms
  const [moderationResult, setModerationResult] = useState<TextModerationResult | null>(null);
  const [isRevealed, setIsRevealed] = useState(false);

  // Detect if on mobile device - disable ML for performance
  // Memoize to avoid re-running regex on every render
  const isMobile = useMemo(
    () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent),
    []
  );
  const shouldUseML = useML && !isMobile;

  useEffect(() => {
    let mounted = true;
    let showLoadingTimer: NodeJS.Timeout | null = null;

    const checkContent = async () => {
      const startTime = Date.now();
      
      // Only show loading indicator if check takes longer than 100ms
      // This prevents flash of loading for fast pattern-only checks
      showLoadingTimer = setTimeout(() => {
        if (mounted) {
          setIsChecking(true);
        }
      }, 100);
      
      // Log for debugging
      console.log('[ModeratedText] Starting moderation check', {
        isMobile,
        shouldUseML,
        contentLength: content.length
      });
      
      try {
        const result = await moderateText(content, {
          useML: shouldUseML,
          context,
          mlTimeout: isMobile ? 2000 : 3000, // Shorter timeout on mobile
        });

        const duration = Date.now() - startTime;
        console.log('[ModeratedText] Moderation complete', {
          duration: `${duration}ms`,
          source: result.source,
          isHarmful: result.isHarmful
        });

        if (mounted) {
          // Clear the loading timer since we're done
          if (showLoadingTimer) {
            clearTimeout(showLoadingTimer);
          }
          
          setModerationResult(result);
          // Notify parent immediately - BEFORE setting isChecking to false
          // This allows parent to hide the post before it renders
          if (onModerationComplete) {
            onModerationComplete(result);
          }
          setIsChecking(false);
        }
      } catch (error) {
        console.error('[ModeratedText] Error checking content:', error);
        if (mounted) {
          // Clear the loading timer on error
          if (showLoadingTimer) {
            clearTimeout(showLoadingTimer);
          }
          
          // On error, show content (fail open)
          const fallbackResult = {
            isHarmful: false,
            severity: 'none' as const,
            flags: [],
            source: 'pattern' as const,
          };
          setModerationResult(fallbackResult);
          if (onModerationComplete) {
            onModerationComplete(fallbackResult);
          }
          setIsChecking(false);
        }
      }
    };

    checkContent();

    return () => {
      mounted = false;
      if (showLoadingTimer) {
        clearTimeout(showLoadingTimer);
      }
    };
    // CRITICAL: Only re-run when content or ML setting changes
    // DO NOT include onModerationComplete or context - they cause unnecessary re-checks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, shouldUseML]);

  // Loading state
  if (isChecking) {
    return (
      <div className={`${className} flex items-center gap-2 text-sm text-muted-foreground`}>
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent"></div>
        <span>Checking content...</span>
      </div>
    );
  }

  // No moderation result or not harmful - show content normally
  if (!moderationResult || !moderationResult.isHarmful) {
    return <div className={className}>{content}</div>;
  }

  // Content is harmful - show warning based on severity
  const { severity, flags } = moderationResult;

  // BLOCK tier - Extreme content (red warning)
  if (severity === 'block') {
    return (
      <div className={`${className} relative`}>
        {!isRevealed ? (
          <div className="rounded-lg border-2 border-red-500 bg-red-50 dark:bg-red-950/20 p-4">
            <div className="flex flex-col items-center justify-center text-center gap-3">
              <ShieldAlert className="w-10 h-10 text-red-600 dark:text-red-500" />
              <div>
                <p className="font-semibold text-red-900 dark:text-red-300 mb-1">
                  Extreme Content Hidden
                </p>
                <p className="text-sm text-red-700 dark:text-red-400 mb-1">
                  This content has been flagged for containing harmful material
                </p>
                <p className="text-xs text-red-600 dark:text-red-500">
                  Flags: {flags.join(', ')}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsRevealed(true)}
                className="gap-2 border-red-500 text-red-700 hover:bg-red-100 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <Eye className="w-4 h-4" />
                Show Content (18+)
              </Button>
            </div>
          </div>
        ) : (
          <div className="relative">
            <div className="rounded-lg border-2 border-red-300 bg-red-50/50 dark:bg-red-950/10 p-3 mb-2">
              <div className="flex items-center gap-2 text-red-700 dark:text-red-400 text-xs">
                <ShieldAlert className="w-3 h-3" />
                <span className="font-medium">Warning: Extreme content</span>
              </div>
            </div>
            <div className="whitespace-pre-wrap break-words">{content}</div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsRevealed(false)}
              className="mt-2 gap-2 text-red-700 hover:text-red-800 dark:text-red-400"
            >
              <EyeOff className="w-4 h-4" />
              Hide Content
            </Button>
          </div>
        )}
      </div>
    );
  }

  // WARN tier - Potentially harmful content (yellow warning)
  if (severity === 'warn') {
    return (
      <div className={`${className} relative`}>
        {!isRevealed ? (
          <div className="rounded-lg border-2 border-yellow-500 bg-yellow-50 dark:bg-yellow-950/20 p-4">
            <div className="flex flex-col items-center justify-center text-center gap-3">
              <AlertTriangle className="w-8 h-8 text-yellow-600 dark:text-yellow-500" />
              <div>
                <p className="font-semibold text-yellow-900 dark:text-yellow-300 mb-1">
                  Potentially Sensitive Content
                </p>
                <p className="text-sm text-yellow-700 dark:text-yellow-400 mb-1">
                  This content may contain material some users find objectionable
                </p>
                <p className="text-xs text-yellow-600 dark:text-yellow-500">
                  Flags: {flags.join(', ')}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsRevealed(true)}
                className="gap-2 border-yellow-500 text-yellow-700 hover:bg-yellow-100 dark:text-yellow-400 dark:hover:bg-yellow-950/40"
              >
                <Eye className="w-4 h-4" />
                Show Content
              </Button>
            </div>
          </div>
        ) : (
          <div className="relative">
            <div className="rounded-lg border-2 border-yellow-300 bg-yellow-50/50 dark:bg-yellow-950/10 p-2 mb-2">
              <div className="flex items-center gap-2 text-yellow-700 dark:text-yellow-400 text-xs">
                <AlertTriangle className="w-3 h-3" />
                <span className="font-medium">Sensitive content</span>
              </div>
            </div>
            <div className="whitespace-pre-wrap break-words">{content}</div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsRevealed(false)}
              className="mt-2 gap-2 text-yellow-700 hover:text-yellow-800 dark:text-yellow-400"
            >
              <EyeOff className="w-4 h-4" />
              Hide Content
            </Button>
          </div>
        )}
      </div>
    );
  }

  // Fallback - should not reach here
  return <div className={className}>{content}</div>;
}
