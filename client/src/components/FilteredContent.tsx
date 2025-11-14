import { useState } from 'react';
import { EyeOff, Eye, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface FilteredContentProps {
  originalContent: string;
  filteredContent?: string;
  reason?: string;
  allowReveal?: boolean;
  className?: string;
}

export default function FilteredContent({
  originalContent,
  filteredContent,
  reason,
  allowReveal = true,
  className,
}: FilteredContentProps) {
  const [revealed, setRevealed] = useState(false);

  if (revealed) {
    return (
      <div className={className}>
        <div className="flex items-start gap-2 mb-2 text-xs text-amber-600 dark:text-amber-500">
          <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
          <span>Content may contain inappropriate language</span>
        </div>
        <p className="text-sm">{originalContent}</p>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setRevealed(false)}
          className="mt-2 gap-1 h-7 text-xs"
        >
          <EyeOff className="h-3 w-3" />
          Hide
        </Button>
      </div>
    );
  }

  if (filteredContent) {
    // Show filtered version (profanity replaced with asterisks)
    return (
      <div className={className}>
        <p className="text-sm">{filteredContent}</p>
        {allowReveal && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setRevealed(true)}
            className="mt-2 gap-1 h-7 text-xs text-muted-foreground"
          >
            <Eye className="h-3 w-3" />
            Show original
          </Button>
        )}
      </div>
    );
  }

  // Completely hidden content
  return (
    <div className={cn('bg-muted/50 rounded-lg p-4 text-center space-y-2', className)}>
      <div className="flex items-center justify-center gap-2 text-muted-foreground">
        <EyeOff className="h-4 w-4" />
        <span className="text-sm font-medium">Content Hidden</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {reason || 'This content has been filtered due to inappropriate language'}
      </p>
      {allowReveal && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setRevealed(true)}
          className="gap-1"
        >
          <Eye className="h-3.5 w-3.5" />
          Reveal content
        </Button>
      )}
    </div>
  );
}
