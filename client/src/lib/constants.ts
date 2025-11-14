/**
 * Application Constants
 * 
 * Central location for app-wide constants like version number,
 * making it easy to update across the entire application.
 */

export const APP_VERSION = '0.1';
export const APP_NAME = 'Melt';
export const APP_DESCRIPTION = 'Decentralized ICE sighting and community platform';

// Feature flags (can be used to toggle features)
export const FEATURES = {
  NSFW_DETECTION: true,
  MODERATION: true,
  MUTE_LISTS: true,
} as const;

// Timing constants
export const TIMEOUTS = {
  NSFW_DETECTION: 10000,     // 10 seconds
  FEED_LOADING: 30000,        // 30 seconds (increased for mobile reliability)
  IMAGE_LOAD: 30000,          // 30 seconds
} as const;

// Cache durations
export const CACHE_DURATIONS = {
  NSFW_CACHE: Infinity,       // Cache NSFW results forever (in memory)
  MUTE_LIST: 60000,           // 1 minute
  PROFILE_CACHE: 300000,      // 5 minutes
} as const;
