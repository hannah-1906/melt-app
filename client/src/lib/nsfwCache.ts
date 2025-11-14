/**
 * NSFW Detection Cache
 * Caches NSFW detection results to avoid re-checking images and improve performance
 */

export interface NSFWCacheEntry {
  url: string;
  severity: 'none' | 'blur' | 'hide';
  timestamp: number;
  predictions?: {
    drawing: number;
    neutral: number;
    hentai: number;
    porn: number;
    sexy: number;
  };
}

const CACHE_KEY = 'nsfw_cache';
const CACHE_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

class NSFWCache {
  private cache: Map<string, NSFWCacheEntry>;

  constructor() {
    this.cache = new Map();
    this.loadFromStorage();
  }

  private loadFromStorage() {
    try {
      const stored = localStorage.getItem(CACHE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        const now = Date.now();
        
        // Filter out expired entries
        Object.entries(parsed).forEach(([url, entry]: [string, any]) => {
          if (now - entry.timestamp < CACHE_EXPIRY_MS) {
            this.cache.set(url, entry);
          }
        });
        
        console.log('[NSFWCache] Loaded cache with', this.cache.size, 'entries');
      }
    } catch (error) {
      console.error('[NSFWCache] Failed to load cache:', error);
    }
  }

  private saveToStorage() {
    try {
      const obj: Record<string, NSFWCacheEntry> = {};
      this.cache.forEach((value, key) => {
        obj[key] = value;
      });
      localStorage.setItem(CACHE_KEY, JSON.stringify(obj));
    } catch (error) {
      console.error('[NSFWCache] Failed to save cache:', error);
    }
  }

  get(url: string): NSFWCacheEntry | null {
    const entry = this.cache.get(url);
    if (!entry) return null;

    // Check if expired
    if (Date.now() - entry.timestamp > CACHE_EXPIRY_MS) {
      this.cache.delete(url);
      this.saveToStorage();
      return null;
    }

    return entry;
  }

  set(url: string, severity: 'none' | 'blur' | 'hide', predictions?: any) {
    const entry: NSFWCacheEntry = {
      url,
      severity,
      timestamp: Date.now(),
      predictions: predictions ? {
        drawing: predictions.drawing || 0,
        neutral: predictions.neutral || 0,
        hentai: predictions.hentai || 0,
        porn: predictions.porn || 0,
        sexy: predictions.sexy || 0,
      } : undefined,
    };

    this.cache.set(url, entry);
    this.saveToStorage();
  }

  has(url: string): boolean {
    return this.get(url) !== null;
  }

  clear() {
    this.cache.clear();
    localStorage.removeItem(CACHE_KEY);
    console.log('[NSFWCache] Cache cleared');
  }

  // Get all entries that should be hidden
  getHiddenUrls(): string[] {
    return Array.from(this.cache.entries())
      .filter(([_, entry]) => entry.severity === 'hide')
      .map(([url, _]) => url);
  }
}

// Singleton instance
export const nsfwCache = new NSFWCache();
