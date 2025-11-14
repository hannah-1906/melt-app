/**
 * URL Moderation System
 * Checks URLs for potentially harmful content before posting
 */

// Known harmful domains (regularly updated list)
const BLOCKED_DOMAINS = [
  // Adult content sites
  'pornhub.com',
  'xvideos.com',
  'xnxx.com',
  'redtube.com',
  'youporn.com',
  'tube8.com',
  'xhamster.com',
  'spankbang.com',
  'onlyfans.com',
  'x.com'
  // Add more as needed...
];

// Suspicious patterns in URLs
const SUSPICIOUS_PATTERNS = [
  /\b(xxx|porn|sex|adult|nsfw)\b/i,
  /\b(viagra|cialis|pharmacy)\b/i,
  /\b(casino|gambling|poker)\b/i,
];

export interface URLModerationResult {
  isSafe: boolean;
  reason?: string;
  threatType?: 'MALWARE' | 'SOCIAL_ENGINEERING' | 'UNWANTED_SOFTWARE' | 'POTENTIALLY_HARMFUL_APPLICATION' | 'ADULT_CONTENT' | 'BLOCKED_DOMAIN' | 'SUSPICIOUS_PATTERN';
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
}

/**
 * Extract domain from URL
 */
function extractDomain(url: string): string | null {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname.toLowerCase().replace('www.', '');
  } catch {
    return null;
  }
}

/**
 * Check against local blocklist (instant, no API needed)
 */
function checkBlocklist(url: string): URLModerationResult {
  const domain = extractDomain(url);
  
  if (!domain) {
    return {
      isSafe: false,
      reason: 'Invalid URL format',
      threatType: 'SUSPICIOUS_PATTERN',
      confidence: 'HIGH',
    };
  }

  // Check exact domain match
  if (BLOCKED_DOMAINS.includes(domain)) {
    return {
      isSafe: false,
      reason: 'This domain is blocked due to adult or harmful content',
      threatType: 'BLOCKED_DOMAIN',
      confidence: 'HIGH',
    };
  }

  // Check subdomains
  const blockedSubdomain = BLOCKED_DOMAINS.find(blocked => 
    domain.endsWith('.' + blocked) || domain === blocked
  );
  
  if (blockedSubdomain) {
    return {
      isSafe: false,
      reason: 'This domain is blocked due to adult or harmful content',
      threatType: 'BLOCKED_DOMAIN',
      confidence: 'HIGH',
    };
  }

  // Check URL patterns
  for (const pattern of SUSPICIOUS_PATTERNS) {
    if (pattern.test(url)) {
      return {
        isSafe: false,
        reason: 'URL contains suspicious keywords',
        threatType: 'SUSPICIOUS_PATTERN',
        confidence: 'MEDIUM',
      };
    }
  }

  return { isSafe: true, confidence: 'HIGH' };
}

/**
 * Check URL using Google Safe Browsing API
 * Note: Requires API key - get one at https://developers.google.com/safe-browsing/v4/get-started
 */
async function checkSafeBrowsing(url: string, apiKey?: string): Promise<URLModerationResult> {
  // If no API key provided, skip this check
  if (!apiKey) {
    return { isSafe: true, confidence: 'LOW' };
  }

  try {
    const response = await fetch(
      `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${apiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client: {
            clientId: 'melt-app',
            clientVersion: '1.0.0',
          },
          threatInfo: {
            threatTypes: [
              'MALWARE',
              'SOCIAL_ENGINEERING',
              'UNWANTED_SOFTWARE',
              'POTENTIALLY_HARMFUL_APPLICATION',
            ],
            platformTypes: ['ANY_PLATFORM'],
            threatEntryTypes: ['URL'],
            threatEntries: [{ url }],
          },
        }),
      }
    );

    const data = await response.json();

    if (data.matches && data.matches.length > 0) {
      const match = data.matches[0];
      return {
        isSafe: false,
        reason: `This URL has been flagged as ${match.threatType.toLowerCase().replace(/_/g, ' ')}`,
        threatType: match.threatType,
        confidence: 'HIGH',
      };
    }

    return { isSafe: true, confidence: 'HIGH' };
  } catch (error) {
    console.error('Error checking Safe Browsing API:', error);
    return { isSafe: true, confidence: 'LOW' }; // Fail open
  }
}

/**
 * Comprehensive URL moderation check
 * @param url - URL to check
 * @param options - Optional configuration
 * @returns Moderation result
 */
export async function moderateURL(
  url: string,
  options?: {
    safeBrowsingApiKey?: string;
    skipSafeBrowsing?: boolean;
  }
): Promise<URLModerationResult> {
  // Step 1: Quick local blocklist check (instant)
  const blocklistResult = checkBlocklist(url);
  if (!blocklistResult.isSafe) {
    return blocklistResult;
  }

  // Step 2: Google Safe Browsing check (if enabled)
  if (!options?.skipSafeBrowsing && options?.safeBrowsingApiKey) {
    const safeBrowsingResult = await checkSafeBrowsing(url, options.safeBrowsingApiKey);
    if (!safeBrowsingResult.isSafe) {
      return safeBrowsingResult;
    }
  }

  return { isSafe: true, confidence: 'HIGH' };
}

/**
 * Batch check multiple URLs
 */
export async function moderateURLs(
  urls: string[],
  options?: {
    safeBrowsingApiKey?: string;
    skipSafeBrowsing?: boolean;
  }
): Promise<Map<string, URLModerationResult>> {
  const results = new Map<string, URLModerationResult>();
  
  // Check all URLs concurrently
  await Promise.all(
    urls.map(async (url) => {
      const result = await moderateURL(url, options);
      results.set(url, result);
    })
  );
  
  return results;
}
