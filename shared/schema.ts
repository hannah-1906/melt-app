// NOSTR Event interfaces
export interface NostrEvent {
  id: string;
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
  sig: string;
}

export interface UserKeys {
  publicKey: string;
  privateKey: string;
}

export interface RelayConnection {
  url: string;
  connected: boolean;
  status: 'connecting' | 'connected' | 'disconnected' | 'error';
}

// Parsed sighting data from NOSTR events
export interface Sighting {
  id: string; // NOSTR event ID
  pubkey: string; // NOSTR author pubkey
  latitude: number;
  longitude: number;
  location: string;
  description: string;
  mediaUrl?: string;
  videoUrl?: string; // Separate field for video URLs
  timestamp: number; // created_at from NOSTR event
  geohash?: string; // from 'g' tag
  tags?: string[]; // tags from 't' tags
  spottingTime?: number; // from 'spotting-time' tag
  // Detention center specific fields
  numberOfDetainees?: number; // from 'detainees' tag
  criminalPercentage?: number; // from 'criminal-percentage' tag
}

// Profile metadata (NIP-01)
export interface ProfileMetadata {
  name?: string;
  about?: string;
  picture?: string;
  nip05?: string;
  lud16?: string;
}

// Comment from NOSTR
export interface Comment {
  id: string;
  pubkey: string;
  content: string;
  timestamp: number;
  eventId: string; // The sighting event this comments on
}

// Reaction from NOSTR
export interface Reaction {
  id: string;
  pubkey: string;
  content: string; // '+' for upvote, '-' for downvote
  timestamp: number;
  eventId: string; // The sighting event this reacts to
}
