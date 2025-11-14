/**
 * Content Moderation System
 * Filters offensive content, profanity, and inappropriate material
 */

// Comprehensive profanity list (can be extended)
const PROFANITY_LIST = [
  'fuck', 'shit', 'bitch', 'ass', 'damn', 'crap', 'dick', 'cock', 'pussy',
  'bastard', 'asshole', 'motherfucker', 'nigger', 'nigga', 'fag', 'faggot',
  'cunt', 'whore', 'slut', 'piss', 'prick', 'twat', 'wank', 'bollocks',
  'retard', 'retarded', 'douche', 'douchebag', 'jackass', 'dumbass',
  // Add variations and common obfuscations
  'f*ck', 'sh*t', 'b*tch', 'a$$', 'fuk', 'fck', 'sht', 'btch',
  'azz', 'arse', 'a**', 'f***', 's***', 'b****',
];

// Offensive phrases and slurs
const OFFENSIVE_PHRASES = [
  'kill yourself',
  'kys',
  'die',
  'hate speech',
  'racial slur',
  // Add more as needed
];

// Create regex patterns for efficient matching
const profanityRegexes = PROFANITY_LIST.map(word => 
  new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi')
);

const phraseRegexes = OFFENSIVE_PHRASES.map(phrase =>
  new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
);

export interface ModerationResult {
  isClean: boolean;
  containsProfanity: boolean;
  containsOffensivePhrase: boolean;
  flaggedWords: string[];
  filteredText?: string;
}

/**
 * Check if text contains profanity or offensive content
 */
export function moderateContent(text: string): ModerationResult {
  if (!text || typeof text !== 'string') {
    return {
      isClean: true,
      containsProfanity: false,
      containsOffensivePhrase: false,
      flaggedWords: [],
    };
  }

  const flaggedWords: string[] = [];
  let containsProfanity = false;
  let containsOffensivePhrase = false;

  // Check for profanity
  for (const regex of profanityRegexes) {
    const matches = text.match(regex);
    if (matches) {
      containsProfanity = true;
      flaggedWords.push(...matches.map(m => m.toLowerCase()));
    }
  }

  // Check for offensive phrases
  for (const regex of phraseRegexes) {
    if (regex.test(text)) {
      containsOffensivePhrase = true;
      flaggedWords.push('offensive phrase');
    }
  }

  const isClean = !containsProfanity && !containsOffensivePhrase;

  return {
    isClean,
    containsProfanity,
    containsOffensivePhrase,
    flaggedWords: [...new Set(flaggedWords)],
  };
}

/**
 * Filter text by replacing profanity with asterisks
 */
export function filterProfanity(text: string): string {
  if (!text || typeof text !== 'string') return text;

  let filtered = text;
  
  // Replace profanity with asterisks
  for (const regex of profanityRegexes) {
    filtered = filtered.replace(regex, match => '*'.repeat(match.length));
  }

  return filtered;
}

/**
 * Get a safe excerpt of text (for previews)
 */
export function getSafeExcerpt(text: string, maxLength: number = 100): string {
  const moderation = moderateContent(text);
  
  if (!moderation.isClean) {
    return '[Content Hidden - Inappropriate]';
  }

  if (text.length <= maxLength) {
    return text;
  }

  return text.slice(0, maxLength) + '...';
}

/**
 * Check if a sighting should be filtered
 */
export function shouldFilterSighting(description: string, location: string): boolean {
  const descMod = moderateContent(description);
  const locMod = moderateContent(location);
  
  return !descMod.isClean || !locMod.isClean;
}

/**
 * Settings for user-controlled moderation
 */
export interface ModerationSettings {
  enabled: boolean;
  strictMode: boolean; // Hide content entirely vs blur
  allowClickToReveal: boolean;
}

const MODERATION_SETTINGS_KEY = 'content_moderation_settings';

export function getModerationSettings(): ModerationSettings {
  const stored = localStorage.getItem(MODERATION_SETTINGS_KEY);
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch {
      // Fall through to defaults
    }
  }
  
  // Default settings - moderation enabled
  return {
    enabled: true,
    strictMode: false,
    allowClickToReveal: true,
  };
}

export function saveModerationSettings(settings: ModerationSettings): void {
  localStorage.setItem(MODERATION_SETTINGS_KEY, JSON.stringify(settings));
}

/**
 * Check if content should be displayed based on user settings
 */
export function shouldDisplayContent(
  text: string,
  settings: ModerationSettings = getModerationSettings()
): { display: boolean; reason?: string; filtered?: string } {
  if (!settings.enabled) {
    return { display: true };
  }

  const moderation = moderateContent(text);
  
  if (moderation.isClean) {
    return { display: true };
  }

  if (settings.strictMode) {
    return {
      display: false,
      reason: 'Content hidden due to inappropriate language',
    };
  }

  // Non-strict mode: allow with filtering
  return {
    display: true,
    filtered: filterProfanity(text),
  };
}

/**
 * Get statistics about flagged content (for debugging/admin)
 */
export function getContentStats(text: string) {
  const moderation = moderateContent(text);
  return {
    length: text.length,
    wordCount: text.split(/\s+/).length,
    ...moderation,
  };
}
