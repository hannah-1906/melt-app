import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Info, ExternalLink } from 'lucide-react';

interface NewsArticleFormProps {
  onSubmit: (data: {
    url: string;
    comment?: string;
  }) => Promise<void>;
  onCancel: () => void;
}

export default function NewsArticleForm({ onSubmit, onCancel }: NewsArticleFormProps) {
  const [url, setUrl] = useState('');
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [urlError, setUrlError] = useState('');

  const validateUrl = (urlString: string): boolean => {
    try {
      const urlObj = new URL(urlString);
      return urlObj.protocol === 'http:' || urlObj.protocol === 'https:';
    } catch {
      return false;
    }
  };

  const handleUrlChange = (value: string) => {
    setUrl(value);
    if (value && !validateUrl(value)) {
      setUrlError('Please enter a valid URL (must start with http:// or https://)');
    } else {
      setUrlError('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!url.trim()) {
      setUrlError('Please enter a news article URL');
      return;
    }

    if (!validateUrl(url.trim())) {
      setUrlError('Please enter a valid URL');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit({
        url: url.trim(),
        comment: comment.trim() || undefined,
      });
    } catch (error) {
      console.error('[NewsArticleForm] Error submitting:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Card className="p-3 bg-blue-50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900">
        <div className="flex gap-2 text-sm text-blue-900 dark:text-blue-300">
          <Info className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <p>
            Share a news article link with the community.
          </p>
        </div>
      </Card>

      <div className="space-y-2">
        <Label htmlFor="url">News Article URL *</Label>
        <div className="relative">
          <Input
            id="url"
            type="url"
            placeholder="https://example.com/article"
            value={url}
            onChange={(e) => handleUrlChange(e.target.value)}
            className={urlError ? 'border-red-500' : ''}
            required
          />
          {url && validateUrl(url) && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-primary"
              onClick={(e) => e.stopPropagation()}
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          )}
        </div>
        {urlError && (
          <p className="text-sm text-red-500">{urlError}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="comment">Your Comment (optional)</Label>
        <Textarea
          id="comment"
          placeholder="Add your thoughts about this article..."
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={4}
          className="resize-none"
        />
        <p className="text-xs text-muted-foreground">
          Share your perspective or why you think this article is important.
        </p>
      </div>

      <div className="flex gap-2 justify-end pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button 
          type="submit" 
          disabled={!url.trim() || !!urlError || isSubmitting}
        >
          {isSubmitting ? 'Posting...' : 'Post Article'}
        </Button>
      </div>
    </form>
  );
}
