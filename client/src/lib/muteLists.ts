import { finalizeEvent, getPublicKey, type EventTemplate, type VerifiedEvent } from 'nostr-tools/pure';
import { SimplePool } from 'nostr-tools/pool';
import * as nip19 from 'nostr-tools/nip19';

const MUTE_LIST_KIND = 10000;

// Create a shared pool instance
let sharedPool: SimplePool | null = null;

function getPool(): SimplePool {
  if (!sharedPool) {
    sharedPool = new SimplePool();
  }
  return sharedPool;
}

// Helper to get keys from localStorage
function getKeys(): { publicKey: string; privateKey: Uint8Array } | null {
  const stored = localStorage.getItem('nostr_keys');
  if (!stored) return null;
  
  try {
    const keys = JSON.parse(stored);
    const { type, data } = nip19.decode(keys.privateKey);
    if (type !== 'nsec') return null;
    
    return {
      publicKey: getPublicKey(data as Uint8Array),
      privateKey: data as Uint8Array
    };
  } catch {
    return null;
  }
}

const DEFAULT_RELAYS = [
  'wss://relay.damus.io',
  'wss://relay.primal.net',
];

// Cache for mute list to avoid repeated fetches
let muteListCache: string[] | null = null;
let muteListCacheTime: number = 0;
const CACHE_DURATION = 60000; // 1 minute

// Get current mute list
export async function getMuteList(): Promise<string[]> {
  console.log('[muteLists] getMuteList called');
  
  // Return cached list if fresh
  if (muteListCache && Date.now() - muteListCacheTime < CACHE_DURATION) {
    console.log('[muteLists] Returning cached mute list:', muteListCache);
    return muteListCache;
  }
  
  console.log('[muteLists] Cache miss or expired, fetching from relays...');
  
  const keys = getKeys();
  if (!keys) {
    console.log('[muteLists] No keys found, returning empty list');
    return [];
  }
  
  console.log('[muteLists] User public key:', keys.publicKey.slice(0, 16) + '...');
  
  const pool = getPool();
  
  return new Promise((resolve) => {
    let resolved = false;
    
    console.log('[muteLists] Subscribing to relays for mute list...');
    
    const sub = pool.subscribeMany(
      DEFAULT_RELAYS,
      [
        {
          kinds: [MUTE_LIST_KIND],
          authors: [keys.publicKey],
          limit: 1
        }
      ] as any,
      {
        onevent(event: VerifiedEvent) {
          if (!resolved) {
            resolved = true;
            const mutedPubkeys = event.tags
              .filter(tag => tag[0] === 'p')
              .map(tag => tag[1]);
            
            console.log('[muteLists] Received mute list event:', event.id);
            console.log('[muteLists] Muted pubkeys:', mutedPubkeys);
            
            // Update cache
            muteListCache = mutedPubkeys;
            muteListCacheTime = Date.now();
            
            sub.close();
            resolve(mutedPubkeys);
          }
        },
        oneose() {
          if (!resolved) {
            resolved = true;
            console.log('[muteLists] EOSE - No mute list found, returning empty');
            sub.close();
            resolve([]);
          }
        }
      }
    );
  });
}

// Check if a user is muted
export async function isUserMuted(pubkey: string): Promise<boolean> {
  const muteList = await getMuteList();
  
  // Normalize pubkey to hex for comparison
  let hexPubkey = pubkey;
  if (pubkey.startsWith('npub')) {
    try {
      const { data } = nip19.decode(pubkey);
      hexPubkey = data as string;
    } catch {
      return false;
    }
  }
  
  return muteList.includes(hexPubkey);
}

// Add pubkey to mute list
export async function addToMuteList(pubkeyToMute: string): Promise<void> {
  const keys = getKeys();
  if (!keys) throw new Error('No keys found');
  
  // Normalize pubkey to hex
  let hexPubkey = pubkeyToMute;
  if (pubkeyToMute.startsWith('npub')) {
    const { data } = nip19.decode(pubkeyToMute);
    hexPubkey = data as string;
  }
  
  // Get current mute list
  const currentMuteList = await getMuteList();
  
  // Add new pubkey if not already muted
  const newMuteList = currentMuteList.includes(hexPubkey)
    ? currentMuteList
    : [...currentMuteList, hexPubkey];
  
  // Create and sign event
  const eventTemplate: EventTemplate = {
    kind: MUTE_LIST_KIND,
    created_at: Math.floor(Date.now() / 1000),
    tags: newMuteList.map((pk) => ['p', pk]),
    content: '',
  };
  
  const signedEvent = finalizeEvent(eventTemplate, keys.privateKey);
  
  // Invalidate cache
  muteListCache = null;
  
  // Publish to relays
  const pool = getPool();
  const publishPromises = DEFAULT_RELAYS.map(async (relay) => {
    try {
      await pool.publish([relay], signedEvent);
      console.log(`[MuteList] Successfully published to ${relay}`);
    } catch (error) {
      console.warn(`[MuteList] Failed to publish to ${relay}:`, error);
    }
  });
  
  await Promise.all(publishPromises);
}

// Remove pubkey from mute list
export async function removeFromMuteList(pubkeyToUnmute: string): Promise<void> {
console.log('[muteLists] removeFromMuteList called with:', pubkeyToUnmute);

  const keys = getKeys();
if (!keys) {
  console.error('[muteLists] No keys found!');
  throw new Error('No keys found');
}

// Normalize pubkey to hex
  let hexPubkey = pubkeyToUnmute;
if (pubkeyToUnmute.startsWith('npub')) {
  const { data } = nip19.decode(pubkeyToUnmute);
    hexPubkey = data as string;
}
console.log('[muteLists] Normalized pubkey:', hexPubkey);

// Get current mute list
const currentMuteList = await getMuteList();
console.log('[muteLists] Current mute list:', currentMuteList);

// Remove pubkey
const newMuteList = currentMuteList.filter(pk => pk !== hexPubkey);
console.log('[muteLists] New mute list after removal:', newMuteList);

// Create and sign event
  const eventTemplate: EventTemplate = {
  kind: MUTE_LIST_KIND,
  created_at: Math.floor(Date.now() / 1000),
    tags: newMuteList.map((pk) => ['p', pk]),
  content: '',
};

const signedEvent = finalizeEvent(eventTemplate, keys.privateKey);
console.log('[muteLists] Created signed event:', signedEvent.id);
console.log('[muteLists] Event tags:', signedEvent.tags);

// Invalidate cache
muteListCache = null;
console.log('[muteLists] Cache invalidated');

// Publish to relays with better error handling
  const pool = getPool();
  console.log('[muteLists] Publishing to', DEFAULT_RELAYS.length, 'relays...');
  
  const publishPromises = DEFAULT_RELAYS.map(async (relay) => {
    try {
      console.log(`[muteLists] Publishing to ${relay}...`);
      await pool.publish([relay], signedEvent);
      console.log(`[muteLists] ✅ Successfully published to ${relay}`);
    } catch (error) {
      console.error(`[muteLists] ❌ Failed to publish to ${relay}:`, error);
    }
  });

  await Promise.all(publishPromises);
  console.log('[muteLists] All publish attempts completed');
}
