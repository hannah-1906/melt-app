# Melt - Technical Overview

## Architecture

**Stack**: React 18 + TypeScript + Vite + TailwindCSS + Leaflet.js

**Data Protocol**: NOSTR (decentralized social protocol)

**Content Model**: Read-only visualization platform displaying ICE encounters, detention centers, and immigration news articles from whitelisted sources.

## NOSTR Integration

### Implemented NIPs

- **NIP-01**: Event signing, verification, relay communication
  - Kind 1: Text notes (encounters, news articles, comments)
  - Kind 7: Reactions (likes on comments)
- **NIP-02**: Contact lists (following)
- **NIP-09**: Event deletion requests
- **NIP-10**: Reply threading (comment hierarchies)
- **NIP-17**: Encrypted DMs (feedback to developer)
- **NIP-19**: bech32 identifiers (npub/nsec)
- **NIP-25**: Reactions (like/unlike)
- **Geohash tags**: Location encoding for map markers

### Content Sources

**Whitelisted Publisher**: `npub1mu49r6pe3p6hngvvcpfpdnh86vf8drewvplrnvdxsfw5u2xm2z8s8ppptx`
- ICE Encounters sourced from Eyes Up App
- Detention Center data
- News articles (automated aggregation from NewsAPI.org, Reuters, NYT, AP)

**Content Types**:
- `melt-app-encounter`: ICE sightings with location, media, video
- `melt-app-detention`: Detention facilities with capacity data
- `melt-app-news`: Immigration news articles with link previews

### Default Relays

```
wss://relay.damus.io
wss://relay.primal.net
wss://relay.nostr.band
wss://nos.lol
```

## Data Storage

### IndexedDB Stores

```typescript
sightings         // ICE encounters
news_articles     // News posts
profiles          // User metadata
comments          // Comment threads
reactions         // Comment likes
contact_lists     // Following relationships
```

**Indexes**: `pubkey`, `timestamp`, `geohash`, `eventId`

### Blossom Protocol (Media Storage)

Decentralized file storage for images:

**Servers**: `blossom.primal.net`, `blossom.nostr.build`

**Features**:
- SHA-256 content addressing
- NIP-24242 authentication
- Automatic mirroring across servers
- Fallback URLs for redundancy

## Features

### Map View
- Toggle between ICE Encounters and Detention Centers
- Marker clustering for performance
- Scaled dots based on detention center capacity
- Location-based filtering via geohash

### Feed View
- News articles with link preview metadata (via Microlink API)
- Comment threading with reply functionality
- Like/unlike comments
- Delete own comments
- Follow/unfollow publishers

## Project Structure

```
client/src/
├── components/
│   ├── ui/                    # shadcn/ui primitives
│   ├── NewsArticleCard.tsx    # Article preview with counts
│   ├── NewsComments.tsx       # Comment threading + likes
│   ├── EncounterCard.tsx      # ICE encounter display
│   ├── DetentionCard.tsx      # Detention center info
│   └── ProfileDisplay.tsx     # User avatars/names
├── lib/
│   ├── nostr.ts               # NOSTR protocol implementation
│   ├── storage.ts             # IndexedDB abstraction
│   ├── useNostrData.tsx       # Data fetching hooks
│   └── muteLists.ts           # User muting
├── pages/
│   ├── Home.tsx               # Map view
│   ├── Feed.tsx               # News feed
│   └── Profile.tsx            # User settings
└── main.tsx
```

## Privacy

**Client-Side Only**: No backend server, no user database, no analytics.

**What Melt Doesn't Track**:
- No user authentication system
- No centralized database
- No tracking cookies or pixels
- Keys stored locally in browser

**What Can Be Tracked**:
- Hosting provider logs IP addresses
- NOSTR relays see connection IPs

**Privacy Recommendations**: Use VPN/Tor for anonymity, or self-host the application.