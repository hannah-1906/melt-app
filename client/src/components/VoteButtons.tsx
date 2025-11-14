import { useState, useEffect } from 'react';
import { ThumbsUp, ThumbsDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { getKeysFromStorage, createReactionEvent, publishToRelays, subscribeToReactions, DEFAULT_RELAYS } from '@/lib/nostr';
import { nostrStorage } from '@/lib/storage';
import * as nip19 from 'nostr-tools/nip19';

interface VoteButtonsProps {
  sightingId: string;
  sightingEventId: string | null;
  sightingAuthor: string | null;
}

export default function VoteButtons({ sightingId, sightingEventId, sightingAuthor }: VoteButtonsProps) {
  const [upvotes, setUpvotes] = useState(0);
  const [downvotes, setDownvotes] = useState(0);
  const [userVote, setUserVote] = useState<'up' | 'down' | null>(null);
  const [isVoting, setIsVoting] = useState(false);
  const { toast } = useToast();

  // Helper function to recalculate votes from cached reactions
  const recalculateVotes = async () => {
    if (!sightingEventId) return;
    
    const cached = await nostrStorage.getReactionsForEvent(sightingEventId);
    
    // Group reactions by pubkey - only the latest reaction per user counts
    const latestReactionsByUser = new Map<string, typeof cached[0]>();
    
    for (const reaction of cached) {
      const existing = latestReactionsByUser.get(reaction.pubkey);
      if (!existing || reaction.created_at > existing.created_at) {
        latestReactionsByUser.set(reaction.pubkey, reaction);
      }
    }
    
    // Now count the votes from unique users
    let ups = 0;
    let downs = 0;
    const userHexPubkey = getUserHexPubkey();
    let foundUserVote: 'up' | 'down' | null = null;
    
    for (const reaction of latestReactionsByUser.values()) {
      if (reaction.content === '+' || reaction.content === '👍') {
        ups++;
        if (userHexPubkey && reaction.pubkey === userHexPubkey) {
          foundUserVote = 'up';
        }
      } else if (reaction.content === '-' || reaction.content === '👎') {
        downs++;
        if (userHexPubkey && reaction.pubkey === userHexPubkey) {
          foundUserVote = 'down';
        }
      }
    }
    
    setUpvotes(ups);
    setDownvotes(downs);
    setUserVote(foundUserVote);
    
    return { ups, downs, foundUserVote };
  };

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
      console.error('[VoteButtons] Error decoding pubkey:', e);
      return null;
    }
  };

  // Load reactions from cache on mount
  useEffect(() => {
    const loadCachedReactions = async () => {
      if (!sightingEventId) return;
      
      console.log('[VoteButtons] Loading cached reactions for:', sightingEventId);
      const result = await recalculateVotes();
      if (result) {
        console.log('[VoteButtons] Loaded votes:', result);
      }
    };
    
    loadCachedReactions();
  }, [sightingEventId]);

  // Subscribe to reactions for this sighting
  useEffect(() => {
    if (!sightingEventId) return;

    console.log('[VoteButtons] Subscribing to reactions for:', sightingEventId);
    
    const seenReactions = new Set<string>();
    
    const unsubscribe = subscribeToReactions(
      DEFAULT_RELAYS,
      sightingEventId,
      async (event) => {
        // Prevent duplicate processing
        if (seenReactions.has(event.id)) return;
        seenReactions.add(event.id);

        console.log('[VoteButtons] Received reaction:', event.content, 'from', event.pubkey);

        // Save to IndexedDB
        try {
          await nostrStorage.saveReaction(event);
          console.log('[VoteButtons] ✅ Saved reaction to cache:', event.id);
        } catch (error) {
          console.error('[VoteButtons] Error saving reaction to cache:', error);
        }

        // Recalculate all votes from cache to ensure accuracy
        await recalculateVotes();
      },
      () => {
        console.log('[VoteButtons] End of stored reactions');
      }
    );

    return () => {
      console.log('[VoteButtons] Cleaning up reactions subscription');
      unsubscribe();
    };
  }, [sightingEventId]);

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

    if (!sightingEventId || !sightingAuthor) {
      toast({
        title: 'Cannot vote',
        description: 'This sighting is not from NOSTR.',
        variant: 'destructive',
      });
      return;
    }

    if (isVoting) return; // Prevent double-clicking
    
    // If user already has this vote type, do nothing (prevent duplicate votes)
    if (userVote === voteType) {
      toast({
        title: 'Already voted',
        description: `You've already ${voteType === 'up' ? 'upvoted' : 'downvoted'} this post.`,
      });
      return;
    }
    
    setIsVoting(true);

    try {
      // Optimistically update UI
      const oldVote = userVote;
      setUserVote(voteType);
      
      // Update counts
      if (oldVote === 'up') {
        setUpvotes(prev => Math.max(0, prev - 1));
      } else if (oldVote === 'down') {
        setDownvotes(prev => Math.max(0, prev - 1));
      }
      
      if (voteType === 'up') {
        setUpvotes(prev => prev + 1);
      } else {
        setDownvotes(prev => prev + 1);
      }

      // Decode sightingAuthor if it's npub
      let authorHex = sightingAuthor;
      if (sightingAuthor.startsWith('npub')) {
        const decoded = nip19.decode(sightingAuthor);
        authorHex = decoded.data as string;
      }

      // Create reaction event
      const content = voteType === 'up' ? '+' : '-';
      const event = createReactionEvent(
        userKeys.privateKey,
        sightingEventId,
        authorHex,
        content
      );

      console.log('[VoteButtons] Publishing vote:', { voteType, eventId: event.id });

      // Publish to NOSTR relays
      await publishToRelays(event, DEFAULT_RELAYS);

      // Save to cache immediately
      try {
        await nostrStorage.saveReaction(event);
        console.log('[VoteButtons] ✅ Saved own reaction to cache:', event.id);
      } catch (error) {
        console.error('[VoteButtons] Error saving own reaction to cache:', error);
      }

      toast({
        title: 'Vote recorded',
        description: 'Your vote has been published to NOSTR.',
      });
      
      // Recalculate from cache to ensure accuracy
      await recalculateVotes();
    } catch (error) {
      console.error('[VoteButtons] Error voting:', error);
      toast({
        title: 'Failed to vote',
        description: error instanceof Error ? error.message : 'Unknown error occurred',
        variant: 'destructive',
      });
      // Revert UI state on error by recalculating from cache
      await recalculateVotes();
    } finally {
      setIsVoting(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <Button
        variant={userVote === 'up' ? 'default' : 'outline'}
        size="sm"
        onClick={() => handleVote('up')}
        disabled={isVoting}
        className="gap-1"
      >
        <ThumbsUp className="h-3.5 w-3.5" />
        <span className="text-xs">{upvotes}</span>
      </Button>
      <Button
        variant={userVote === 'down' ? 'default' : 'outline'}
        size="sm"
        onClick={() => handleVote('down')}
        disabled={isVoting}
        className="gap-1"
      >
        <ThumbsDown className="h-3.5 w-3.5" />
        <span className="text-xs">{downvotes}</span>
      </Button>
    </div>
  );
}
