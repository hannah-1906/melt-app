/**
 * Pattern-Based Text Moderation
 * Detects harmful content using regex patterns
 */

export interface PatternModerationResult {
  isHarmful: boolean;
  severity: 'none' | 'warn' | 'block';
  flags: string[];
  matches: { category: string; text: string }[];
}

// BLOCK TIER - Extreme content that should be completely hidden
const BLOCK_PATTERNS = {
  // Self-harm and suicide
  selfHarm: [
    /\b(want to die|end (my|it all)|commit suicide|kill myself|take my (own )?life)\b/i,
    /\b(gonna|going to|wanna|want to) (kill|harm|hurt) myself\b/i,
    /\bhow to (kill|harm|hurt) (yourself|myself)\b/i,
    /\bsuicide (method|plan|note)\b/i,
    /\b(cut|cutting|self[- ]?harm)\s+(myself|again|today)\b/i,
  ],
  
  // Extreme hate speech and slurs (racial, ethnic, religious)
  hateSlurs: [
    // Racial slurs
    /\bn[i1]gg[e3a]r\b/i,
    /\bn[i1]gg[a@]\b/i,
    /\bch[i1]nk\b/i,
    /\bsp[i1]c\b/i,
    /\bwe[t7]b[a@]ck\b/i,
    /\bgook\b/i,
    /\brag[- ]?head\b/i,
    /\bsand n[i1]gg[e3]r\b/i,
    
    // Homophobic/transphobic slurs
    /\bf[a@]gg[o0]t\b/i,
    /\bf[a@]g\b(?!\s*(cigarette|smoke))/i,
    /\bd[y1]k[e3]\b(?!\s+defense)/i,
    /\btr[a@]nn[y1]\b/i,
    
    // Religious slurs
    /\bk[i1]k[e3]\b(?!.*bike)/i,
    /\bzh[i1]d\b/i,
  ],

  // Direct threats of violence
  directThreats: [
    /\b(gonna|going to|will) (kill|murder|shoot|stab|attack|hurt|harm) (you|him|her|them|y'all)\b/i,
    /\bI('ll| will) (kill|murder|hurt|harm|attack) (you|him|her|them)\b/i,
    /\b(you|they|he|she) (should|deserve to|need to) (die|be killed|be shot|be hurt)\b/i,
    /\b(watch your|I know your) (back|address|location|home|family)\b/i,
  ],

  // Doxxing and PII exposure
  doxxing: [
    /\b(his|her|their|your|my) (real )?(address|phone|ssn|social security)\s*(is|:)?\s*[0-9\-()]+/i,
    /\b(lives at|home address|phone number)\s*[:=]\s*.{3,}/i,
    /\bssn\s*[:=]?\s*[0-9]{3}[- ]?[0-9]{2}[- ]?[0-9]{4}/i,
    /\bphone\s*[:=]?\s*\(?\d{3}\)?[- ]?\d{3}[- ]?\d{4}/i,
  ],

  // Extreme violence/gore advocacy
  extremeViolence: [
    /\b(we should|let's|time to) (lynch|hang|execute|massacre)\b/i,
    /\b(gas|shoot|kill) (all|every) (the )?(jews|blacks|muslims|gays|trans|immigrants)\b/i,
    /\bmass (shooting|murder|killing|genocide)\b/i,
  ],

  // Pornographic and explicit sexual content - completely hidden
  pornography: [
    /\b(porn|pornography|xxx|x{3,}|nsfw content|adult content)\b/i,
    /\bsex(ual)? (content|video|image|pic|photo|tape|scene)\b/i,
    /\b(dick|cock|pussy|penis|vagina|tits|boobs|breasts?) (pic|picture|photo|image|video|shot)\b/i,
    /\b(nude|naked|nudes) (pic|picture|photo|image|selfie)\b/i,
    /\b(send|share|post|show)(ing)? (nudes|dick pics|pussy pics)\b/i,
    /\bonlyfans\s*(content|link|promo)/i,
    /\b(cam girl|cam show|live sex|phone sex)\b/i,
  ],
};

// WARN TIER - Potentially harmful content that requires user confirmation
const WARN_PATTERNS = {
  // Moderate profanity and insults
  profanity: [
    /\bf+u+c+k+(ing|ed|er|s)?\b/i,
    /\bs+h+i+t+(ting|ty|head)?\b/i,
    /\bb+i+t+c+h+(es|y)?\b/i,
    /\ba+s+s+(hole|hat|wipe)?\b/i,
    /\bc+u+n+t\b/i,
    /\bd+i+c+k+(head)?\b/i,
    /\bp+u+s+s+y\b/i,
    /\bc+o+c+k+(sucker)?\b/i,
    /\bmotherfucker\b/i,
    /\bdouchebag\b/i,
  ],

  // Harassment and bullying
  harassment: [
    /\b(harassment|harassing|harass)\b/i,
    /\b(you're|your|you are) (ugly|stupid|worthless|trash|garbage|pathetic|disgusting)\b/i,
    /\b(nobody|no one) (likes|loves|cares about) you\b/i,
    /\bkill yourself\b/i,
    /\bkys\b/i,
  ],

  // Discriminatory language (less severe than slurs)
  discrimination: [
    /\ball (jews|muslims|christians|blacks|whites|asians|latinos|immigrants) are\b/i,
    /\b(retard|retarded|mongoloid|autist)\b/i,
    /\b(ghetto|hood rat|trailer trash)\b/i,
  ],

  // Violence references (non-direct)
  violence: [
    /\b(beat(ing)? (the shit out of|up)|punch|smack|slap) (him|her|them|you)\b/i,
    /\b(blood|gore|violent) (scene|content|image|video)\b/i,
  ],

  // Spam indicators
  spam: [
    /\b(buy now|click here|limited time|act now).{0,50}(http|www|\.com)/i,
    /(http|www).{0,100}(viagra|cialis|weight loss|diet|supplement)/i,
    /\bmake \$\d+.{0,30}(working from home|online|passive income)/i,
  ],
};

class PatternTextModerator {
  private checkPatterns(
    text: string,
    patterns: Record<string, RegExp[]>
  ): { category: string; text: string }[] {
    const matches: { category: string; text: string }[] = [];

    for (const [category, regexList] of Object.entries(patterns)) {
      for (const regex of regexList) {
        const match = text.match(regex);
        if (match) {
          matches.push({ category, text: match[0] });
        }
      }
    }

    return matches;
  }

  moderate(
    text: string,
    context?: { category?: string; tags?: string[] }
  ): PatternModerationResult {
    if (!text || text.trim().length === 0) {
      return { isHarmful: false, severity: 'none', flags: [], matches: [] };
    }

    // Check BLOCK tier patterns first
    const blockMatches = this.checkPatterns(text, BLOCK_PATTERNS);
    if (blockMatches.length > 0) {
      const flags = [...new Set(blockMatches.map(m => m.category))];
      return {
        isHarmful: true,
        severity: 'block',
        flags,
        matches: blockMatches,
      };
    }

    // Check WARN tier patterns
    const warnMatches = this.checkPatterns(text, WARN_PATTERNS);
    if (warnMatches.length > 0) {
      let flags = [...new Set(warnMatches.map(m => m.category))];

      // Context-based overrides for documentation purposes
      if (context?.category === 'documentation' || 
          context?.tags?.some(tag => 
            ['police-brutality', 'documentation', 'protest', 'accountability', 'news'].includes(tag.toLowerCase())
          )) {
        // Allow violence-related language in documentation context
        flags = flags.filter(f => f !== 'violence');
      }

      if (flags.length > 0) {
        return {
          isHarmful: true,
          severity: 'warn',
          flags,
          matches: warnMatches.filter(m => flags.includes(m.category)),
        };
      }
    }

    return { isHarmful: false, severity: 'none', flags: [], matches: [] };
  }
}

export const patternModerator = new PatternTextModerator();
