/**
 * ML-Based Text Moderation using Transformer.js
 * Provides sophisticated content detection using language models
 */

interface MLModerationResult {
  isHarmful: boolean;
  severity: 'none' | 'warn' | 'block';
  toxicityScore: number;
  categories: { label: string; score: number }[];
}

// Declare global types for Transformer.js
declare global {
  interface Window {
    transformers: any;
  }
}

class MLTextModerator {
  private classifier: any = null;
  private initialized = false;
  private initializing = false;
  private initPromise: Promise<void> | null = null;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    if (this.initializing && this.initPromise) return this.initPromise;

    this.initializing = true;
    this.initPromise = this._doInitialize();
    await this.initPromise;
  }

  private async _doInitialize(): Promise<void> {
    try {
      console.log('[MLTextModerator] Loading Transformer.js...');

      // Dynamically load Transformer.js from CDN
      if (!window.transformers) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2';
          script.type = 'module';
          script.async = true;
          
          script.onload = () => {
            console.log('[MLTextModerator] Transformer.js loaded');
            resolve();
          };
          
          script.onerror = (error) => {
            console.error('[MLTextModerator] Failed to load Transformer.js:', error);
            reject(error);
          };
          
          document.head.appendChild(script);
        });

        // Wait for the library to be available
        let attempts = 0;
        while (!window.transformers && attempts < 50) {
          await new Promise(resolve => setTimeout(resolve, 100));
          attempts++;
        }

        if (!window.transformers) {
          throw new Error('Transformer.js not available after loading');
        }
      }

      console.log('[MLTextModerator] Initializing text classification model...');
      
      // Load a lightweight toxicity detection model
      const { pipeline } = window.transformers;
      this.classifier = await pipeline(
        'text-classification',
        'Xenova/toxic-bert',
        { quantized: true } // Use quantized model for better performance
      );

      this.initialized = true;
      this.initializing = false;
      console.log('[MLTextModerator] Model initialized successfully');
    } catch (error) {
      this.initializing = false;
      this.initialized = false;
      console.error('[MLTextModerator] Failed to initialize:', error);
      throw error;
    }
  }

  async moderate(text: string): Promise<MLModerationResult> {
    // Return safe result if not initialized or text is empty
    if (!text || text.trim().length === 0) {
      return {
        isHarmful: false,
        severity: 'none',
        toxicityScore: 0,
        categories: [],
      };
    }

    try {
      // Try to initialize if not already done
      if (!this.initialized && !this.initializing) {
        await this.initialize();
      }

      // If still not initialized, return safe result
      if (!this.initialized) {
        console.warn('[MLTextModerator] Model not initialized, skipping ML check');
        return {
          isHarmful: false,
          severity: 'none',
          toxicityScore: 0,
          categories: [],
        };
      }

      // Truncate text if too long (models have token limits)
      const truncatedText = text.length > 512 ? text.substring(0, 512) : text;

      // Run classification
      const result = await this.classifier(truncatedText, {
        topk: null, // Return all labels
      });

      console.log('[MLTextModerator] Classification result:', result);

      // Parse results - toxic-bert returns labels like "toxic", "severe_toxic", etc.
      const toxicCategories = result.filter((r: any) =>
        r.label.toLowerCase().includes('toxic') ||
        r.label.toLowerCase().includes('threat') ||
        r.label.toLowerCase().includes('insult') ||
        r.label.toLowerCase().includes('hate')
      );

      // Get highest toxicity score
      const maxToxicScore = toxicCategories.length > 0
        ? Math.max(...toxicCategories.map((r: any) => r.score))
        : 0;

      // Determine severity based on score
      let severity: 'none' | 'warn' | 'block' = 'none';
      if (maxToxicScore > 0.85) {
        severity = 'block';
      } else if (maxToxicScore > 0.6) {
        severity = 'warn';
      }

      return {
        isHarmful: maxToxicScore > 0.6,
        severity,
        toxicityScore: maxToxicScore,
        categories: toxicCategories.map((r: any) => ({
          label: r.label,
          score: r.score,
        })),
      };
    } catch (error) {
      console.error('[MLTextModerator] Error during moderation:', error);
      // On error, fail safe - don't block content
      return {
        isHarmful: false,
        severity: 'none',
        toxicityScore: 0,
        categories: [],
      };
    }
  }

  isInitialized(): boolean {
    return this.initialized;
  }
}

export const mlTextModerator = new MLTextModerator();
