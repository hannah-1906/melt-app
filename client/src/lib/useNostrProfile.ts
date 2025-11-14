import { useState, useEffect, useCallback, useRef } from 'react';
import { nostrStorage } from './storage';
import { subscribeToProfiles, DEFAULT_RELAYS, type NostrEvent, type ProfileMetadata } from './nostr';
import { shouldDisplayContent, getModerationSettings } from './contentModeration';
import * as nip19 from 'nostr-tools/nip19';

interface ProfileCache {
  [pubkey: string]: ProfileMetadata | null;
}

interface ProfileWithTimestamp {
  metadata: ProfileMetadata | null;
  timestamp: number;
  isLive: boolean; // Whether this came from live NOSTR or cache
}

/**
 * Hook to fetch and manage NOSTR profiles
 * Automatically fetches profiles from cache and subscribes to updates
 */
export function useNostrProfiles(pubkeys: string[]): ProfileCache {
  const [profilesWithMeta, setProfilesWithMeta] = useState<{ [pubkey: string]: ProfileWithTimestamp }>({});
  const liveProfilesRef = useRef<Set<string>>(new Set()); // Track which profiles came from live NOSTR

  // Normalize pubkeys to hex format
  const normalizedPubkeys = pubkeys.map(pk => {
    try {
      if (pk.startsWith('npub')) {
        const decoded = nip19.decode(pk);
        return decoded.data as string;
      }
      return pk;
    } catch (e) {
      return pk;
    }
  });

  useEffect(() => {
    if (normalizedPubkeys.length === 0) return;

    let mounted = true;

    // Load profiles from cache first (optimistic)
    const loadCachedProfiles = async () => {
      const cached: ProfileCache = {};
      for (const pubkey of normalizedPubkeys) {
        try {
          const profile = await nostrStorage.getProfile(pubkey);
          cached[pubkey] = profile;
        } catch (error) {
          console.error('[useNostrProfiles] Error loading profile:', error);
          cached[pubkey] = null;
        }
      }
      
      if (mounted) {
        // Only set cached profiles for pubkeys we haven't received live updates for
        setProfilesWithMeta(prev => {
          const updated = { ...prev };
          for (const [pubkey, profile] of Object.entries(cached)) {
            const existingTimestamp = prev[pubkey]?.timestamp || 0;
            const existingIsLive = prev[pubkey]?.isLive || false;
            const cachedTimestamp = (profile as any)?.timestamp || 0;
            
            // Only update if:
            // 1. We don't have data yet, OR
            // 2. We have cached data (not live) and new cache is newer
            const shouldUpdate = 
              !prev[pubkey] || 
              (!existingIsLive && cachedTimestamp > existingTimestamp);
            
            if (shouldUpdate && !liveProfilesRef.current.has(pubkey)) {
              updated[pubkey] = {
                metadata: profile,
                timestamp: cachedTimestamp,
                isLive: false,
              };
            } else if (liveProfilesRef.current.has(pubkey)) {
              console.log('[useNostrProfiles] 💾 Skipping cached profile for', pubkey.slice(0, 8), '- already have live data');
            }
          }
          return updated;
        });
        console.log('[useNostrProfiles] Loaded', Object.keys(cached).length, 'profiles from cache');
      }
    };

    // Start cache loading after a tiny delay to let subscription set up first
    // This reduces race conditions where cache overwrites live data
    const cacheTimeout = setTimeout(() => {
      loadCachedProfiles();
    }, 100);

    // Subscribe to profile updates from NOSTR (set up immediately)
    const unsubscribe = subscribeToProfiles(
      DEFAULT_RELAYS,
      normalizedPubkeys,
      async (event: NostrEvent) => {
        try {
          const metadata = JSON.parse(event.content) as ProfileMetadata;
          
          // Save to cache with timestamp
          await nostrStorage.saveProfile(event.pubkey, metadata, event.created_at);
          
          if (mounted) {
            // Mark this pubkey as having live data (using ref so it's accessible in cache load)
            liveProfilesRef.current.add(event.pubkey);
            
            // Update state with live profile (this ALWAYS takes precedence)
            setProfilesWithMeta(prev => {
              const existing = prev[event.pubkey];
              
              // Always update if live, or if this is newer than existing
              if (!existing || event.created_at >= existing.timestamp) {
                return {
                  ...prev,
                  [event.pubkey]: {
                    metadata,
                    timestamp: event.created_at,
                    isLive: true,
                  },
                };
              }
              
              console.log('[useNostrProfiles] ⏭️ Skipping older live profile for:', event.pubkey.slice(0, 8));
              return prev;
            });
            
            console.log('[useNostrProfiles] ✅ Received live profile for:', event.pubkey.slice(0, 8), 'name:', metadata.name || 'none', 'timestamp:', new Date(event.created_at * 1000).toISOString());
          }
        } catch (error) {
          console.error('[useNostrProfiles] Error parsing profile metadata:', error);
        }
      }
    );

    return () => {
      mounted = false;
      clearTimeout(cacheTimeout);
      unsubscribe();
    };
  }, [normalizedPubkeys.join(',')]);

  // Convert to simple ProfileCache format for consumers
  const profiles: ProfileCache = {};
  for (const [pubkey, data] of Object.entries(profilesWithMeta)) {
    profiles[pubkey] = data.metadata;
  }

  return profiles;
}

/**
 * Hook to fetch a single profile
 */
export function useNostrProfile(pubkey: string | null | undefined): ProfileMetadata | null {
  const profiles = useNostrProfiles(pubkey ? [pubkey] : []);
  
  if (!pubkey) return null;
  
  try {
    const hexPubkey = pubkey.startsWith('npub') 
      ? (nip19.decode(pubkey).data as string)
      : pubkey;
    return profiles[hexPubkey] || null;
  } catch (e) {
    return null;
  }
}

/**
 * Get display name from profile, fallback to shortened pubkey
 * Applies content moderation to filter offensive names
 */
export function getDisplayName(
  pubkey: string | null | undefined, 
  profile: ProfileMetadata | null
): { name: string; wasFiltered: boolean } {
  if (!pubkey) return { name: 'Anonymous', wasFiltered: false };
  
  // If we have a profile with a name, check if it should be moderated
  if (profile?.name) {
    const settings = getModerationSettings();
    const moderation = shouldDisplayContent(profile.name, settings);
    
    // If moderation is enabled and name contains inappropriate content
    if (settings.enabled && !moderation.display) {
      console.log('[Profile] Filtered offensive display name for:', pubkey.slice(0, 8));
      // Fall through to showing pubkey instead
    } else if (moderation.display) {
      // Use the filtered version if available, otherwise use original
      const finalName = moderation.filtered || profile.name;
      const wasFiltered = !!moderation.filtered;
      return { name: finalName, wasFiltered };
    }
  }
  
  // Otherwise show shortened pubkey (this is also considered "filtered" if there was a profile name)
  try {
    const displayPubkey = pubkey.startsWith('npub') ? pubkey : nip19.npubEncode(pubkey);
    const shortenedPubkey = `${displayPubkey.slice(0, 8)}...${displayPubkey.slice(-4)}`;
    const wasFiltered = !!profile?.name; // Filtered if we had a name but fell back to pubkey
    return { name: shortenedPubkey, wasFiltered };
  } catch (e) {
    return { name: 'Anonymous', wasFiltered: false };
  }
}
