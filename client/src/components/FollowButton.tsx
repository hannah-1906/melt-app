import { useState, useEffect } from 'react';
import { UserPlus, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { 
  getKeysFromStorage, 
  createContactListEvent, 
  publishToRelays, 
  subscribeToContactList,
  DEFAULT_RELAYS 
} from '@/lib/nostr';
import { nostrStorage } from '@/lib/storage';
import * as nip19 from 'nostr-tools/nip19';

interface FollowButtonProps {
  targetPubkey: string; // The pubkey to follow/unfollow (can be hex or npub)
  variant?: 'default' | 'outline' | 'ghost';
  size?: 'default' | 'sm' | 'lg';
  showText?: boolean;
}

export default function FollowButton({ 
  targetPubkey, 
  variant = 'outline',
  size = 'sm',
  showText = true 
}: FollowButtonProps) {
  const [isFollowing, setIsFollowing] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [followingList, setFollowingList] = useState<string[]>([]);
  const { toast } = useToast();

  // Convert targetPubkey to hex if it's npub
  const getHexPubkey = (pubkey: string): string => {
    try {
      if (pubkey.startsWith('npub')) {
        const decoded = nip19.decode(pubkey);
        return decoded.data as string;
      }
      return pubkey;
    } catch (e) {
      console.error('[FollowButton] Error decoding pubkey:', e);
      return pubkey;
    }
  };

  const targetHex = getHexPubkey(targetPubkey);

  // Load current user's contact list
  useEffect(() => {
    const loadContactList = async () => {
      const userKeys = getKeysFromStorage();
      if (!userKeys) return;

      const userHex = getHexPubkey(userKeys.publicKey);
      
      // Load from cache
      const cached = await nostrStorage.getContactList(userHex);
      if (cached) {
        setFollowingList(cached);
        setIsFollowing(cached.includes(targetHex));
        console.log('[FollowButton] Loaded cached contact list:', cached.length, 'following');
      }

      // Subscribe to updates
      const unsubscribe = subscribeToContactList(
        DEFAULT_RELAYS,
        userHex,
        async (event) => {
          // Parse the p tags to get followed pubkeys
          const following = event.tags
            .filter(tag => tag[0] === 'p')
            .map(tag => tag[1]);
          
          setFollowingList(following);
          setIsFollowing(following.includes(targetHex));
          
          // Save to cache
          await nostrStorage.saveContactList(userHex, following);
          console.log('[FollowButton] Updated contact list:', following.length, 'following');
        }
      );

      return unsubscribe;
    };

    loadContactList();
  }, [targetHex]);

  const handleFollowToggle = async () => {
    const userKeys = getKeysFromStorage();
    if (!userKeys) {
      toast({
        title: 'NOSTR identity required',
        description: 'Please set up your NOSTR keys in the Profile section first.',
        variant: 'destructive',
      });
      return;
    }

    const userHex = getHexPubkey(userKeys.publicKey);

    // Don't allow following yourself
    if (userHex === targetHex) {
      toast({
        title: 'Cannot follow yourself',
        description: 'You cannot follow your own account.',
        variant: 'destructive',
      });
      return;
    }

    setIsLoading(true);

    try {
      let newFollowingList: string[];

      if (isFollowing) {
        // Unfollow: remove from list
        newFollowingList = followingList.filter(pubkey => pubkey !== targetHex);
      } else {
        // Follow: add to list
        newFollowingList = [...followingList, targetHex];
      }

      // Create and publish updated contact list event (NIP-02)
      const event = createContactListEvent(userKeys.privateKey, newFollowingList);
      await publishToRelays(event, DEFAULT_RELAYS);

      // Update local state immediately
      setFollowingList(newFollowingList);
      setIsFollowing(!isFollowing);

      // Save to cache
      await nostrStorage.saveContactList(userHex, newFollowingList);

      toast({
        title: isFollowing ? 'Unfollowed' : 'Followed',
        description: isFollowing 
          ? 'You have unfollowed this account.' 
          : 'You are now following this account. Their posts will appear first in your feed.',
      });
    } catch (error) {
      console.error('[FollowButton] Error toggling follow:', error);
      toast({
        title: 'Failed to update',
        description: error instanceof Error ? error.message : 'Unknown error occurred',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  // If following, show a light blue badge instead of a button
  if (isFollowing && !showText) {
    return (
      <Badge 
        variant="secondary"
        className="bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 cursor-pointer hover:bg-blue-200 dark:hover:bg-blue-900"
        onClick={handleFollowToggle}
      >
        Following
      </Badge>
    );
  }

  return (
    <Button
      variant={isFollowing ? 'outline' : variant}
      size={size}
      onClick={handleFollowToggle}
      disabled={isLoading}
      className="gap-1"
    >
      {isFollowing ? (
        <>
          <UserCheck className="h-3.5 w-3.5" />
          {showText && <span className="text-xs">Following</span>}
        </>
      ) : (
        <>
          <UserPlus className="h-4 w-4" />
          {showText && <span>Follow</span>}
        </>
      )}
    </Button>
  );
}
