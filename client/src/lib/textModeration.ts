/**
 * Combined Text Moderation System
 * Uses both pattern-based and ML-based detection for comprehensive moderation
 */

import { patternModerator } from './textModerationPatterns';
import { mlTextModerator } from './textModerationML';

export interface TextModerationResult {
  isHarmful: boolean;
  severity: 'none' | 'warn' | 'block';
  flags: string[];
  source: 'pattern' | 'ml' | 'both';
  details?: {
    patternMatches?: { category: string; text: string }[];
    mlCategories?: { label: string; score: number }[];
    toxicityScore?: number;
  };
}

interface ModerationOptions {
  useML?: boolean; // Enable ML-based checking (default: true)
  mlTimeout?: number; // Timeout for ML check in ms (default: 5000)
  context?: {
    category?: string;
    tags?: string[];
  };
}

// Cache for moderation results (key: content hash, value: result)
// This significantly speeds up checking the same content multiple times
const moderationCache = new Map<string, TextModerationResult>();
const MAX_CACHE_SIZE = 500; // Limit cache size to prevent memory issues

/**
 * Generate a simple hash for caching
 */
function generateCacheKey(text: string, useML: boolean): string {
  // Simple hash combining text and ML setting
  return `${text.substring(0, 100)}_${text.length}_${useML}`;
}

/**
 * Save result to cache
 */
function saveToCache(key: string, result: TextModerationResult): void {
  // If cache is full, remove oldest entries (simple FIFO)
  if (moderationCache.size >= MAX_CACHE_SIZE) {
    const firstKey = moderationCache.keys().next().value;
    if (firstKey) {
      moderationCache.delete(firstKey);
    }
  }
  moderationCache.set(key, result);
}

/**
 * Get result from cache
 */
function getFromCache(key: string): TextModerationResult | null {
  return moderationCache.get(key) || null;
}

/**
 * Moderate text content using both pattern-based and ML-based detection
 */
export async function moderateText(
  text: string,
  options: ModerationOptions = {}
): Promise<TextModerationResult> {
  const { useML = true, mlTimeout = 5000, context } = options;

  console.log('[moderateText] Starting moderation', {
    useML,
    mlTimeout,
    textLength: text.length,
    hasContext: !!context
  });

  if (!text || text.trim().length === 0) {
    return {
      isHarmful: false,
      severity: 'none',
      flags: [],
      source: 'pattern',
    };
  }

  // Check cache first
  const cacheKey = generateCacheKey(text, useML);
  const cached = getFromCache(cacheKey);
  if (cached) {
    console.log('[moderateText] Cache HIT - returning cached result');
    return cached;
  }
  
  console.log('[moderateText] Cache MISS - performing moderation check');

  // STEP 1: Quick pattern-based check (always runs)
  const patternResult = patternModerator.moderate(text, context);

  // If pattern-based detection finds BLOCK-level content, return immediately
  if (patternResult.severity === 'block') {
    console.log('[moderateText] BLOCK-level pattern detected - returning immediately (skipping ML)');
    const result = {
      isHarmful: true,
      severity: 'block' as const,
      flags: patternResult.flags,
      source: 'pattern' as const,
      details: {
        patternMatches: patternResult.matches,
      },
    };
    saveToCache(cacheKey, result);
    return result;
  }

  // STEP 2: ML-based check (if enabled and for WARN or clean content)
  let mlResult: Awaited<ReturnType<typeof mlTextModerator.moderate>> | null = null;

  if (useML) {
    console.log('[moderateText] ML enabled - running ML check with timeout:', mlTimeout + 'ms');
    try {
      // Run ML check with timeout
      mlResult = await Promise.race([
        mlTextModerator.moderate(text),
        new Promise<null>((resolve) =>
          setTimeout(() => {
            console.warn('[moderateText] ML check timed out');
            resolve(null);
          }, mlTimeout)
        ),
      ]);
      
      if (mlResult) {
        console.log('[moderateText] ML check completed successfully');
      }
    } catch (error) {
      console.error('[moderateText] ML check failed:', error);
      mlResult = null;
    }
  } else {
    console.log('[moderateText] ML disabled - skipping ML check (using pattern-only)');
  }

  // STEP 3: Combine results
  if (mlResult) {
    // Determine final severity (take the higher severity)
    const finalSeverity =
      mlResult.severity === 'block' || patternResult.severity === 'block'
        ? 'block'
        : mlResult.severity === 'warn' || patternResult.severity === 'warn'
        ? 'warn'
        : 'none';

    // Combine flags
    const combinedFlags = [
      ...patternResult.flags,
      ...mlResult.categories.map(c => c.label),
    ];

    const source =
      patternResult.isHarmful && mlResult.isHarmful
        ? 'both'
        : patternResult.isHarmful
        ? 'pattern'
        : 'ml';

    const result = {
      isHarmful: finalSeverity !== 'none',
      severity: finalSeverity as 'none' | 'warn' | 'block',
      flags: [...new Set(combinedFlags)], // Remove duplicates
      source: source as 'pattern' | 'ml' | 'both',
      details: {
        patternMatches: patternResult.matches,
        mlCategories: mlResult.categories,
        toxicityScore: mlResult.toxicityScore,
      },
    };
    console.log('[moderateText] Returning combined ML + pattern result');
    saveToCache(cacheKey, result);
    return result;
  }

  // If ML check failed or timed out, use pattern result only
  const result = {
    isHarmful: patternResult.isHarmful,
    severity: patternResult.severity,
    flags: patternResult.flags,
    source: 'pattern' as const,
    details: {
      patternMatches: patternResult.matches,
    },
  };
  console.log('[moderateText] Returning pattern-only result');
  saveToCache(cacheKey, result);
  return result;
}

/**
 * Pre-initialize ML model (call this on app load for better performance)
 */
export async function initializeModeration(): Promise<void> {
  try {
    await mlTextModerator.initialize();
    console.log('[TextModeration] ML model pre-initialized');
  } catch (error) {
    console.warn('[TextModeration] ML model initialization failed:', error);
  }
}

/**
 * Check if ML moderation is available
 */
export function isMLAvailable(): boolean {
  return mlTextModerator.isInitialized();
}
