import { generateSecretKey, getPublicKey, finalizeEvent, type Event, type UnsignedEvent } from 'nostr-tools/pure';
import { SimplePool } from 'nostr-tools/pool';
import * as nip19 from 'nostr-tools/nip19';
import * as nip13 from 'nostr-tools/nip13';
import type { UserKeys, NostrEvent } from '@shared/schema';

// Simple geohash encoder
function encodeGeohash(latitude: number, longitude: number, precision: number = 9): string {
  const base32 = '0123456789bcdefghjkmnpqrstuvwxyz';
  let idx = 0;
  let bit = 0;
  let evenBit = true;
  let geohash = '';
  
  let latMin = -90, latMax = 90;
  let lonMin = -180, lonMax = 180;
  
  while (geohash.length < precision) {
    if (evenBit) {
      const lonMid = (lonMin + lonMax) / 2;
      if (longitude > lonMid) {
        idx |= (1 << (4 - bit));
        lonMin = lonMid;
      } else {
        lonMax = lonMid;
      }
    } else {
      const latMid = (latMin + latMax) / 2;
      if (latitude > latMid) {
        idx |= (1 << (4 - bit));
        latMin = latMid;
      } else {
        latMax = latMid;
      }
    }
    
    evenBit = !evenBit;
    
    if (bit < 4) {
      bit++;
    } else {
      geohash += base32[idx];
      bit = 0;
      idx = 0;
    }
  }
  
  return geohash;
}

// Simple geohash decoder
function decodeGeohash(geohash: string): { latitude: number; longitude: number } | null {
  const base32 = '0123456789bcdefghjkmnpqrstuvwxyz';
  
  try {
    let latMin = -90, latMax = 90;
    let lonMin = -180, lonMax = 180;
    let evenBit = true;
    
    for (const char of geohash.toLowerCase()) {
      const idx = base32.indexOf(char);
      if (idx === -1) {
        console.error('[NOSTR] Invalid geohash character:', char);
        return null;
      }
      
      for (let i = 4; i >= 0; i--) {
        const bit = (idx >> i) & 1;
        
        if (evenBit) {
          const lonMid = (lonMin + lonMax) / 2;
          if (bit === 1) {
            lonMin = lonMid;
          } else {
            lonMax = lonMid;
          }
        } else {
          const latMid = (latMin + latMax) / 2;
          if (bit === 1) {
            latMin = latMid;
          } else {
            latMax = latMid;
          }
        }
        
        evenBit = !evenBit;
      }
    }
    
    return {
      latitude: (latMin + latMax) / 2,
      longitude: (lonMin + lonMax) / 2,
    };
  } catch (error) {
    console.error('[NOSTR] Error decoding geohash:', error);
    return null;
  }
}

export const DEFAULT_RELAYS = [
  'wss://relay.damus.io',
  'wss://relay.primal.net',
];

// Create a single shared pool instance (like the debugger does)
let sharedPool: SimplePool | null = null;

function getPool(): SimplePool {
  if (!sharedPool) {
    console.log('[NOSTR] Creating new shared SimplePool instance');
    sharedPool = new SimplePool();
  }
  return sharedPool;
}

export function generateKeys(): UserKeys {
  const sk = generateSecretKey();
  const pk = getPublicKey(sk);
  return {
    privateKey: nip19.nsecEncode(sk),
    publicKey: nip19.npubEncode(pk),
  };
}

export function importKeysFromNsec(nsec: string): UserKeys {
  const { type, data } = nip19.decode(nsec.trim());
  if (type !== 'nsec') {
    throw new Error('Invalid nsec format');
  }
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  return {
    privateKey: nip19.nsecEncode(sk),
    publicKey: nip19.npubEncode(pk),
  };
}

export function getKeysFromStorage(): UserKeys | null {
  const stored = localStorage.getItem('nostr_keys');
  if (!stored) return null;
  try {
    return JSON.parse(stored);
  } catch {
    return null;
  }
}

export function saveKeysToStorage(keys: UserKeys): void {
  localStorage.setItem('nostr_keys', JSON.stringify(keys));
}

export function clearKeysFromStorage(): void {
  localStorage.removeItem('nostr_keys');
}

export interface ProfileMetadata {
  name?: string;
  about?: string;
  picture?: string;
  nip05?: string;
  lud16?: string;
}

export function getProfileFromStorage(): ProfileMetadata | null {
  const stored = localStorage.getItem('nostr_profile');
  if (!stored) return null;
  try {
    return JSON.parse(stored);
  } catch {
    return null;
  }
}

export function saveProfileToStorage(profile: ProfileMetadata): void {
  localStorage.setItem('nostr_profile', JSON.stringify(profile));
}

export async function uploadToNostrBuild(file: File): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  
  // Try void.cat first (free, no auth required)
  try {
    const response = await fetch('https://void.cat/upload', {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`void.cat upload failed: ${response.status}`);
    }

    const data = await response.json();
    
    // void.cat returns { ok: true, file: { url: "..." } }
    if (data.ok && data.file && data.file.url) {
      return data.file.url;
    }
    
    throw new Error('Invalid response from void.cat');
  } catch (error) {
    console.error('[NOSTR] void.cat upload failed, trying nostr.build:', error);
    
    // Fallback to nostr.build free tier (v1 API)
    const nostrBuildResponse = await fetch('https://nostr.build/api/upload', {
      method: 'POST',
      body: formData,
    });

    if (!nostrBuildResponse.ok) {
      throw new Error('Failed to upload media to any service');
    }

    const nostrBuildData = await nostrBuildResponse.json();
    
    // nostr.build v1 returns different formats, try to extract URL
    if (nostrBuildData.url) {
      return nostrBuildData.url;
    }
    if (Array.isArray(nostrBuildData) && nostrBuildData[0]) {
      return nostrBuildData[0];
    }
    
    throw new Error('Failed to upload media');
  }
}

export function createCommentEvent(
  privateKeyNsec: string,
  sightingEventId: string,
  content: string,
  replyToCommentId?: string,
  replyToAuthor?: string
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  const unsignedEvent: UnsignedEvent = {
    kind: 1, // Text note (NIP-01)
    created_at: Math.floor(Date.now() / 1000),
    tags: [
      ['e', sightingEventId, '', replyToCommentId ? 'root' : 'reply'], // Root or direct reply
    ],
    content,
    pubkey: pk,
  };
  
  // If replying to a comment (NIP-10 threading)
  if (replyToCommentId) {
    unsignedEvent.tags.push(['e', replyToCommentId, '', 'reply']); // Parent comment
  }
  
  // Add p tags for authors being replied to (NIP-10)
  if (replyToAuthor) {
    unsignedEvent.tags.push(['p', replyToAuthor]);
  }
  
  const finalEvent = finalizeEvent(unsignedEvent, sk);
  
  console.log('[NOSTR] Created comment event:');
  console.log('  - ID:', finalEvent.id);
  console.log('  - Root sighting:', sightingEventId);
  console.log('  - Reply to comment:', replyToCommentId || 'none (top-level)');
  console.log('  - Tags:', JSON.stringify(finalEvent.tags));

  return finalEvent;
}

export function createReactionEvent(
  privateKeyNsec: string,
  sightingEventId: string,
  sightingAuthor: string,
  reactionType: '+' | '-' // + for upvote, - for downvote
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  const unsignedEvent: UnsignedEvent = {
    kind: 7, // Reaction (NIP-25)
    created_at: Math.floor(Date.now() / 1000),
    tags: [
      ['e', sightingEventId],
      ['p', sightingAuthor],
    ],
    content: reactionType,
    pubkey: pk,
  };

  return finalizeEvent(unsignedEvent, sk);
}

export function createProfileEvent(
  privateKeyNsec: string,
  metadata: ProfileMetadata
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  const unsignedEvent: UnsignedEvent = {
    kind: 0, // Profile metadata
    created_at: Math.floor(Date.now() / 1000),
    tags: [],
    content: JSON.stringify(metadata),
    pubkey: pk,
  };

  return finalizeEvent(unsignedEvent, sk);
}

export function createContactListEvent(
  privateKeyNsec: string,
  followedPubkeys: string[]
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  // Create p tags for each followed pubkey (NIP-02)
  const tags = followedPubkeys.map(pubkey => ['p', pubkey]);
  
  const unsignedEvent: UnsignedEvent = {
    kind: 3, // Contact list / Follow list
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content: '', // Can optionally contain relay recommendations
    pubkey: pk,
  };

  return finalizeEvent(unsignedEvent, sk);
}

export function createNewsArticleEvent(
  privateKeyNsec: string,
  url: string,
  comment?: string
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  const tags = [
    ['t', 'melt-app-news'],
    ['url', url],
  ];
  
  // Content is the optional comment, or just the URL if no comment
  const content = comment ? `${comment}\n\n${url}` : url;
  
  const unsignedEvent: UnsignedEvent = {
    kind: 1, // Standard text note
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content,
    pubkey: pk,
  };

  return finalizeEvent(unsignedEvent, sk);
}

export function createGenericPostEvent(
  privateKeyNsec: string,
  content: string,
  location?: string,
  mediaUrl?: string
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  const tags = [
    ['t', 'melt-app-post'],
  ];
  
  // Add location as a simple tag if provided (not geohash, just descriptive)
  if (location) {
    tags.push(['location-desc', location]);
  }
  
  // Add media URL as an 'imeta' tag if provided
  if (mediaUrl) {
    tags.push(['imeta', `url ${mediaUrl}`]);
  }
  
  // Include media URL in content if provided
  const finalContent = mediaUrl 
    ? `${content}\n\n${mediaUrl}`
    : content;
  
  const unsignedEvent: UnsignedEvent = {
    kind: 1, // Standard text note
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content: finalContent,
    pubkey: pk,
  };

  return finalizeEvent(unsignedEvent, sk);
}

export function createSightingEvent(
  privateKeyNsec: string,
  latitude: number,
  longitude: number,
  location: string,
  description: string,
  mediaUrl?: string,
  spottingTimestamp?: number
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  // Encode coordinates as geohash (precision 9 gives ~4.8m x 4.8m accuracy)
  const geoHash = encodeGeohash(latitude, longitude, 9);
  
  const tags = [
    ['t', 'melt-app-sighting'],
    ['g', geoHash],
    ['location', `${latitude},${longitude}`],
    ['location-desc', location],
  ];
  
  // Add spotting-time tag if provided
  if (spottingTimestamp) {
    tags.push(['spotting-time', spottingTimestamp.toString()]);
  }
  
  // Add media URL as an 'imeta' tag if provided (NIP-92 image metadata)
  if (mediaUrl) {
    tags.push(['imeta', `url ${mediaUrl}`]);
  }
  
  // Include media URL in content if provided
  const content = mediaUrl 
    ? `${description || 'Bird spotted!'}\n\n${mediaUrl}`
    : description || 'Bird spotted!';
  
  const unsignedEvent: UnsignedEvent = {
    kind: 1, // Standard text note - accepted by all relays!
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content,
    pubkey: pk,
  };

  return finalizeEvent(unsignedEvent, sk);
}

export function createEncounterEvent(
  privateKeyNsec: string,
  latitude: number,
  longitude: number,
  location: string,
  description: string,
  mediaUrl?: string,
  videoUrl?: string,
  spottingTimestamp?: number
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  // Encode coordinates as geohash (precision 9 gives ~4.8m x 4.8m accuracy)
  const geoHash = encodeGeohash(latitude, longitude, 9);
  
  const tags = [
    ['t', 'melt-app-encounter'],
    ['g', geoHash],
    ['location', `${latitude},${longitude}`],
    ['location-desc', location],
  ];
  
  // Add spotting-time tag if provided
  if (spottingTimestamp) {
    tags.push(['spotting-time', spottingTimestamp.toString()]);
  }
  
  // Add media URL as an 'imeta' tag if provided (NIP-92 image metadata)
  if (mediaUrl) {
    tags.push(['imeta', `url ${mediaUrl}`]);
  }
  
  // Add video URL as a tag if provided
  if (videoUrl) {
    tags.push(['video-url', videoUrl]);
  }
  
  // Include media URL in content if provided
  const content = mediaUrl 
    ? `${description || 'ICE encounter reported'}\n\n${mediaUrl}`
    : description || 'ICE encounter reported';
  
  const unsignedEvent: UnsignedEvent = {
    kind: 1,
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content,
    pubkey: pk,
  };

  return finalizeEvent(unsignedEvent, sk);
}

export function createDetentionEvent(
  privateKeyNsec: string,
  latitude: number,
  longitude: number,
  location: string,
  description: string,
  numberOfDetainees: number,
  criminalPercentage: number,
  mediaUrl?: string
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  // Encode coordinates as geohash (precision 9 gives ~4.8m x 4.8m accuracy)
  const geoHash = encodeGeohash(latitude, longitude, 9);
  
  const tags = [
    ['t', 'melt-app-detention'],
    ['g', geoHash],
    ['location', `${latitude},${longitude}`],
    ['location-desc', location],
    ['detainees', numberOfDetainees.toString()],
    ['non-criminal-percentage', criminalPercentage.toString()],
  ];
  
  // Add media URL as an 'imeta' tag if provided (NIP-92 image metadata)
  if (mediaUrl) {
    tags.push(['imeta', `url ${mediaUrl}`]);
  }
  
  // Include media URL in content if provided
  const content = mediaUrl 
    ? `${description}\n\n${mediaUrl}`
    : description;
  
  const unsignedEvent: UnsignedEvent = {
    kind: 1,
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content,
    pubkey: pk,
  };

  return finalizeEvent(unsignedEvent, sk);
}

export async function publishToRelays(event: Event, relays: string[]): Promise<void> {
  const pool = getPool();
  
  console.log('========================================');
  console.log('[NOSTR] RAW EVENT BEING PUBLISHED:');
  console.log(JSON.stringify(event, null, 2));
  console.log('========================================');
  
  try {
    // Publish to all relays, but don't fail if some relays reject
    const publishPromises = relays.map(async (relay) => {
      try {
        console.log(`[NOSTR] Publishing to ${relay}...`);
        await pool.publish([relay], event);
        console.log(`[NOSTR] ✅ Successfully published to ${relay}`);
      } catch (error) {
        console.warn(`[NOSTR] ❌ Failed to publish to ${relay}:`, error);
        // Don't throw - allow other relays to succeed
      }
    });

    // Race between completion and timeout, but don't reject on timeout
    const timeout = new Promise<string>((resolve) => 
      setTimeout(() => resolve('timeout'), 10000)
    );
    
    const result = await Promise.race([
      Promise.allSettled(publishPromises).then(() => 'completed'),
      timeout
    ]);
    
    if (result === 'timeout') {
      console.warn('[NOSTR] ⏱️ Publishing timed out after 10 seconds (some relays may still be publishing)');
    } else {
      console.log('[NOSTR] ✅ Publishing complete');
    }
  } catch (error) {
    console.warn('[NOSTR] ❌ Unexpected error during publishing:', error);
    // Don't throw - we still want to save to backend even if relay publishing fails
  }
  // Don't close the shared pool
}

export function subscribeToSightings(
  relays: string[],
  onEvent: (event: NostrEvent) => void,
  onEose?: () => void
): () => void {
  const pool = getPool();
  
  try {
    // Match debugger filter exactly: kinds [1] + #t tag
    const filters = [
      {
        kinds: [1],
        '#t': ['melt-app-sighting'],
        limit: 500,  // Increased to fetch more historical posts
      },
    ];

    console.log('========================================');
    console.log('[NOSTR] SUBSCRIBING TO SIGHTINGS');
    console.log('[NOSTR] Relays:', relays);
    console.log('[NOSTR] Filter (matching debugger):', JSON.stringify(filters[0]));
    console.log('[NOSTR] Full filters array:', JSON.stringify(filters, null, 2));
    console.log('========================================');
    
    let eventCount = 0;
    let taggedEventCount = 0;
    const seenEvents = new Set<string>();
    
    console.log('[NOSTR] Creating subscription with pool:', pool);
    console.log('[NOSTR] Relays count:', relays.length);
    console.log('[NOSTR] Filters:', JSON.stringify(filters, null, 2));
    
    const sub = pool.subscribeMany(
      relays,
      filters as any,
      {
        onevent(event) {
          console.log('\n🔥🔥🔥 [NOSTR] onevent CALLED! 🔥🔥🔥');
          console.log('[NOSTR] Raw event received, ID:', event.id);
          
          // Deduplicate across all relays
          if (seenEvents.has(event.id)) {
            console.log('[NOSTR] ⏭️ Skipping duplicate event:', event.id);
            return;
          }
          seenEvents.add(event.id);
          
          eventCount++;
          
          // Since relay filter already checked for melt-app-sighting tag,
          // just log and pass ALL events through - let parseNostrEvent handle validation
          taggedEventCount++;
          console.log(`\n[NOSTR] 📍 Event #${taggedEventCount} received:`, event.id);
          console.log('[NOSTR] Event kind:', event.kind);
          console.log('[NOSTR] Event tags:', JSON.stringify(event.tags));
          console.log('[NOSTR] Event content preview:', event.content.slice(0, 100));
          console.log('[NOSTR] Event pubkey:', event.pubkey.slice(0, 16) + '...');
          console.log('[NOSTR] Event created:', new Date(event.created_at * 1000).toLocaleString());
          
          // Check for specific tags
          const hasGeoTag = event.tags.some(tag => tag[0] === 'g');
          const hasLocationTag = event.tags.some(tag => tag[0] === 'location');
          const hasLocationDescTag = event.tags.some(tag => tag[0] === 'location-desc');
          const hasMeltTag = event.tags.some(tag => tag[0] === 't' && tag[1] === 'melt-app-sighting');
          console.log('[NOSTR] Tag presence:', { hasGeoTag, hasLocationTag, hasLocationDescTag, hasMeltTag });
          
          console.log(`[NOSTR] ✅ About to call onEvent handler...`);
          console.log('[NOSTR] onEvent function exists:', typeof onEvent === 'function');
          
          try {
            onEvent(event as NostrEvent);
            console.log('[NOSTR] ✅ onEvent handler called successfully');
          } catch (error) {
            console.error('[NOSTR] ❌ Error calling onEvent handler:', error);
          }
        },
        oneose() {
          console.log(`\n========================================`);
          console.log(`🏁🏁🏁 [NOSTR] ✅ EOSE - End of stored events 🏁🏁🏁`);
          console.log(`[NOSTR] Total unique events received: ${eventCount}`);
          console.log(`[NOSTR] Events with melt-app-sighting tag: ${taggedEventCount}`);
          console.log(`[NOSTR] All ${taggedEventCount} events passed to handler`);
          console.log(`[NOSTR] (parseNostrEvent will validate and filter invalid ones)`);
          console.log(`[NOSTR] Seen events cache size: ${seenEvents.size}`);
          console.log(`[NOSTR] onEose callback exists:`, typeof onEose === 'function');
          console.log(`========================================`);
          
          if (eventCount === 0) {
            console.log('[NOSTR] ⚠️ No events received from relays!');
          } else if (taggedEventCount === 0) {
            console.log('[NOSTR] ⚠️ No events with melt-app-sighting tag found');
            console.log('[NOSTR] Try posting the first sighting!');
            console.log('[NOSTR] Make sure your event has tag: ["t", "melt-app-sighting"]');
          }
          
          if (onEose) {
            console.log('[NOSTR] Calling onEose callback...');
            try {
              onEose();
              console.log('[NOSTR] ✅ onEose callback completed');
            } catch (error) {
              console.error('[NOSTR] ❌ Error in onEose callback:', error);
            }
          } else {
            console.log('[NOSTR] ⚠️ No onEose callback provided');
          }
        },
      }
    );

    return () => {
      try {
        console.log('[NOSTR] Closing subscription');
        sub.close();
        // Don't close the shared pool
      } catch (e) {
        console.warn('Error closing NOSTR subscription:', e);
      }
    };
  } catch (e) {
    console.error('[NOSTR] Error subscribing to NOSTR relays:', e);
    return () => {};
  }
}

export function subscribeToEncounters(
  relays: string[],
  onEvent: (event: NostrEvent) => void,
  onEose?: () => void
): () => void {
  const pool = getPool();
  
  try {
    const filters = [
      {
        kinds: [1],
        '#t': ['melt-app-encounter'],
        limit: 500,
      },
    ];

    console.log('[NOSTR] Subscribing to ICE encounters');
    console.log('[NOSTR] Filter:', JSON.stringify(filters[0]));
    
    let eventCount = 0;
    const seenEvents = new Set<string>();
    
    const sub = pool.subscribeMany(
      relays,
      filters as any,
      {
        onevent(event) {
          if (seenEvents.has(event.id)) {
            return;
          }
          seenEvents.add(event.id);
          
          eventCount++;
          console.log(`[NOSTR] ICE encounter #${eventCount} received:`, event.id);
          
          onEvent(event as NostrEvent);
        },
        oneose() {
          console.log(`[NOSTR] End of stored encounters - Total: ${eventCount}`);
          onEose?.();
        },
      }
    );

    return () => {
      try {
        sub.close();
      } catch (e) {
        console.warn('Error closing encounter subscription:', e);
      }
    };
  } catch (e) {
    console.error('[NOSTR] Error subscribing to encounters:', e);
    return () => {};
  }
}

export function subscribeToDetentionCenters(
  relays: string[],
  onEvent: (event: NostrEvent) => void,
  onEose?: () => void
): () => void {
  const pool = getPool();
  
  try {
    const filters = [
      {
        kinds: [1],
        '#t': ['melt-app-detention'],
        limit: 500,
      },
    ];

    console.log('[NOSTR] Subscribing to detention centers');
    console.log('[NOSTR] Filter:', JSON.stringify(filters[0]));
    
    let eventCount = 0;
    const seenEvents = new Set<string>();
    
    const sub = pool.subscribeMany(
      relays,
      filters as any,
      {
        onevent(event) {
          if (seenEvents.has(event.id)) {
            return;
          }
          seenEvents.add(event.id);
          
          eventCount++;
          console.log(`[NOSTR] Detention center #${eventCount} received:`, event.id);
          
          onEvent(event as NostrEvent);
        },
        oneose() {
          console.log(`[NOSTR] End of stored detention centers - Total: ${eventCount}`);
          onEose?.();
        },
      }
    );

    return () => {
      try {
        sub.close();
      } catch (e) {
        console.warn('Error closing detention center subscription:', e);
      }
    };
  } catch (e) {
    console.error('[NOSTR] Error subscribing to detention centers:', e);
    return () => {};
  }
}

export function subscribeToGenericPosts(
  relays: string[],
  onEvent: (event: NostrEvent) => void,
  onEose?: () => void
): () => void {
  const pool = getPool();
  
  try {
    const filters = [
      {
        kinds: [1],
        '#t': ['melt-app-post'],
        limit: 500,
      },
    ];

    console.log('[NOSTR] Subscribing to generic posts');
    console.log('[NOSTR] Filter:', JSON.stringify(filters[0]));
    
    let eventCount = 0;
    const seenEvents = new Set<string>();
    
    const sub = pool.subscribeMany(
      relays,
      filters as any,
      {
        onevent(event) {
          if (seenEvents.has(event.id)) {
            return;
          }
          seenEvents.add(event.id);
          
          eventCount++;
          console.log(`[NOSTR] Generic post #${eventCount} received:`, event.id);
          
          onEvent(event as NostrEvent);
        },
        oneose() {
          console.log(`[NOSTR] End of stored posts - Total: ${eventCount}`);
          onEose?.();
        },
      }
    );

    return () => {
      try {
        sub.close();
      } catch (e) {
        console.warn('Error closing post subscription:', e);
      }
    };
  } catch (e) {
    console.error('[NOSTR] Error subscribing to posts:', e);
    return () => {};
  }
}

export function subscribeToNewsArticles(
  relays: string[],
  onEvent: (event: NostrEvent) => void,
  onEose?: () => void
): () => void {
  const pool = getPool();
  
  try {
    const filters = [
      {
        kinds: [1],
        '#t': ['melt-app-news'],
        limit: 500,
      },
    ];

    console.log('[NOSTR] Subscribing to news articles');
    console.log('[NOSTR] Filter:', JSON.stringify(filters[0]));
    
    let eventCount = 0;
    const seenEvents = new Set<string>();
    
    const sub = pool.subscribeMany(
      relays,
      filters as any,
      {
        onevent(event) {
          if (seenEvents.has(event.id)) {
            return;
          }
          seenEvents.add(event.id);
          
          eventCount++;
          console.log(`[NOSTR] News article #${eventCount} received:`, event.id);
          
          onEvent(event as NostrEvent);
        },
        oneose() {
          console.log(`[NOSTR] End of stored news articles - Total: ${eventCount}`);
          onEose?.();
        },
      }
    );

    return () => {
      try {
        sub.close();
      } catch (e) {
        console.warn('Error closing news article subscription:', e);
      }
    };
  } catch (e) {
    console.error('[NOSTR] Error subscribing to news articles:', e);
    return () => {};
  }
}

export function subscribeToComments(
  relays: string[],
  sightingEventId: string,
  onEvent: (event: NostrEvent) => void,
  onEose?: () => void
): () => void {
  const pool = getPool();
  
  try {
    // Subscribe to kind 1 (comments) that reply to the sighting event
    const filters = [
      {
        kinds: [1],
        '#e': [sightingEventId], // Events that reference this sighting
        limit: 500, // Increased limit to fetch more comments
      },
    ] as const;

    console.log('[NOSTR] Subscribing to comments for event:', sightingEventId);
    console.log('[NOSTR] Comment filter:', JSON.stringify(filters[0]));
    
    let commentCount = 0;
    const seenComments = new Set<string>();
    
    const sub = pool.subscribeMany(
      relays,
      filters as any,
      {
        onevent(event) {
          if (seenComments.has(event.id)) {
            console.log('[NOSTR] Skipping duplicate comment:', event.id);
            return;
          }
          seenComments.add(event.id);
          commentCount++;
          
          console.log(`[NOSTR] Received comment #${commentCount}:`, event.id);
          console.log('[NOSTR] Comment tags:', JSON.stringify(event.tags));
          console.log('[NOSTR] Comment content preview:', event.content.slice(0, 50));
          
          onEvent(event as NostrEvent);
        },
        oneose() {
          console.log(`[NOSTR] End of stored comments - Total: ${commentCount}`);
          onEose?.();
        },
      }
    );

    return () => {
      try {
        sub.close();
        // Don't close the shared pool
      } catch (e) {
        console.warn('Error closing comment subscription:', e);
      }
    };
  } catch (e) {
    console.error('[NOSTR] Error subscribing to comments:', e);
    return () => {};
  }
}

export function subscribeToReactions(
  relays: string[],
  sightingEventId: string,
  onEvent: (event: NostrEvent) => void,
  onEose?: () => void
): () => void {
  const pool = getPool();
  
  try {
    // Subscribe to kind 7 (reactions) that reference the sighting event
    const filters = [
      {
        kinds: [7],
        '#e': [sightingEventId], // Events that reference this sighting
        limit: 500,
      },
    ] as const;

    console.log('[NOSTR] Subscribing to reactions for event:', sightingEventId);
    
    const sub = pool.subscribeMany(
      relays,
      filters as any,
      {
        onevent(event) {
          console.log('[NOSTR] Received reaction:', event.id, event.content);
          onEvent(event as NostrEvent);
        },
        oneose() {
          console.log('[NOSTR] End of stored reactions');
          onEose?.();
        },
      }
    );

    return () => {
      try {
        sub.close();
        // Don't close the shared pool
      } catch (e) {
        console.warn('Error closing reaction subscription:', e);
      }
    };
  } catch (e) {
    console.error('[NOSTR] Error subscribing to reactions:', e);
    return () => {};
  }
}

export function subscribeToProfiles(
  relays: string[],
  pubkeys: string[],
  onEvent: (event: NostrEvent) => void,
  onEose?: () => void
): () => void {
  const pool = getPool();
  
  try {
    // Subscribe to kind 0 (profile metadata) for specified pubkeys
    // Get only the most recent profile for each pubkey
    const filters = [
      {
        kinds: [0],
        authors: pubkeys,
        limit: 100, // Limit per relay to avoid overwhelming
      },
    ] as const;

    console.log('[NOSTR] Subscribing to profiles for', pubkeys.length, 'pubkeys');
    
    const sub = pool.subscribeMany(
      relays,
      filters as any,
      {
        onevent(event) {
          console.log('[NOSTR] Received profile for:', event.pubkey.slice(0, 8), 'timestamp:', new Date(event.created_at * 1000).toISOString());
          onEvent(event as NostrEvent);
        },
        oneose() {
          console.log('[NOSTR] End of stored profiles');
          onEose?.();
        },
      }
    );

    return () => {
      try {
        sub.close();
        // Don't close the shared pool
      } catch (e) {
        console.warn('Error closing profile subscription:', e);
      }
    };
  } catch (e) {
    console.error('[NOSTR] Error subscribing to profiles:', e);
    return () => {};
  }
}

export function subscribeToContactList(
  relays: string[],
  userPubkey: string,
  onEvent: (event: NostrEvent) => void,
  onEose?: () => void
): () => void {
  const pool = getPool();
  
  try {
    // Subscribe to kind 3 (contact list) for this user
    const filters = [
      {
        kinds: [3],
        authors: [userPubkey],
        limit: 1,
      },
    ] as const;

    console.log('[NOSTR] Subscribing to contact list for:', userPubkey);
    
    const sub = pool.subscribeMany(
      relays,
      filters as any,
      {
        onevent(event) {
          console.log('[NOSTR] Received contact list:', event.id);
          onEvent(event as NostrEvent);
        },
        oneose() {
          console.log('[NOSTR] End of stored contact lists');
          onEose?.();
        },
      }
    );

    return () => {
      try {
        sub.close();
        // Don't close the shared pool
      } catch (e) {
        console.warn('Error closing contact list subscription:', e);
      }
    };
  } catch (e) {
    console.error('[NOSTR] Error subscribing to contact list:', e);
    return () => {};
  }
}

export function parseNostrEvent(event: NostrEvent): {
  latitude: number;
  longitude: number;
  location: string;
  description: string;
  mediaUrl?: string;
  videoUrl?: string;
  spottingTime?: number;
  tags?: string[];
  numberOfDetainees?: number;
  criminalPercentage?: number;
} | null {
  console.log('\n[parseNostrEvent] 🔍 Parsing event:', event.id.slice(0, 8));
  console.log('[parseNostrEvent] Event tags:', JSON.stringify(event.tags));
  console.log('[parseNostrEvent] Event content preview:', event.content.slice(0, 100));
  
  try {
    const geoTag = event.tags.find(tag => tag[0] === 'g');
    const locationTag = event.tags.find(tag => tag[0] === 'location');
    const locationDescTag = event.tags.find(tag => tag[0] === 'location-desc');
    const imetaTag = event.tags.find(tag => tag[0] === 'imeta');
    const spottingTimeTag = event.tags.find(tag => tag[0] === 'spotting-time');
    const videoUrlTag = event.tags.find(tag => tag[0] === 'video-url');
    const detaineesTag = event.tags.find(tag => tag[0] === 'detainees');
    const criminalPercentageTag = event.tags.find(tag => tag[0] === 'non-criminal-percentage');
    
    // Extract 't' tags (hashtags)
    const tags = event.tags
      .filter(tag => tag[0] === 't' && tag[1])
      .map(tag => tag[1]);
    
    console.log('[parseNostrEvent] Tags found:', {
      geoTag: geoTag?.[1],
      locationTag: locationTag?.[1],
      locationDescTag: locationDescTag?.[1],
      hasImeta: !!imetaTag,
      tags: tags
    });
    
    // Try to get location from either 'location' tag or 'g' tag
    let lat: number, lon: number;
    
    if (locationTag) {
      // New format: location tag has lat,long
      console.log('[parseNostrEvent] Trying location tag:', locationTag[1]);
      const coords = locationTag[1].split(',').map(Number);
      if (coords.length === 2 && !isNaN(coords[0]) && !isNaN(coords[1])) {
        [lat, lon] = coords;
        console.log('[parseNostrEvent] ✅ Got coords from location tag:', lat, lon);
      } else {
        console.log('[parseNostrEvent] ❌ Location tag invalid format:', locationTag[1]);
        return null;
      }
    } else if (geoTag) {
      // Try to decode geohash
      console.log('[parseNostrEvent] Attempting to decode geohash:', geoTag[1]);
      const decoded = decodeGeohash(geoTag[1]);
      if (decoded) {
        console.log('[parseNostrEvent] ✅ Geohash decoded successfully:', decoded);
        lat = decoded.latitude;
        lon = decoded.longitude;
      } else {
        console.log('[parseNostrEvent] ❌ Geohash decode failed, trying comma format');
        // If geohash decode fails, try old format with comma-separated coords
        if (geoTag[1].includes(',')) {
          const coords = geoTag[1].split(',').map(Number);
          if (coords.length === 2 && !isNaN(coords[0]) && !isNaN(coords[1])) {
            [lat, lon] = coords;
            console.log('[parseNostrEvent] ✅ Got coords from comma format:', lat, lon);
          } else {
            console.log('[parseNostrEvent] ❌ Comma format invalid');
            return null;
          }
        } else {
          console.log('[parseNostrEvent] ❌ No valid coordinate format found');
          return null;
        }
      }
    } else {
      // No valid location data
      console.log('[parseNostrEvent] ❌ Event has no valid location data (no g or location tag) - rejecting');
      return null;
    }
    
    // Get description from location-desc tag or fallback to content
    const location = locationDescTag?.[1] || event.content.slice(0, 100) || 'Unknown location';
    
    // Extract media URL from imeta tag, url tag (Blossom), or content
    let mediaUrl: string | undefined;
    
    // Check for 'url' tag first (used by Blossom uploads)
    const urlTag = event.tags.find(tag => tag[0] === 'url');
    if (urlTag && urlTag[1]) {
      mediaUrl = urlTag[1];
      console.log('[parseNostrEvent] Found media URL in url tag:', mediaUrl);
    } 
    // Fallback to imeta tag (older format)
    else if (imetaTag) {
      const urlMatch = imetaTag[1].match(/url\s+(\S+)/);
      if (urlMatch) {
        mediaUrl = urlMatch[1];
        console.log('[parseNostrEvent] Found media URL in imeta tag:', mediaUrl);
      }
    }
    // Last resort: extract URL from content  
    else {
      const urlMatch = event.content.match(/https?:\/\/\S+\.(jpg|jpeg|png|gif|webp|mp4|webm|mov)/i);
      if (urlMatch) {
        mediaUrl = urlMatch[0];
        console.log('[parseNostrEvent] Found media URL in content:', mediaUrl);
      }
    }
    
    // Parse spotting time if available
    let spottingTime: number | undefined;
    if (spottingTimeTag && spottingTimeTag[1]) {
      const parsed = parseInt(spottingTimeTag[1]);
      if (!isNaN(parsed)) {
        spottingTime = parsed;
      }
    }
    
    // Clean up description: remove media URL if it's present
    let description = event.content;
    if (mediaUrl && description.includes(mediaUrl)) {
      description = description.replace(mediaUrl, '').trim();
      // Also remove common URL separators (newlines, etc.)
      description = description.replace(/\n\s*\n+$/, '').trim();
      console.log('[parseNostrEvent] Removed media URL from description');
    }
    
    // Parse detention center fields
    let numberOfDetainees: number | undefined;
    if (detaineesTag && detaineesTag[1]) {
      const parsed = parseInt(detaineesTag[1]);
      if (!isNaN(parsed)) {
        numberOfDetainees = parsed;
      }
    }
    
    let criminalPercentage: number | undefined;
    if (criminalPercentageTag && criminalPercentageTag[1]) {
      const parsed = parseInt(criminalPercentageTag[1]);
      if (!isNaN(parsed)) {
        criminalPercentage = parsed;
      }
    }
    
    const result = {
      latitude: lat,
      longitude: lon,
      location,
      description,
      mediaUrl,
      videoUrl: videoUrlTag?.[1],
      spottingTime,
      tags: tags.length > 0 ? tags : undefined,
      numberOfDetainees,
      criminalPercentage,
    };
    
    console.log('[parseNostrEvent] ✅ Successfully parsed:', {
      id: event.id.slice(0, 8),
      lat: lat.toFixed(4),
      lon: lon.toFixed(4),
      location: location.slice(0, 50)
    });
    
    return result;
  } catch (error) {
    console.error('[parseNostrEvent] ❌ Error parsing event:', event.id, error);
    return null;
  }
}

export function formatPublicKey(pubkey: string): string {
  if (pubkey.startsWith('npub')) {
    return pubkey.slice(0, 12) + '...' + pubkey.slice(-4);
  }
  return pubkey.slice(0, 8) + '...' + pubkey.slice(-4);
}

/**
 * Create a deletion event following NIP-09
 * @param privateKeyNsec - User's private key
 * @param eventId - ID of the event to delete
 * @param reason - Optional reason for deletion
 * @returns Signed deletion event
 */
export function createDeleteEvent(
  privateKeyNsec: string,
  eventId: string,
  reason?: string
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  const unsignedEvent: UnsignedEvent = {
    kind: 5, // Deletion event (NIP-09)
    created_at: Math.floor(Date.now() / 1000),
    tags: [
      ['e', eventId], // Event to delete
    ],
    content: reason || '', // Optional reason
    pubkey: pk,
  };

  const finalEvent = finalizeEvent(unsignedEvent, sk);
  
  console.log('[NOSTR] Created deletion event:');
  console.log('  - Deletion ID:', finalEvent.id);
  console.log('  - Target event:', eventId);
  console.log('  - Reason:', reason || 'none');

  return finalEvent;
}

/**
 * Create a report event following NIP-56
 * @param privateKeyNsec - Reporter's private key
 * @param reportedEventId - ID of the event being reported
 * @param reportedPubkey - Pubkey of the author being reported
 * @param reportType - Type of report: "nudity" | "profanity" | "illegal" | "spam" | "impersonation" | "other"
 * @param additionalInfo - Optional additional information about the report
 * @returns Signed report event
 */
export function createReportEvent(
  privateKeyNsec: string,
  reportedEventId: string,
  reportedPubkey: string,
  reportType: 'nudity' | 'profanity' | 'illegal' | 'spam' | 'impersonation' | 'other',
  additionalInfo?: string
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  const unsignedEvent: UnsignedEvent = {
    kind: 1984, // Report event (NIP-56)
    created_at: Math.floor(Date.now() / 1000),
    tags: [
      ['e', reportedEventId],
      ['p', reportedPubkey],
      ['report', reportType],
    ],
    content: additionalInfo || '',
    pubkey: pk,
  };

  const finalEvent = finalizeEvent(unsignedEvent, sk);
  
  console.log('[NOSTR] Created report event:');
  console.log('  - Report ID:', finalEvent.id);
  console.log('  - Target event:', reportedEventId);
  console.log('  - Target pubkey:', reportedPubkey);
  console.log('  - Report type:', reportType);

  return finalEvent;
}

/**
 * Subscribe to report events for content moderation
 * @param relays - Relay URLs to subscribe to
 * @param onEvent - Callback when a report is received
 * @param onEose - Optional callback when stored events are exhausted
 * @returns Unsubscribe function
 */
export function subscribeToReports(
  relays: string[],
  onEvent: (event: NostrEvent) => void,
  onEose?: () => void
): () => void {
  const pool = getPool();
  
  try {
    // Subscribe to kind 1984 (reports)
    const filters = [
      {
        kinds: [1984],
        limit: 1000, // Get recent reports
      },
    ] as const;

    console.log('[NOSTR] Subscribing to reports (NIP-56)');
    
    let reportCount = 0;
    const seenReports = new Set<string>();
    
    const sub = pool.subscribeMany(
      relays,
      filters as any,
      {
        onevent(event) {
          if (seenReports.has(event.id)) {
            return;
          }
          seenReports.add(event.id);
          
          reportCount++;
          console.log(`[NOSTR] Report #${reportCount} received:`, event.id);
          
          onEvent(event as NostrEvent);
        },
        oneose() {
          console.log(`[NOSTR] End of stored reports - Total: ${reportCount}`);
          onEose?.();
        },
      }
    );

    return () => {
      try {
        sub.close();
      } catch (e) {
        console.warn('Error closing report subscription:', e);
      }
    };
  } catch (e) {
    console.error('[NOSTR] Error subscribing to reports:', e);
    return () => {};
  }
}

/**
 * Create an encrypted gift-wrapped DM following NIP-17
 * @param senderPrivateKey - Sender's private key (nsec)
 * @param recipientPublicKey - Recipient's public key (hex or npub)
 * @param message - Message content
 * @param powDifficulty - PoW difficulty (0 to disable, or relay requirement)
 * @param onProgress - Optional callback for PoW mining progress
 * @returns Gift-wrapped event ready to publish
 */
export async function createGiftWrappedDM(
  senderPrivateKey: string,
  recipientPublicKey: string,
  message: string,
  powDifficulty: number = 0,
  onProgress?: (status: string) => void
): Promise<Event> {
  const { encrypt, getConversationKey } = await import('nostr-tools/nip44');
  
  // Decode keys
  const { type: senderType, data: senderSk } = nip19.decode(senderPrivateKey);
  if (senderType !== 'nsec') throw new Error('Invalid sender private key format');
  const senderPk = getPublicKey(senderSk as Uint8Array);
  
  let recipientPkHex = recipientPublicKey;
  if (recipientPublicKey.startsWith('npub')) {
    const { data } = nip19.decode(recipientPublicKey);
    recipientPkHex = data as string;
  }
  
  console.log('[NIP-17] Creating DM from', senderPk.slice(0, 8), 'to', recipientPkHex.slice(0, 8));
  
  // Randomize timestamp for privacy (up to 2 days in past)
  const randomTimestamp = () => {
    const now = Math.floor(Date.now() / 1000);
    const twoDays = 2 * 24 * 60 * 60;
    return now - Math.floor(Math.random() * twoDays);
  };
  
  // Step 1: Create unsigned rumor (kind 14)
  // CRITICAL: No 'id' or 'sig' fields - completely unsigned
  const rumor = {
    pubkey: senderPk,
    created_at: Math.floor(Date.now() / 1000),
    kind: 14,
    tags: [['p', recipientPkHex]],
    content: message,
  };
  
  // Step 2: Encrypt rumor and wrap in seal (kind 13)
  const rumorKey = getConversationKey(senderSk as Uint8Array, recipientPkHex);
  const encryptedRumor = encrypt(JSON.stringify(rumor), rumorKey);
  
  const sealEvent: UnsignedEvent = {
    kind: 13,
    pubkey: senderPk,
    created_at: randomTimestamp(),
    tags: [],
    content: encryptedRumor,
  };
  
  const signedSeal = finalizeEvent(sealEvent, senderSk as Uint8Array);
  console.log('[NIP-17] Seal created:', signedSeal.id);
  
  // Step 3: Create ephemeral key for gift wrap
  const ephemeralSk = generateSecretKey();
  const ephemeralPk = getPublicKey(ephemeralSk);
  
  // Step 4: Encrypt seal with ephemeral key
  const wrapKey = getConversationKey(ephemeralSk, recipientPkHex);
  const encryptedSeal = encrypt(JSON.stringify(signedSeal), wrapKey);
  
  // Step 5: Create gift wrap (kind 1059) with PoW if needed
  const giftWrapEvent: UnsignedEvent = {
    kind: 1059,
    pubkey: ephemeralPk,
    created_at: randomTimestamp(),
    tags: [['p', recipientPkHex]],
    content: encryptedSeal,
  };
  
  let signedGiftWrap: Event;
  if (powDifficulty > 0) {
    onProgress?.(`Mining ${powDifficulty} bits of proof-of-work (this may take several minutes)...`);
    console.log(`[NIP-17] Mining ${powDifficulty} bits of PoW for gift wrap...`);
    console.warn(`[NIP-17] ⚠️  This will block the browser for ~${Math.pow(2, powDifficulty - 20)} seconds`);
    
    const startTime = Date.now();
    signedGiftWrap = nip13.minePow(giftWrapEvent, powDifficulty);
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    const actualPoW = nip13.getPow(signedGiftWrap.id);
    
    console.log(`[NIP-17] ✅ Mined ${actualPoW} bits in ${elapsed}s`);
    onProgress?.(`Message encrypted and ready to send`);
  } else {
    signedGiftWrap = finalizeEvent(giftWrapEvent, ephemeralSk);
  }
  
  console.log('[NIP-17] Gift wrap created:', signedGiftWrap.id);
  
  return signedGiftWrap;
}

/**
 * Subscribe to incoming gift-wrapped DMs (NIP-17)
 * @param relays - Relay URLs to subscribe to
 * @param userPrivateKey - User's private key (nsec) to decrypt messages
 * @param onMessage - Callback when a DM is received
 * @returns Unsubscribe function
 */
export function subscribeToGiftWrappedDMs(
  relays: string[],
  userPrivateKey: string,
  onMessage: (message: { from: string; content: string; timestamp: number }) => void
): () => void {
  const pool = getPool();
  
  const { type, data: userSk } = nip19.decode(userPrivateKey);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  const userPk = getPublicKey(userSk as Uint8Array);
  
  console.log('[NIP-17] Subscribing to DMs for:', userPk.slice(0, 8));
  
  try {
    const filters = [
      {
        kinds: [1059],
        '#p': [userPk],
        limit: 100,
      },
    ];
    
    const sub = pool.subscribeMany(
      relays,
      filters as any,
      {
        async onevent(event) {
          console.log('[NIP-17] Received gift wrap:', event.id);
          
          try {
            const { decrypt, getConversationKey } = await import('nostr-tools/nip44');
            
            // Unwrap: decrypt seal using ephemeral key
            const wrapKey = getConversationKey(
              userSk as Uint8Array,
              event.pubkey // ephemeral
            );
            
            const sealStr = decrypt(event.content, wrapKey);
            const seal = JSON.parse(sealStr);
            
            if (seal.kind !== 13) {
              console.error('[NIP-17] Invalid seal kind:', seal.kind);
              return;
            }
            
            // Unseal: decrypt rumor using sender's key
            const rumorKey = getConversationKey(
              userSk as Uint8Array,
              seal.pubkey // sender
            );
            
            const rumorStr = decrypt(seal.content, rumorKey);
            const rumor = JSON.parse(rumorStr);
            
            if (rumor.kind !== 14) {
              console.error('[NIP-17] Invalid rumor kind:', rumor.kind);
              return;
            }
            
            // Verify authenticity: seal and rumor must have same pubkey
            if (seal.pubkey !== rumor.pubkey) {
              console.error('[NIP-17] SECURITY: Pubkey mismatch! Possible impersonation.');
              return;
            }
            
            console.log('[NIP-17] Valid DM from:', rumor.pubkey.slice(0, 8));
            
            onMessage({
              from: rumor.pubkey,
              content: rumor.content,
              timestamp: rumor.created_at,
            });
            
          } catch (error) {
            console.error('[NIP-17] Decryption error:', error);
          }
        },
        oneose() {
          console.log('[NIP-17] EOSE');
        },
      }
    );

    return () => {
      try {
        sub.close();
      } catch (e) {
        console.warn('[NIP-17] Error closing subscription:', e);
      }
    };
  } catch (e) {
    console.error('[NIP-17] Subscription error:', e);
    return () => {};
  }
}

// ============================================================================
// BLOSSOM PROTOCOL INTEGRATION (NIP-94 File Storage)
// ============================================================================

export const BLOSSOM_SERVERS = [
  'https://blossom.primal.net',
  'https://blossom.nostr.build',
  // 'https://cdn.satellite.earth', paid
];

export interface BlossomUploadResult {
  url: string;
  sha256: string;
  size: number;
  type: string;
  mirrors: string[];
}

async function calculateSHA256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function createBlossomAuthEvent(
  privateKeyNsec: string,
  url: string,
  method: string,
  sha256?: string
): string {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  // Calculate expiration timestamp (3 years from now)
  const now = Math.floor(Date.now() / 1000);
  const threeYearsInSeconds = 3 * 365 * 24 * 60 * 60; // 94,608,000 seconds
  const expiration = now + threeYearsInSeconds;
  
  const tags: string[][] = [
    ['u', url],
    ['method', method],
    ['t', 'upload'], // ✅ FIXED: Added required action tag
    ['expiration', expiration.toString()], // ✅ FIXED: Added required expiration tag
  ];
  
  if (sha256) {
    tags.push(['x', sha256]);
  }
  
  const unsignedEvent: UnsignedEvent = {
    kind: 24242,
    created_at: now, // ✅ FIXED: Use same timestamp
    tags,
    content: '',
    pubkey: pk,
  };

  const signedEvent = finalizeEvent(unsignedEvent, sk);
  
  console.log('[Blossom Auth] Created auth event with expiration:', new Date(expiration * 1000).toISOString());
  
  return btoa(JSON.stringify(signedEvent));
}

async function uploadToBlossomServer(
  file: File,
  serverUrl: string,
  privateKeyNsec: string,
  sha256: string
): Promise<{ url: string; sha256: string; size: number; type: string }> {
  const uploadUrl = `${serverUrl}/upload`;
  
  const authToken = createBlossomAuthEvent(
    privateKeyNsec,
    uploadUrl,
    'PUT',
    sha256
  );
  
  console.log(`[Blossom] Uploading to ${serverUrl}...`);
  
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Authorization': `Nostr ${authToken}`,
      'Content-Type': file.type,
    },
    body: file,
  });
  
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Blossom upload failed: ${response.status} - ${errorText}`);
  }
  
  const data = await response.json();
  
  return {
    url: data.url || `${serverUrl}/${sha256}`,
    sha256: data.sha256 || sha256,
    size: data.size || file.size,
    type: data.type || file.type,
  };
}

export async function uploadToBlossom(
  file: File,
  userKeys: UserKeys,
  servers: string[] = BLOSSOM_SERVERS
): Promise<BlossomUploadResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files are supported');
  }
  
  console.log('[Blossom] Calculating SHA-256 hash...');
  const sha256 = await calculateSHA256(file);
  console.log('[Blossom] File hash:', sha256);
  
  console.log(`[Blossom] Uploading to ${servers.length} servers...`);
  const uploadPromises = servers.map(server => 
    uploadToBlossomServer(file, server, userKeys.privateKey, sha256)
      .catch(error => {
        console.warn(`[Blossom] Upload to ${server} failed:`, error);
        return null;
      })
  );
  
  const results = await Promise.all(uploadPromises);
  const successful = results.filter((r): r is NonNullable<typeof r> => r !== null);
  
  if (successful.length === 0) {
    throw new Error('Failed to upload to any Blossom server');
  }
  
  console.log(`[Blossom] ✅ Successfully uploaded to ${successful.length}/${servers.length} servers`);
  
  const primary = successful[0];
  const mirrors = successful.slice(1).map(r => r.url);
  
  return {
    url: primary.url,
    sha256: primary.sha256,
    size: primary.size,
    type: primary.type,
    mirrors,
  };
}

export function createSightingEventWithBlossom(
  privateKeyNsec: string,
  latitude: number,
  longitude: number,
  location: string,
  description: string,
  blossomResult?: BlossomUploadResult,
  spottingTimestamp?: number
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  const geoHash = encodeGeohash(latitude, longitude, 9);
  
  const tags = [
    ['t', 'melt-app-sighting'],
    ['g', geoHash],
    ['location', `${latitude},${longitude}`],
    ['location-desc', location],
  ];
  
  if (spottingTimestamp) {
    tags.push(['spotting-time', spottingTimestamp.toString()]);
  }
  
  if (blossomResult) {
    tags.push(['url', blossomResult.url]);
    tags.push(['x', blossomResult.sha256]);
    tags.push(['ox', blossomResult.sha256]);
    tags.push(['size', blossomResult.size.toString()]);
    tags.push(['m', blossomResult.type]);
    
    blossomResult.mirrors.forEach(mirrorUrl => {
      tags.push(['fallback', mirrorUrl]);
    });
  }
  
  // Add video URL as a tag if provided
  if (videoUrl) {
    tags.push(['video-url', videoUrl]);
  }
  
  const content = blossomResult 
    ? `${description || 'ICE spotted!'}\n\n${blossomResult.url}`
    : description || 'ICE spotted!';
  
  const unsignedEvent: UnsignedEvent = {
    kind: 1,
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content,
    pubkey: pk,
  };

  return finalizeEvent(unsignedEvent, sk);
}

export function createEncounterEventWithBlossom(
  privateKeyNsec: string,
  latitude: number,
  longitude: number,
  location: string,
  description: string,
  blossomResult?: BlossomUploadResult,
  videoUrl?: string,
  spottingTimestamp?: number
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  const geoHash = encodeGeohash(latitude, longitude, 9);
  
  const tags = [
    ['t', 'melt-app-encounter'],
    ['g', geoHash],
    ['location', `${latitude},${longitude}`],
    ['location-desc', location],
  ];
  
  if (spottingTimestamp) {
    tags.push(['spotting-time', spottingTimestamp.toString()]);
  }
  
  if (blossomResult) {
    tags.push(['url', blossomResult.url]);
    tags.push(['x', blossomResult.sha256]);
    tags.push(['ox', blossomResult.sha256]);
    tags.push(['size', blossomResult.size.toString()]);
    tags.push(['m', blossomResult.type]);
    
    blossomResult.mirrors.forEach(mirrorUrl => {
      tags.push(['fallback', mirrorUrl]);
    });
  }
  
  const content = blossomResult 
    ? `${description || 'ICE encounter reported'}\n\n${blossomResult.url}`
    : description || 'ICE encounter reported';
  
  const unsignedEvent: UnsignedEvent = {
    kind: 1,
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content,
    pubkey: pk,
  };

  return finalizeEvent(unsignedEvent, sk);
}

export function createGenericPostEventWithBlossom(
  privateKeyNsec: string,
  content: string,
  location?: string,
  blossomResult?: BlossomUploadResult
): Event {
  const { type, data } = nip19.decode(privateKeyNsec);
  if (type !== 'nsec') throw new Error('Invalid private key format');
  
  const sk = data as Uint8Array;
  const pk = getPublicKey(sk);
  
  const tags = [
    ['t', 'melt-app-post'],
  ];
  
  if (location) {
    tags.push(['location-desc', location]);
  }
  
  if (blossomResult) {
    tags.push(['url', blossomResult.url]);
    tags.push(['x', blossomResult.sha256]);
    tags.push(['ox', blossomResult.sha256]);
    tags.push(['size', blossomResult.size.toString()]);
    tags.push(['m', blossomResult.type]);
    
    blossomResult.mirrors.forEach(mirrorUrl => {
      tags.push(['fallback', mirrorUrl]);
    });
  }
  
  const finalContent = blossomResult 
    ? `${content}\n\n${blossomResult.url}`
    : content;
  
  const unsignedEvent: UnsignedEvent = {
    kind: 1,
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content: finalContent,
    pubkey: pk,
  };

  return finalizeEvent(unsignedEvent, sk);
}
