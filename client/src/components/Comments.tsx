import { useState, useEffect, useCallback } from 'react';
import { Send, Info, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { getKeysFromStorage, createCommentEvent, publishToRelays, subscribeToComments, DEFAULT_RELAYS, type NostrEvent } from '@/lib/nostr';
import { nostrStorage } from '@/lib/storage';
import { shouldDisplayContent, getModerationSettings } from '@/lib/contentModeration';
import FilteredContent from '@/components/FilteredContent';
import CommentVoteButtons from '@/components/CommentVoteButtons';
import ProfileDisplay from '@/components/ProfileDisplay';
import * as nip19 from 'nostr-tools/nip19';

interface CommentsProps {
  sightingId: string;
  sightingEventId: string | null;
  onCommentPosted?: () => void; // Callback when comment is successfully posted
}

interface Comment {
  id: string;
  content: string;
  author: string;
  timestamp: Date;
  parentId?: string; // For threading
  replies?: Comment[]; // Nested replies
}

export default function Comments({ sightingId, sightingEventId, onCommentPosted }: CommentsProps) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [isPosting, setIsPosting] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{ id: string; author: string } | null>(null);
  const { toast } = useToast();

  // Helper function to extract parent comment ID from NIP-10 tags
  const extractParentCommentId = useCallback((eTags: string[][], rootEventId: string): string | undefined => {
    if (eTags.length === 0) return undefined;
    
    console.log('[Comments] Extracting parent from tags:', eTags, 'root:', rootEventId);
    
    // Try marked tags first (NIP-10 preferred)
    const rootTag = eTags.find(tag => tag[3] === 'root');
    const replyTag = eTags.find(tag => tag[3] === 'reply');
    
    if (rootTag || replyTag) {
      // Marked tags present
      console.log('[Comments] Found marked tags - root:', rootTag?.[1], 'reply:', replyTag?.[1]);
      
      // If there's a reply tag and it's not the root sighting, that's the parent comment
      if (replyTag && replyTag[1] !== rootEventId) {
        console.log('[Comments] Parent from reply marker:', replyTag[1]);
        return replyTag[1];
      }
      
      // If reply tag is the root sighting, this is a top-level comment
      if (replyTag && replyTag[1] === rootEventId) {
        console.log('[Comments] Top-level comment (reply to sighting)');
        return undefined;
      }
      
      // No valid reply tag found
      return undefined;
    }
    
    // Fallback to positional tags (deprecated but common)
    console.log('[Comments] No markers, using positional logic');
    
    if (eTags.length === 1) {
      // Single e tag - if it's not the root sighting, it's an orphaned comment
      if (eTags[0][1] !== rootEventId) {
        console.log('[Comments] Orphaned comment, treating as top-level');
        return undefined;
      }
      // It's the root sighting, so this is a top-level comment
      console.log('[Comments] Single tag is root sighting, top-level comment');
      return undefined;
    }
    
    // Multiple e tags - first is root, last is reply
    const firstTag = eTags[0][1];
    const lastTag = eTags[eTags.length - 1][1];
    
    console.log('[Comments] Positional - first:', firstTag, 'last:', lastTag);
    
    // If last tag is the root sighting, this is a top-level comment
    if (lastTag === rootEventId) {
      console.log('[Comments] Last tag is root sighting, top-level comment');
      return undefined;
    }
    
    // If last tag is different from root sighting and first tag, it's a reply to a comment
    if (lastTag !== firstTag && lastTag !== rootEventId) {
      console.log('[Comments] Parent from positional last tag:', lastTag);
      return lastTag;
    }
    
    console.log('[Comments] No parent found, treating as top-level');
    return undefined;
  }, []);

  // Helper function to build comment tree from flat list
  const buildCommentTree = useCallback((flatComments: Comment[]): Comment[] => {
    const commentMap = new Map<string, Comment>();
    const rootComments: Comment[] = [];
    
    // First pass: create map of all comments
    flatComments.forEach(comment => {
      commentMap.set(comment.id, { ...comment, replies: [] });
    });
    
    // Second pass: build tree structure
    flatComments.forEach(comment => {
      const commentWithReplies = commentMap.get(comment.id)!;
      
      if (comment.parentId) {
        // This is a reply, add it to parent's replies
        const parent = commentMap.get(comment.parentId);
        if (parent) {
          parent.replies = parent.replies || [];
          parent.replies.push(commentWithReplies);
        } else {
          // Parent not found, treat as root comment
          rootComments.push(commentWithReplies);
        }
      } else {
        // This is a root comment
        rootComments.push(commentWithReplies);
      }
    });
    
    // Sort root comments and replies by timestamp
    const sortByTimestamp = (a: Comment, b: Comment) => a.timestamp.getTime() - b.timestamp.getTime();
    rootComments.sort(sortByTimestamp);
    rootComments.forEach(comment => {
      if (comment.replies) {
        comment.replies.sort(sortByTimestamp);
      }
    });
    
    return rootComments;
  }, []);

  // Load comments from cache on mount
  useEffect(() => {
    const loadCachedComments = async () => {
      if (!sightingEventId) return;
      
      console.log('[Comments] Loading cached comments for:', sightingEventId);
      const cached = await nostrStorage.getCommentsForEvent(sightingEventId);
      
      const loadedComments = cached.map(c => {
        // Extract parent comment ID from e tags (NIP-10)
        const eTags = c.tags?.filter((tag: string[]) => tag[0] === 'e') || [];
        let parentId: string | undefined;
        
        if (eTags.length > 0) {
          parentId = extractParentCommentId(eTags, sightingEventId);
          console.log('[Comments] Loaded comment:', c.id.slice(0, 8), 'parent:', parentId?.slice(0, 8) || 'none (top-level)');
        } else {
          console.log('[Comments] ⚠️ Comment has no tags (old cache?):', c.id.slice(0, 8), '- treating as top-level');
        }
        
        return {
          id: c.id,
          content: c.content,
          author: c.pubkey,
          timestamp: new Date(c.timestamp * 1000),
          parentId,
        };
      });
      
      const tree = buildCommentTree(loadedComments);
      setComments(tree);
      console.log('[Comments] Loaded', loadedComments.length, 'cached comments');
    };
    
    loadCachedComments();
  }, [sightingEventId, buildCommentTree, extractParentCommentId]);

  // Subscribe to comments for this sighting
  useEffect(() => {
    if (!sightingEventId) return;

    console.log('[Comments] Subscribing to comments for:', sightingEventId);
    
    const seenComments = new Set<string>();
    
    const unsubscribe = subscribeToComments(
      DEFAULT_RELAYS,
      sightingEventId,
      async (event: NostrEvent) => {
        // Prevent duplicate processing
        if (seenComments.has(event.id)) return;
        seenComments.add(event.id);

        console.log('[Comments] Received comment:', event.id);

        // Save to IndexedDB
        try {
          await nostrStorage.saveComment(event);
          console.log('[Comments] ✅ Saved comment to cache:', event.id);
        } catch (error) {
          console.error('[Comments] Error saving comment to cache:', error);
        }

        const comment: Comment = {
          id: event.id,
          content: event.content,
          author: event.pubkey,
          timestamp: new Date(event.created_at * 1000),
          parentId: (() => {
            // Extract parent comment ID from e tags (NIP-10)
            const eTags = event.tags?.filter((tag: string[]) => tag[0] === 'e') || [];
            return extractParentCommentId(eTags, sightingEventId);
          })(),
        };

        setComments(prev => {
          const allComments = [...prev];
          
          // Flatten tree to array
          const flatComments: Comment[] = [];
          const flatten = (comments: Comment[]) => {
            comments.forEach(c => {
              flatComments.push(c);
              if (c.replies) flatten(c.replies);
            });
          };
          flatten(allComments);
          
          // Check if exists
          const exists = flatComments.some(c => c.id === event.id);
          if (exists) return prev;
          
          // Add new comment and rebuild tree
          flatComments.push(comment);
          return buildCommentTree(flatComments);
        });
      },
      () => {
        console.log('[Comments] End of stored comments');
      }
    );

    return () => {
      console.log('[Comments] Cleaning up comments subscription');
      unsubscribe();
    };
  }, [sightingEventId, buildCommentTree, extractParentCommentId]);

  // Recursive component to render a comment and its replies
  const CommentItem = ({ comment, depth = 0 }: { comment: Comment; depth?: number }) => {
    const settings = getModerationSettings();
    const contentModeration = shouldDisplayContent(comment.content, settings);
    const maxDepth = 5; // Limit nesting depth
    const isNested = depth > 0;
    
    return (
      <div className={isNested ? 'ml-6 mt-2 border-l-2 border-muted pl-3' : ''}>
        <div className="bg-muted/50 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between">
            <ProfileDisplay pubkey={comment.author} size="sm" />
            <span className="text-xs text-muted-foreground">
              {new Date(comment.timestamp).toLocaleString()}
            </span>
          </div>
          {contentModeration.display ? (
            contentModeration.filtered ? (
              <FilteredContent
                originalContent={comment.content}
                filteredContent={contentModeration.filtered}
                allowReveal={settings.allowClickToReveal}
              />
            ) : (
              <p className="text-sm">{comment.content}</p>
            )
          ) : (
            <FilteredContent
              originalContent={comment.content}
              reason={contentModeration.reason}
              allowReveal={settings.allowClickToReveal}
            />
          )}
          <div className="flex items-center gap-2">
            <CommentVoteButtons 
              commentId={comment.id}
              commentAuthor={comment.author}
            />
            {depth < maxDepth && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs gap-1"
                onClick={() => setReplyingTo({ id: comment.id, author: comment.author })}
              >
                <MessageCircle className="h-3 w-3" />
                Reply
              </Button>
            )}
          </div>
        </div>
        
        {/* Render nested replies */}
        {comment.replies && comment.replies.length > 0 && (
          <div className="space-y-2 mt-2">
            {comment.replies.map(reply => (
              <CommentItem key={reply.id} comment={reply} depth={depth + 1} />
            ))}
          </div>
        )}
      </div>
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!newComment.trim()) return;

    const userKeys = getKeysFromStorage();
    if (!userKeys) {
      toast({
        title: 'Identity required',
        description: 'Please set up your profile in the Profile section first.',
        variant: 'destructive',
      });
      return;
    }

    if (!sightingEventId) {
      toast({
        title: 'Cannot comment',
        description: 'This sighting is not from NOSTR.',
        variant: 'destructive',
      });
      return;
    }

    setIsPosting(true);

    try {
      // Create comment event with optional reply information
      const event = createCommentEvent(
        userKeys.privateKey,
        sightingEventId,
        newComment,
        replyingTo?.id,
        replyingTo?.author
      );

      // Publish to NOSTR relays
      await publishToRelays(event, DEFAULT_RELAYS);

      // Save to cache immediately (don't wait for subscription)
      try {
        await nostrStorage.saveComment(event);
        console.log('[Comments] ✅ Saved own comment to cache:', event.id);
      } catch (error) {
        console.error('[Comments] Error saving own comment to cache:', error);
      }

      // Clear input and reply state
      setNewComment('');
      setReplyingTo(null);

      toast({
        title: 'Comment posted',
        description: 'Your comment has been published to NOSTR.',
      });

      // Trigger refresh callback after a short delay to allow relay propagation
      setTimeout(() => {
        onCommentPosted?.();
      }, 500);
    } catch (error) {
      console.error('[Comments] Error posting comment:', error);
      toast({
        title: 'Failed to post comment',
        description: error instanceof Error ? error.message : 'Unknown error occurred',
        variant: 'destructive',
      });
    } finally {
      setIsPosting(false);
    }
  };

  // Helper to count total comments including replies
  const countAllComments = (comments: Comment[]): number => {
    let count = 0;
    comments.forEach(comment => {
      count++;
      if (comment.replies) {
        count += countAllComments(comment.replies);
      }
    });
    return count;
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <h4 className="text-sm font-medium">Comments ({countAllComments(comments)})</h4>
        <Dialog>
          <DialogTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 w-6 p-0 hover:bg-muted"
            >
              <Info className="h-4 w-4 text-muted-foreground hover:text-foreground transition-colors" />
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Content Moderation Notice</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-lg p-3">
                <p className="font-semibold text-amber-900 dark:text-amber-300 mb-1">⚠️ Display in Melt App</p>
                <p className="text-amber-800 dark:text-amber-400 text-xs">
                  Content deemed to be spam, abusive, or containing offensive language may be filtered or hidden 
                  <strong> within the Melt app only</strong> for a better user experience. This does not affect 
                  your ability to post or comment, but if the content is deemed to be abusive, it will not show in the app.
                </p>
              </div>
              
            </div>
          </DialogContent>
        </Dialog>
      </div>
      
      {/* Comment List */}
      <div className="space-y-3">
        {comments.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-4">
            No comments yet. Be the first to comment!
          </p>
        ) : (
          comments.map((comment) => (
            <CommentItem key={comment.id} comment={comment} depth={0} />
          ))
        )}
      </div>

      {/* Comment Form */}
      <form onSubmit={handleSubmit} className="space-y-2">
        {replyingTo && (
          <div className="flex items-center justify-between bg-muted/30 rounded px-3 py-2 text-sm">
            <span className="text-muted-foreground">
              Replying to <ProfileDisplay pubkey={replyingTo.author} size="sm" />
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setReplyingTo(null)}
              className="h-6 text-xs"
            >
              Cancel
            </Button>
          </div>
        )}
        <Textarea
          placeholder="Write a comment..."
          value={newComment}
          onChange={(e) => setNewComment(e.target.value)}
          rows={2}
          className="text-sm"
        />
        <div className="flex justify-end">
          <Button
            type="submit"
            size="sm"
            disabled={!newComment.trim() || isPosting}
            className="gap-1"
          >
            <Send className="h-3.5 w-3.5" />
            {isPosting ? 'Posting...' : 'Comment'}
          </Button>
        </div>
      </form>
    </div>
  );
}
