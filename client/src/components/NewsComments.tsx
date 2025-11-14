import { useState, useEffect } from 'react';
import { Heart, MessageCircle, Send, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ProfileAvatar } from '@/components/ProfileDisplay';
import { useNostrProfile, getDisplayName } from '@/lib/useNostrProfile';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  getKeysFromStorage,
  createCommentEvent,
  createReactionEvent,
  createDeleteEvent,
  publishToRelays,
  subscribeToComments,
  subscribeToReactions,
  DEFAULT_RELAYS,
  type NostrEvent,
} from '@/lib/nostr';
import { useToast } from '@/hooks/use-toast';
import * as nip19 from 'nostr-tools/nip19';

interface Comment {
  id: string;
  content: string;
  pubkey: string;
  timestamp: number;
  parentId?: string; // For threading
  rootId: string; // The news article event ID
  likes: number;
  likedByMe: boolean;
}

interface NewsCommentsProps {
  articleEventId: string;
  articleAuthor: string;
}

export default function NewsComments({ articleEventId, articleAuthor }: NewsCommentsProps) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [isPosting, setIsPosting] = useState(false);
  const [reactions, setReactions] = useState<Map<string, Set<string>>>(new Map());
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const { toast } = useToast();
  
  const userKeys = getKeysFromStorage();
  const userPubkeyHex = userKeys ? (userKeys.publicKey.startsWith('npub') 
    ? (nip19.decode(userKeys.publicKey).data as string)
    : userKeys.publicKey) : null;

  // Load comments
  useEffect(() => {
    console.log('[NewsComments] Loading comments for article:', articleEventId);
    
    const unsubscribe = subscribeToComments(
      DEFAULT_RELAYS,
      articleEventId,
      (event: NostrEvent) => {
        // Parse comment from event
        const eTags = event.tags.filter(tag => tag[0] === 'e');
        const rootTag = eTags.find(tag => tag[3] === 'root');
        const replyTag = eTags.find(tag => tag[3] === 'reply');
        
        // If there's only one e tag and no explicit markers, it's a direct reply
        const rootId = rootTag ? rootTag[1] : (eTags.length === 1 ? eTags[0][1] : articleEventId);
        const parentId = replyTag ? replyTag[1] : (eTags.length > 1 ? eTags[1][1] : undefined);
        
        const comment: Comment = {
          id: event.id,
          content: event.content,
          pubkey: event.pubkey,
          timestamp: event.created_at,
          parentId,
          rootId,
          likes: 0,
          likedByMe: false,
        };
        
        setComments(prev => {
          // Deduplicate
          if (prev.some(c => c.id === comment.id)) return prev;
          return [...prev, comment];
        });
      },
      () => {
        console.log('[NewsComments] Finished loading comments');
      }
    );

    return () => unsubscribe();
  }, [articleEventId]);

  // Load reactions
  useEffect(() => {
    console.log('[NewsComments] Loading reactions for article and comments');
    
    const unsubscribe = subscribeToReactions(
      DEFAULT_RELAYS,
      articleEventId,
      (event: NostrEvent) => {
        // Find which event this reaction is for
        const eTag = event.tags.find(tag => tag[0] === 'e');
        if (!eTag || !eTag[1]) return;
        
        const targetEventId = eTag[1];
        const reactorPubkey = event.pubkey;
        const reactionType = event.content; // '+' for like, '-' for unlike
        
        setReactions(prev => {
          const newReactions = new Map(prev);
          if (!newReactions.has(targetEventId)) {
            newReactions.set(targetEventId, new Set());
          }
          
          const likers = newReactions.get(targetEventId)!;
          if (reactionType === '+') {
            likers.add(reactorPubkey);
          } else if (reactionType === '-') {
            likers.delete(reactorPubkey);
          }
          
          return newReactions;
        });
      },
      () => {
        console.log('[NewsComments] Finished loading reactions');
      }
    );

    return () => unsubscribe();
  }, [articleEventId]);

  // Update comment like counts based on reactions
  useEffect(() => {
    setComments(prev => prev.map(comment => ({
      ...comment,
      likes: reactions.get(comment.id)?.size || 0,
      likedByMe: userPubkeyHex ? (reactions.get(comment.id)?.has(userPubkeyHex) || false) : false,
    })));
  }, [reactions, userPubkeyHex]);

  const handlePostComment = async () => {
    if (!userKeys || !newComment.trim()) return;
    
    setIsPosting(true);
    try {
      const event = createCommentEvent(
        userKeys.privateKey,
        articleEventId,
        newComment.trim()
      );
      
      await publishToRelays(event, DEFAULT_RELAYS);
      
      setNewComment('');
      toast({
        title: 'Comment posted!',
        description: 'Your comment has been published.',
      });
      
      // Add to local state immediately
      const newCommentObj: Comment = {
        id: event.id,
        content: newComment.trim(),
        pubkey: event.pubkey,
        timestamp: event.created_at,
        rootId: articleEventId,
        likes: 0,
        likedByMe: false,
      };
      setComments(prev => [...prev, newCommentObj]);
    } catch (error) {
      console.error('[NewsComments] Error posting comment:', error);
      toast({
        title: 'Failed to post comment',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsPosting(false);
    }
  };

  const handleReply = async (parentCommentId: string, parentAuthor: string) => {
    const replyText = replyTexts[parentCommentId];
    if (!userKeys || !replyText?.trim()) return;
    
    setIsPosting(true);
    try {
      const event = createCommentEvent(
        userKeys.privateKey,
        articleEventId,
        replyText.trim(),
        parentCommentId,
        parentAuthor
      );
      
      await publishToRelays(event, DEFAULT_RELAYS);
      
      // Clear the reply text for this specific comment
      setReplyTexts(prev => {
        const updated = { ...prev };
        delete updated[parentCommentId];
        return updated;
      });
      setReplyingTo(null);
      toast({
        title: 'Reply posted!',
        description: 'Your reply has been published.',
      });
      
      // Add to local state immediately
      const newReplyObj: Comment = {
        id: event.id,
        content: replyText.trim(),
        pubkey: event.pubkey,
        timestamp: event.created_at,
        parentId: parentCommentId,
        rootId: articleEventId,
        likes: 0,
        likedByMe: false,
      };
      setComments(prev => [...prev, newReplyObj]);
    } catch (error) {
      console.error('[NewsComments] Error posting reply:', error);
      toast({
        title: 'Failed to post reply',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsPosting(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!userKeys) {
      toast({
        title: 'Not authenticated',
        description: 'You need to be logged in to delete comments.',
        variant: 'destructive',
      });
      return;
    }

    try {
      const deleteEvent = createDeleteEvent(userKeys.privateKey, commentId);
      await publishToRelays(deleteEvent, DEFAULT_RELAYS);
      
      // Remove from local state immediately
      setComments(prev => prev.filter(c => c.id !== commentId));
      
      setShowDeleteDialog(false);
      setDeletingCommentId(null);
      
      toast({
        title: 'Comment deleted',
        description: 'Your comment has been removed.',
      });
    } catch (error) {
      console.error('[NewsComments] Error deleting comment:', error);
      toast({
        title: 'Failed to delete comment',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    }
  };

  const handleLike = async (commentId: string, commentAuthor: string, currentlyLiked: boolean) => {
    if (!userKeys) {
      toast({
        title: 'Please log in',
        description: 'You need to be logged in to like comments.',
        variant: 'destructive',
      });
      return;
    }
    
    try {
      const event = createReactionEvent(
        userKeys.privateKey,
        commentId,
        commentAuthor,
        currentlyLiked ? '-' : '+' // Toggle like/unlike
      );
      
      await publishToRelays(event, DEFAULT_RELAYS);
      
      // Update local state optimistically
      setComments(prev => prev.map(comment => 
        comment.id === commentId
          ? { ...comment, likedByMe: !currentlyLiked, likes: comment.likes + (currentlyLiked ? -1 : 1) }
          : comment
      ));
    } catch (error) {
      console.error('[NewsComments] Error liking comment:', error);
      toast({
        title: 'Failed to like comment',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    }
  };

  // Sort comments: top-level first (by time), then replies underneath their parents
  const sortedComments = () => {
    const topLevel = comments.filter(c => !c.parentId || c.parentId === articleEventId);
    const replies = comments.filter(c => c.parentId && c.parentId !== articleEventId);
    
    // Sort top-level by timestamp (newest first)
    topLevel.sort((a, b) => b.timestamp - a.timestamp);
    
    const result: Comment[] = [];
    topLevel.forEach(comment => {
      result.push(comment);
      // Add replies to this comment
      const commentReplies = replies.filter(r => r.parentId === comment.id);
      commentReplies.sort((a, b) => a.timestamp - b.timestamp); // Oldest reply first
      result.push(...commentReplies);
    });
    
    return result;
  };

  const CommentItem = ({ comment, isReply }: { comment: Comment; isReply?: boolean }) => {
    const profile = useNostrProfile(comment.pubkey);
    const { name } = getDisplayName(comment.pubkey, profile);
    
    // Check if current user is the author
    const isAuthor = userKeys && (() => {
      try {
        const userHex = userKeys.publicKey.startsWith('npub')
          ? (nip19.decode(userKeys.publicKey).data as string)
          : userKeys.publicKey;
        const commentHex = comment.pubkey.startsWith('npub')
          ? (nip19.decode(comment.pubkey).data as string)
          : comment.pubkey;
        return userHex === commentHex;
      } catch {
        return false;
      }
    })();
    
    const replyText = replyTexts[comment.id] || '';
    
    return (
      <div className={`${isReply ? 'ml-8 pl-4 border-l-2 border-muted' : ''} py-3`}>
        <div className="flex items-start gap-3">
          <ProfileAvatar pubkey={comment.pubkey} size="sm" />
          
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1">
              <span className="font-semibold text-sm">{name}</span>
              <span className="text-xs text-muted-foreground">
                {new Date(comment.timestamp * 1000).toLocaleString('en-US', { 
                  month: 'short', 
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit'
                })}
              </span>
            </div>
            
            <p className="text-sm mb-2 whitespace-pre-wrap">{comment.content}</p>
            
            <div className="flex items-center gap-4">
              <button
                onClick={() => handleLike(comment.id, comment.pubkey, comment.likedByMe)}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-red-500 transition-colors"
              >
                <Heart 
                  className={`h-4 w-4 ${comment.likedByMe ? 'fill-red-500 text-red-500' : ''}`} 
                />
                <span>{comment.likes > 0 ? comment.likes : ''}</span>
              </button>
              
              {!isReply && (
                <button
                  onClick={() => setReplyingTo(comment.id)}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>Reply</span>
                </button>
              )}
              
              {isAuthor && (
                <button
                  onClick={() => {
                    setDeletingCommentId(comment.id);
                    setShowDeleteDialog(true);
                  }}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-red-500 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete</span>
                </button>
              )}
            </div>
            
            {replyingTo === comment.id && (
              <div className="mt-3 space-y-2">
                <Textarea
                  placeholder="Write a reply..."
                  value={replyText}
                  onChange={(e) => setReplyTexts(prev => ({ ...prev, [comment.id]: e.target.value }))}
                  rows={2}
                  className="text-sm"
                  autoFocus
                />
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => handleReply(comment.id, comment.pubkey)}
                    disabled={isPosting || !replyText.trim()}
                  >
                    <Send className="h-3 w-3 mr-1" />
                    Reply
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setReplyingTo(null);
                      setReplyTexts(prev => {
                        const updated = { ...prev };
                        delete updated[comment.id];
                        return updated;
                      });
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const sortedCommentList = sortedComments();
  const topLevelCount = comments.filter(c => !c.parentId || c.parentId === articleEventId).length;

  return (
    <div className="space-y-4">
      {/* Comment input */}
      {userKeys ? (
        <div className="space-y-2">
          <Textarea
            placeholder="Write a comment..."
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            rows={3}
          />
          <Button
            onClick={handlePostComment}
            disabled={isPosting || !newComment.trim()}
            size="sm"
          >
            <Send className="h-4 w-4 mr-2" />
            Post Comment
          </Button>
        </div>
      ) : (
        <div className="text-sm text-muted-foreground text-center p-4 bg-muted/50 rounded-lg">
          Please set up your profile to comment
        </div>
      )}
      
      {/* Comments list */}
      {sortedCommentList.length > 0 ? (
        <div>
          <div className="text-sm font-semibold mb-3">
            {topLevelCount} {topLevelCount === 1 ? 'Comment' : 'Comments'}
          </div>
          <div className="divide-y">
            {sortedCommentList.map((comment, index) => {
              const isReply = comment.parentId && comment.parentId !== articleEventId;
              const prevComment = index > 0 ? sortedCommentList[index - 1] : null;
              const shouldIndent = isReply && prevComment?.id === comment.parentId;
              
              return (
                <CommentItem 
                  key={comment.id} 
                  comment={comment} 
                  isReply={shouldIndent}
                />
              );
            })}
          </div>
        </div>
      ) : (
        <div className="text-sm text-muted-foreground text-center p-4">
          No comments yet. Be the first to comment!
        </div>
      )}
      
      {/* Delete Confirmation Dialog */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Comment?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this comment? This action sends a deletion request to relays, but cannot be guaranteed across all servers.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deletingCommentId && handleDeleteComment(deletingCommentId)}
              className="bg-red-600 hover:bg-red-700"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
