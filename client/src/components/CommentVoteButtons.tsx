import { useState, useEffect } from 'react';
import { ThumbsUp, ThumbsDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { getKeysFromStorage, createReactionEvent, publishToRelays, subscribeToReactions, DEFAULT_RELAYS } from '@/lib/nostr';
import { nostrStorage } from '@/lib/storage';
import * as nip19 from 'nostr-tools/nip19';

interface CommentVoteButtonsProps {
  commentId: string;
  commentAuthor: string;
}

export default function CommentVoteButtons({ commentId, commentAuthor }: CommentVoteButtonsProps) {
  const [upvotes, setUpvotes] = useState(0);
  const [downvotes, setDownvotes] = useState(0);
  const [userVote, setUserVote] = useState<'up' | 'down' | null>(null);
  const [isVoting, setIsVoting] = useState(false);
  const { toast } = useToast();

  // Get hex pubkey for comparison
  const getUserHexPubkey = () => {
    const userKeys = getKeysFromStorage();
    if (!userKeys) return null;
    
    try {
      // If it's npub, decode to hex
      if (userKeys.publicKey.startsWith('npub')) {
        const decoded = nip19.decode(userKeys.publicKey);
        return decoded.data as string;
      }
      return userKeys.publicKey;
    } catch (e) {
      console.error('[CommentVoteButtons] Error decoding pubkey:', e);
      return null;
    }
  };

  // Load reactions from cache on mount
  useEffect(() => {
    const loadCachedReactions = async () => {
      console.log('[CommentVoteButtons] Loading cached reactions for comment:', commentId);
      const cached = await nostrStorage.getCommentReactionsForEvent(commentId);
      
      let ups = 0;
      let downs = 0;
      const userHexPubkey = getUserHexPubkey();
      
      for (const reaction of cached) {
        if (reaction.content === '+' || reaction.content === '👍') {
          ups++;
          if (userHexPubkey && reaction.pubkey === userHexPubkey) {
            setUserVote('up');
          }
        } else if (reaction.content === '-' || reaction.content === '👎') {
          downs++;
          if (userHexPubkey && reaction.pubkey === userHexPubkey) {
            setUserVote('down');
          }
        }
      }
      
      setUpvotes(ups);
      setDownvotes(downs);
      console.log('[CommentVoteButtons] Loaded', cached.length, 'cached reactions:', { ups, downs });
    };
    
    loadCachedReactions();
  }, [commentId]);

  // Subscribe to reactions for this comment
  useEffect(() => {
    console.log('[CommentVoteButtons] Subscribing to reactions for comment:', commentId);
    
    const seenReactions = new Set<string>();
    const userHexPubkey = getUserHexPubkey();
    
    const unsubscribe = subscribeToReactions(
      DEFAULT_RELAYS,
      commentId,
      async (event) => {
        // Prevent duplicate processing
        if (seenReactions.has(event.id)) return;
        seenReactions.add(event.id);

        console.log('[CommentVoteButtons] Received reaction:', event.content, 'from', event.pubkey);

        // Save to IndexedDB
        try {
          await nostrStorage.saveCommentReaction(event);
          console.log('[CommentVoteButtons] ✅ Saved comment reaction to cache:', event.id);
        } catch (error) {
          console.error('[CommentVoteButtons] Error saving comment reaction to cache:', error);
        }

        // Count reactions
        if (event.content === '+' || event.content === '👍') {
          setUpvotes(prev => prev + 1);
          
          // Check if this is the user's vote
          if (userHexPubkey && event.pubkey === userHexPubkey) {
            console.log('[CommentVoteButtons] This is the user\'s upvote!');
            setUserVote('up');
          }
        } else if (event.content === '-' || event.content === '👎') {
          setDownvotes(prev => prev + 1);
          
          // Check if this is the user's vote
          if (userHexPubkey && event.pubkey === userHexPubkey) {
            console.log('[CommentVoteButtons] This is the user\'s downvote!');
            setUserVote('down');
          }
        }
      },
      () => {
        console.log('[CommentVoteButtons] End of stored reactions');
      }
    );

    return () => {
      console.log('[CommentVoteButtons] Cleaning up reactions subscription');
      unsubscribe();
    };
  }, [commentId]);

  const handleVote = async (voteType: 'up' | 'down') => {
    const userKeys = getKeysFromStorage();
    if (!userKeys) {
      toast({
        title: 'NOSTR identity required',
        description: 'Please set up your NOSTR keys in the Profile section first.',
        variant: 'destructive',
      });
      return;
    }

    if (isVoting) return; // Prevent double-clicking
    setIsVoting(true);

    try {
      // Calculate new state before any async operations
      const isRemovingVote = userVote === voteType;
      const isChangingVote = userVote !== null && userVote !== voteType;
      
      // Update UI immediately for instant feedback
      if (isRemovingVote) {
        // Remove vote
        console.log('[CommentVoteButtons] Removing vote');
        setUserVote(null);
        if (voteType === 'up') {
          setUpvotes(prev => Math.max(0, prev - 1));
        } else {
          setDownvotes(prev => Math.max(0, prev - 1));
        }
      } else {
        // Add or change vote
        if (isChangingVote) {
          // Remove previous vote count
          console.log('[CommentVoteButtons] Changing vote from', userVote, 'to', voteType);
          if (userVote === 'up') {
            setUpvotes(prev => Math.max(0, prev - 1));
          } else {
            setDownvotes(prev => Math.max(0, prev - 1));
          }
        } else {
          console.log('[CommentVoteButtons] Adding new vote:', voteType);
        }
        
        // Add new vote
        setUserVote(voteType);
        if (voteType === 'up') {
          setUpvotes(prev => prev + 1);
        } else {
          setDownvotes(prev => prev + 1);
        }
      }

      // Decode commentAuthor if it's npub
      let authorHex = commentAuthor;
      if (commentAuthor.startsWith('npub')) {
        const decoded = nip19.decode(commentAuthor);
        authorHex = decoded.data as string;
      }

      // Create reaction event
      const content = voteType === 'up' ? '+' : '-';
      const event = createReactionEvent(
        userKeys.privateKey,
        commentId,
        authorHex,
        content
      );

      console.log('[CommentVoteButtons] Publishing vote:', { voteType, eventId: event.id });

      // Publish to NOSTR relays (async, but UI already updated)
      await publishToRelays(event, DEFAULT_RELAYS);

      // Save to cache immediately (don't wait for subscription)
      try {
        await nostrStorage.saveCommentReaction(event);
        console.log('[CommentVoteButtons] ✅ Saved own comment reaction to cache:', event.id);
      } catch (error) {
        console.error('[CommentVoteButtons] Error saving own comment reaction to cache:', error);
      }

      toast({
        title: 'Vote recorded',
        description: 'Your vote has been published to NOSTR.',
      });
    } catch (error) {
      console.error('[CommentVoteButtons] Error voting:', error);
      toast({
        title: 'Failed to vote',
        description: error instanceof Error ? error.message : 'Unknown error occurred',
        variant: 'destructive',
      });
      // Revert UI state on error
      // Reload cached reactions to get correct state
      const cached = await nostrStorage.getCommentReactionsForEvent(commentId);
      let ups = 0;
      let downs = 0;
      const userHexPubkey = getUserHexPubkey();
      
      for (const reaction of cached) {
        if (reaction.content === '+' || reaction.content === '👍') {
          ups++;
          if (userHexPubkey && reaction.pubkey === userHexPubkey) {
            setUserVote('up');
          }
        } else if (reaction.content === '-' || reaction.content === '👎') {
          downs++;
          if (userHexPubkey && reaction.pubkey === userHexPubkey) {
            setUserVote('down');
          }
        }
      }
      
      setUpvotes(ups);
      setDownvotes(downs);
    } finally {
      setIsVoting(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <Button
        variant={userVote === 'up' ? 'default' : 'ghost'}
        size="sm"
        onClick={() => handleVote('up')}
        disabled={isVoting}
        className="gap-1 h-7 px-2"
      >
        <ThumbsUp className="h-3 w-3" />
        {upvotes > 0 && <span className="text-xs">{upvotes}</span>}
      </Button>
      <Button
        variant={userVote === 'down' ? 'default' : 'ghost'}
        size="sm"
        onClick={() => handleVote('down')}
        disabled={isVoting}
        className="gap-1 h-7 px-2"
      >
        <ThumbsDown className="h-3 w-3" />
        {downvotes > 0 && <span className="text-xs">{downvotes}</span>}
      </Button>
    </div>
  );
}
