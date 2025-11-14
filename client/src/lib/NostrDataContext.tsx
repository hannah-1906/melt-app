import React, { createContext, useState, useEffect, useCallback } from 'react';
import type { Sighting, NostrEvent, Comment, Reaction } from '@shared/schema';
import { 
  subscribeToEncounters,
  subscribeToDetentionCenters,
  subscribeToComments,
  subscribeToReactions,
  subscribeToProfiles,
  subscribeToContactList,
  parseNostrEvent, 
  DEFAULT_RELAYS,
  getKeysFromStorage
} from './nostr';
import { nostrStorage } from './storage';
import type { ProfileMetadata } from './nostr';

interface NostrDataContextType {
  encounters: Sighting[];
  detentionCenters: Sighting[];
  sightings: Sighting[]; // Combined encounters and detention centers
  isLoading: boolean;
  isConnected: boolean;
  refreshData: () => void;
  refreshSightings: () => Promise<void>; // Alias for refreshData  
  getEncountersByAuthor: (pubkey: string) => Sighting[];
  getDetentionCentersByAuthor: (pubkey: string) => Sighting[];
  getSightingsByAuthor: (pubkey: string) => Sighting[]; // Combined function
  clearCache: () => Promise<void>;
  getCommentsForSighting: (sightingId: string) => Promise<Comment[]>;
  getReactionsForSighting: (sightingId: string) => Promise<{ upvotes: number; downvotes: number; userVote?: '+' | '-' }>;
  subscribeToSightingInteractions: (sightingId: string) => () => void;
  deleteSighting: (sightingId: string) => Promise<void>;
  storageSize: { sightings: number; profiles: number; reactions: number; comments: number } | null;
}

export const NostrDataContext = createContext<NostrDataContextType | undefined>(undefined);

export { useNostrData } from './useNostrData';

export function NostrDataProvider({ children }: { children: React.ReactNode }) {
  const [encounters, setEncounters] = useState<Sighting[]>([]);
  const [detentionCenters, setDetentionCenters] = useState<Sighting[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isConnected, setIsConnected] = useState(false);
  const [storageSize, setStorageSize] = useState<{ sightings: number; profiles: number; reactions: number; comments: number } | null>(null);

  // Load cached encounters and detention centers from IndexedDB immediately on mount
  useEffect(() => {
    const loadCache = async () => {
      try {
        console.log('[NostrData] Loading cached data from IndexedDB...');
        const cached = await nostrStorage.getAllSightings();
        console.log('[NostrData] 📊 CACHE STATUS: Found', cached.length, 'items in IndexedDB');
        
        // Separate encounters and detention centers by their tags
        const encounterList: Sighting[] = [];
        const detentionList: Sighting[] = [];
        
        cached.forEach(item => {
          if (item.tags?.includes('melt-app-encounter')) {
            encounterList.push(item);
          } else if (item.tags?.includes('melt-app-detention')) {
            detentionList.push(item);
          }
        });
        
        if (encounterList.length > 0) {
          setEncounters(encounterList);
          console.log('[NostrData] Loaded', encounterList.length, 'encounters from cache');
        }
        
        if (detentionList.length > 0) {
          setDetentionCenters(detentionList);
          console.log('[NostrData] Loaded', detentionList.length, 'detention centers from cache');
        }
        
        // Get storage stats
        const size = await nostrStorage.getStorageSize();
        setStorageSize(size);
        console.log('[NostrData] 📊 STORAGE SIZE:', size);
      } catch (error) {
        console.error('[NostrData] Error loading cache:', error);
      } finally {
        setIsLoading(false);
      }
    };
    
    loadCache();
  }, []);

  // Subscribe to NOSTR relays and keep data updated
  useEffect(() => {
    let unsubEncounters: (() => void) | null = null;
    let unsubDetention: (() => void) | null = null;
    let profilesUnsubscribe: (() => void) | null = null;
    
    // Small delay to ensure pool is fully initialized
    const timeoutId = setTimeout(() => {
      console.log('[NostrData] Subscribing to NOSTR relays...');
    
    const handleEncounterEvent = async (event: NostrEvent) => {
      console.log('\n🎯 [NostrData] Encounter event received!');
      console.log('[NostrData] Event ID:', event.id);
      try {
        console.log('[NostrData] 🔄 Processing encounter event:', event.id);
        
        const parsed = parseNostrEvent(event);
        if (!parsed) {
          console.log('[NostrData] ❌ Failed to parse event:', event.id);
          return;
        }

        const sighting: Sighting = {
          id: event.id,
          pubkey: event.pubkey,
          latitude: parsed.latitude,
          longitude: parsed.longitude,
          location: parsed.location,
          description: parsed.description,
          mediaUrl: parsed.mediaUrl,
          videoUrl: parsed.videoUrl,
          timestamp: event.created_at,
          spottingTime: parsed.spottingTime,
          geohash: event.tags.find(tag => tag[0] === 'g')?.[1],
          tags: parsed.tags,
        };

        await nostrStorage.saveSighting(sighting);
        console.log('[NostrData] ✅ Saved encounter to IndexedDB');

        setEncounters(prev => {
          const exists = prev.some(s => s.id === sighting.id);
          if (exists) {
            return prev.map(s => s.id === sighting.id ? sighting : s);
          } else {
            return [sighting, ...prev].sort((a, b) => b.timestamp - a.timestamp);
          }
        });

        const size = await nostrStorage.getStorageSize();
        setStorageSize(size);
      } catch (error) {
        console.error('[NostrData] ❌ Error handling encounter event:', error);
      }
    };
    
    const handleDetentionEvent = async (event: NostrEvent) => {
      console.log('\n🎯 [NostrData] Detention center event received!');
      console.log('[NostrData] Event ID:', event.id);
      try {
        console.log('[NostrData] 🔄 Processing detention event:', event.id);
        
        const parsed = parseNostrEvent(event);
        if (!parsed) {
          console.log('[NostrData] ❌ Failed to parse event:', event.id);
          return;
        }

        const sighting: Sighting = {
          id: event.id,
          pubkey: event.pubkey,
          latitude: parsed.latitude,
          longitude: parsed.longitude,
          location: parsed.location,
          description: parsed.description,
          mediaUrl: parsed.mediaUrl,
          timestamp: event.created_at,
          spottingTime: parsed.spottingTime,
          geohash: event.tags.find(tag => tag[0] === 'g')?.[1],
          tags: parsed.tags,
          numberOfDetainees: parsed.numberOfDetainees,
          criminalPercentage: parsed.criminalPercentage,
        };

        await nostrStorage.saveSighting(sighting);
        console.log('[NostrData] ✅ Saved detention center to IndexedDB');

        setDetentionCenters(prev => {
          const exists = prev.some(s => s.id === sighting.id);
          if (exists) {
            return prev.map(s => s.id === sighting.id ? sighting : s);
          } else {
            return [sighting, ...prev].sort((a, b) => b.timestamp - a.timestamp);
          }
        });

        const size = await nostrStorage.getStorageSize();
        setStorageSize(size);
      } catch (error) {
        console.error('[NostrData] ❌ Error handling detention event:', error);
      }
    };

    const handleEose = () => {
      console.log('[NostrData] Connected to NOSTR relays (EOSE received)');
      setIsConnected(true);
    };

    // Subscribe to encounters
    unsubEncounters = subscribeToEncounters(DEFAULT_RELAYS, handleEncounterEvent, handleEose);
    
    // Subscribe to detention centers
    unsubDetention = subscribeToDetentionCenters(DEFAULT_RELAYS, handleDetentionEvent, handleEose);
    
    console.log('[NostrData] Subscriptions established');
    }, 100); // 100ms delay to ensure pool is ready
    
    return () => {
      clearTimeout(timeoutId);
      if (unsubEncounters) {
        console.log('[NostrData] Unsubscribing from encounters');
        unsubEncounters();
      }
      if (unsubDetention) {
        console.log('[NostrData] Unsubscribing from detention centers');
        unsubDetention();
      }
      if (profilesUnsubscribe) {
        console.log('[NostrData] Unsubscribing from profile updates');
        profilesUnsubscribe();
      }
    };
  }, []);

  // Subscribe to profiles for all authors when encounters or detention centers change
  useEffect(() => {
    const allSightings = [...encounters, ...detentionCenters];
    if (allSightings.length === 0) return;

    // Get unique pubkeys from all encounters and detention centers
    const uniquePubkeys = Array.from(
      new Set(
        allSightings
          .map(s => s.pubkey)
          .filter((pk): pk is string => !!pk)
      )
    );

    if (uniquePubkeys.length === 0) return;

    console.log('[NostrData] Subscribing to profiles for', uniquePubkeys.length, 'authors');

    // Track the most recent profile event for each pubkey
    const mostRecentProfiles = new Map<string, { event: NostrEvent, metadata: ProfileMetadata }>();

    // Subscribe to profiles
    const unsubscribe = subscribeToProfiles(
      DEFAULT_RELAYS,
      uniquePubkeys,
      async (event: NostrEvent) => {
        try {
          const metadata = JSON.parse(event.content);
          
          // Check if this is the most recent profile we've seen for this pubkey
          const existing = mostRecentProfiles.get(event.pubkey);
          if (!existing || event.created_at > existing.event.created_at) {
            mostRecentProfiles.set(event.pubkey, { event, metadata });
            
            // Pass the event timestamp to ensure we keep the most recent profile
            await nostrStorage.saveProfile(event.pubkey, metadata, event.created_at);
            console.log('[NostrData] Updated profile for:', event.pubkey.slice(0, 8), 
              'timestamp:', new Date(event.created_at * 1000).toISOString());
          } else {
            console.log('[NostrData] Skipping older profile event for:', event.pubkey.slice(0, 8),
              'existing:', new Date(existing.event.created_at * 1000).toISOString(),
              'received:', new Date(event.created_at * 1000).toISOString());
          }
        } catch (error) {
          console.error('[NostrData] Error saving profile:', error);
        }
      }
    );

    return () => {
      unsubscribe();
    };
  }, [encounters.length, detentionCenters.length]);

  const refreshData = useCallback(async () => {
    console.log('[NostrData] Manual refresh - reloading from IndexedDB and relays');
    try {
      setIsLoading(true);
      
      // First, reload what we have in cache
      const cached = await nostrStorage.getAllSightings();
      
      // Separate encounters and detention centers
      const encounterList: Sighting[] = [];
      const detentionList: Sighting[] = [];
      
      cached.forEach(item => {
        if (item.tags?.includes('melt-app-encounter')) {
          encounterList.push(item);
        } else if (item.tags?.includes('melt-app-detention')) {
          detentionList.push(item);
        }
      });
      
      setEncounters(encounterList);
      setDetentionCenters(detentionList);
      console.log('[NostrData] Loaded', encounterList.length, 'encounters and', detentionList.length, 'detention centers from cache');
      
      const size = await nostrStorage.getStorageSize();
      setStorageSize(size);
    } catch (error) {
      console.error('[NostrData] Error refreshing:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const clearCache = useCallback(async () => {
    console.log('[NostrData] Clearing all cached data...');
    try {
      await nostrStorage.clearAll();
      setEncounters([]);
      setDetentionCenters([]);
      setStorageSize({ sightings: 0, profiles: 0, reactions: 0, comments: 0 });
      console.log('[NostrData] Cache cleared');
    } catch (error) {
      console.error('[NostrData] Error clearing cache:', error);
      throw error;
    }
  }, []);

  const getEncountersByAuthor = useCallback((pubkey: string): Sighting[] => {
    return encounters.filter(s => s.pubkey === pubkey);
  }, [encounters]);
  
  const getDetentionCentersByAuthor = useCallback((pubkey: string): Sighting[] => {
    return detentionCenters.filter(s => s.pubkey === pubkey);
  }, [detentionCenters]);

  // Combined sightings array (encounters + detention centers)
  const sightings = React.useMemo(() => {
    return [...encounters, ...detentionCenters];
  }, [encounters, detentionCenters]);

  // Combined function to get all sightings by author
  const getSightingsByAuthor = useCallback((pubkey: string): Sighting[] => {
    return sightings.filter(s => s.pubkey === pubkey);
  }, [sightings]);

  // Alias for refreshData to match Profile.tsx expectations
  const refreshSightings = useCallback(async () => {
    await refreshData();
  }, [refreshData]);

  const getCommentsForSighting = useCallback(async (sightingId: string): Promise<Comment[]> => {
    return nostrStorage.getCommentsForEvent(sightingId);
  }, []);

  const getReactionsForSighting = useCallback(async (
    sightingId: string
  ): Promise<{ upvotes: number; downvotes: number; userVote?: '+' | '-' }> => {
    const reactions = await nostrStorage.getReactionsForEvent(sightingId);
    
    // Deduplicate reactions by pubkey - only the latest reaction per user counts
    // This matches NOSTR protocol behavior where users can change their votes
    const latestReactionsByUser = new Map<string, typeof reactions[0]>();
    
    for (const reaction of reactions) {
      const existing = latestReactionsByUser.get(reaction.pubkey);
      if (!existing || reaction.created_at > existing.created_at) {
        latestReactionsByUser.set(reaction.pubkey, reaction);
      }
    }
    
    // Now count votes from unique users
    let upvotes = 0;
    let downvotes = 0;
    let userVote: '+' | '-' | undefined;
    
    // Get current user's pubkey for checking their vote
    const userKeys = localStorage.getItem('nostr_keys');
    let userPubkey: string | null = null;
    if (userKeys) {
      try {
        const { publicKey } = JSON.parse(userKeys);
        // Handle both npub and hex formats
        if (publicKey.startsWith('npub')) {
          const decoded = require('nostr-tools/nip19').decode(publicKey);
          userPubkey = decoded.data as string;
        } else {
          userPubkey = publicKey;
        }
      } catch (e) {
        // ignore
      }
    }
    
    // Count votes from the deduplicated reactions
    for (const reaction of latestReactionsByUser.values()) {
      if (reaction.content === '+' || reaction.content === '👍') {
        upvotes++;
        if (userPubkey && reaction.pubkey === userPubkey) {
          userVote = '+';
        }
      } else if (reaction.content === '-' || reaction.content === '👎') {
        downvotes++;
        if (userPubkey && reaction.pubkey === userPubkey) {
          userVote = '-';
        }
      }
    }
    
    return { upvotes, downvotes, userVote };
  }, []);

  const subscribeToSightingInteractions = useCallback((sightingId: string) => {
    console.log('[NostrData] Subscribing to interactions for sighting:', sightingId);
    
    // Subscribe to comments
    const unsubComments = subscribeToComments(
      DEFAULT_RELAYS,
      sightingId,
      async (event: NostrEvent) => {
        await nostrStorage.saveComment(event);
        const size = await nostrStorage.getStorageSize();
        setStorageSize(size);
      }
    );

    // Subscribe to reactions
    const unsubReactions = subscribeToReactions(
      DEFAULT_RELAYS,
      sightingId,
      async (event: NostrEvent) => {
        await nostrStorage.saveReaction(event);
        const size = await nostrStorage.getStorageSize();
        setStorageSize(size);
      }
    );

    // Return cleanup function
    return () => {
      unsubComments();
      unsubReactions();
    };
  }, []);

  const deleteSighting = useCallback(async (sightingId: string) => {
    console.log('[NostrData] Deleting sighting from cache:', sightingId);
    try {
      // Delete from storage (including all related comments, reactions)
      await nostrStorage.deleteAllRelatedData(sightingId);
      
      // Update state to remove the sighting from both encounters and detention centers
      setEncounters(prev => prev.filter(s => s.id !== sightingId));
      setDetentionCenters(prev => prev.filter(s => s.id !== sightingId));
      
      // Update storage size
      const size = await nostrStorage.getStorageSize();
      setStorageSize(size);
      
      console.log('[NostrData] Successfully deleted sighting from cache');
    } catch (error) {
      console.error('[NostrData] Error deleting sighting:', error);
      throw error;
    }
  }, []);

  // Subscribe to user's contact list for real-time follower updates
  useEffect(() => {
    const userKeys = getKeysFromStorage();
    if (!userKeys) return;

    try {
      const userHex = userKeys.publicKey.startsWith('npub')
        ? (require('nostr-tools/nip19').decode(userKeys.publicKey).data as string)
        : userKeys.publicKey;

      console.log('[NostrData] Subscribing to contact list for user:', userHex.slice(0, 8));

      const unsubscribe = subscribeToContactList(
        DEFAULT_RELAYS,
        userHex,
        async (event) => {
          // Parse the p tags to get followed pubkeys
          const following = event.tags
            .filter(tag => tag[0] === 'p')
            .map(tag => tag[1]);
          
          // Save to cache
          await nostrStorage.saveContactList(userHex, following);
          console.log('[NostrData] Updated contact list cache:', following.length, 'following');
        }
      );

      return unsubscribe;
    } catch (error) {
      console.error('[NostrData] Error setting up contact list subscription:', error);
    }
  }, []);

  return (
    <NostrDataContext.Provider
      value={{
        encounters,
        detentionCenters,
        sightings,
        isLoading,
        isConnected,
        refreshData,
        refreshSightings,
        getEncountersByAuthor,
        getDetentionCentersByAuthor,
        getSightingsByAuthor,
        clearCache,
        getCommentsForSighting,
        getReactionsForSighting,
        subscribeToSightingInteractions,
        deleteSighting,
        storageSize,
      }}
    >
      {children}
    </NostrDataContext.Provider>
  );
}
