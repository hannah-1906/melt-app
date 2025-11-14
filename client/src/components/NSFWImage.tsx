import { useState, useEffect, useRef } from 'react';
import { Eye, EyeOff, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { nsfwCache } from '@/lib/nsfwCache';
import { TIMEOUTS } from '@/lib/constants';

interface NSFWImageProps {
  src: string;
  alt: string;
  className?: string;
  onClick?: (e: React.MouseEvent) => void;
  dataTestId?: string;
  threshold?: number; // NSFW threshold (0-1), default 0.6
  onNSFWDetected?: (severity: 'none' | 'blur' | 'hide') => void; // Callback for NSFW detection
}

interface NSFWPrediction {
  className: string;
  probability: number;
}

// Declare global types for CDN-loaded libraries
declare global {
  interface Window {
    tf: any;
    nsfwjs: any;
  }
}

export default function NSFWImage({ 
  src, 
  alt, 
  className = '', 
  onClick,
  dataTestId,
  threshold = 0.6,
  onNSFWDetected
}: NSFWImageProps) {
  // Check cache first for instant results
  const cachedResult = nsfwCache.get(src);
  const [isNSFW, setIsNSFW] = useState(cachedResult ? cachedResult.severity !== 'none' : false);
  const [nsfwSeverity, setNsfwSeverity] = useState<'none' | 'blur' | 'hide'>(cachedResult?.severity || 'none');
  const [isRevealed, setIsRevealed] = useState(false);
  const [isLoading, setIsLoading] = useState(!cachedResult); // Skip loading if cached
  const [error, setError] = useState<string | null>(null);
  const [predictions, setPredictions] = useState<NSFWPrediction[]>([]);
  const imgRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [scriptsLoaded, setScriptsLoaded] = useState(false);
  const [nsfwEnabled, setNsfwEnabled] = useState(true); // Enabled - using local model files

  // Load TensorFlow.js and nsfwjs from CDN
  useEffect(() => {
    const loadScripts = async () => {
      // Check if already loaded
      if (window.tf && window.nsfwjs) {
        setScriptsLoaded(true);
        return;
      }

      try {
        // Load TensorFlow.js 4.x (better compatibility with nsfwjs models)
        if (!window.tf) {
          console.log('[NSFWImage] Loading TensorFlow.js 4.11.0...');
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.11.0/dist/tf.min.js';
            script.async = true;
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
          });
          console.log('[NSFWImage] TensorFlow.js loaded');
        }

        // Wait a moment for TF to initialize
        await new Promise(resolve => setTimeout(resolve, 100));

        // Load nsfwjs
        if (!window.nsfwjs) {
          console.log('[NSFWImage] Loading nsfwjs...');
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/nsfwjs@2.4.2/dist/nsfwjs.min.js';
            script.async = true;
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
          });
          console.log('[NSFWImage] nsfwjs loaded');
        }

        setScriptsLoaded(true);
        console.log('[NSFWImage] All scripts loaded successfully');
      } catch (err) {
        console.error('[NSFWImage] Failed to load scripts:', err);
        setError('Failed to load NSFW detection');
        setIsLoading(false);
      }
    };

    loadScripts();
  }, []);

  // Notify parent immediately if cached
  useEffect(() => {
    if (cachedResult && onNSFWDetected) {
      console.log('[NSFWImage] Using cached result for', src, ':', cachedResult.severity);
      onNSFWDetected(cachedResult.severity);
    }
  }, []);

  useEffect(() => {
    // Skip check if we have a cached result
    if (cachedResult) {
      console.log('[NSFWImage] Using cache, skipping detection for', src);
      return;
    }

    if (!nsfwEnabled || !scriptsLoaded) {
      if (!nsfwEnabled) {
        setIsLoading(false);
        // Notify parent that NSFW detection is disabled
        if (onNSFWDetected) {
          onNSFWDetected('none');
        }
      }
      return;
    }

    // Timeout fallback: if NSFW detection takes more than the configured timeout, assume 'none' and show the image
    const timeoutId = setTimeout(() => {
      console.warn(`[NSFWImage] NSFW detection timeout after ${TIMEOUTS.NSFW_DETECTION / 1000}s, defaulting to none`);
      setIsLoading(false);
      setIsNSFW(false);
      setNsfwSeverity('none');
      // Cache the 'none' result so we don't re-check
      nsfwCache.set(src, 'none', {});
      if (onNSFWDetected) {
        onNSFWDetected('none');
      }
    }, TIMEOUTS.NSFW_DETECTION);

    let mounted = true;
    let model: any = null;

    const checkImage = async () => {
      if (!imgRef.current || !src) {
        setIsLoading(false);
        return;
      }

      try {
        // Wait for image to load
        if (!imgRef.current.complete) {
          await new Promise((resolve, reject) => {
            if (imgRef.current) {
              imgRef.current.onload = resolve;
              imgRef.current.onerror = (error) => {
                console.warn('[NSFWImage] Image failed to load, skipping NSFW check');
                if (mounted) {
                  setIsLoading(false);
                  setIsNSFW(false);
                  setNsfwSeverity('none');
                  // Cache the 'none' result so we don't re-check failed images
                  nsfwCache.set(src, 'none', {});
                  // Notify parent that detection failed - default to 'none'
                  if (onNSFWDetected) {
                    onNSFWDetected('none');
                  }
                }
                resolve(null); // Resolve instead of reject - show image anyway
              };
            }
          });
        }

        if (!mounted || !imgRef.current) return;

        // Check if image actually loaded with valid dimensions
        if (imgRef.current.naturalWidth === 0 || imgRef.current.naturalHeight === 0) {
          console.warn('[NSFWImage] Image has invalid dimensions, skipping NSFW check');
          setIsLoading(false);
          setIsNSFW(false);
          // Notify parent that detection failed - default to 'none'
          if (onNSFWDetected) {
            onNSFWDetected('none');
          }
          return;
        }

        // Set TensorFlow backend
        console.log('[NSFWImage] Setting up TensorFlow backend...');
        await window.tf.ready();
        console.log('[NSFWImage] TensorFlow ready');

        // Load NSFW model from local files
        console.log('[NSFWImage] Loading NSFW model from /mobilenet_v2_mid/...');
        try {
          // Load from locally hosted model files
          model = await window.nsfwjs.load('/mobilenet_v2_mid/', { type: 'graph' });
          console.log('[NSFWImage] Local model loaded successfully');
        } catch (modelError) {
          console.error('[NSFWImage] Failed to load local model:', modelError);
          throw new Error('Could not load local NSFW detection model');
        }

        if (!mounted || !imgRef.current) return;

        // Classify the image
        console.log('[NSFWImage] Classifying image...');
        const predictions = await model.classify(imgRef.current);
        
        if (!mounted) return;

        setPredictions(predictions);

        // Get prediction values for each category
        const getProbability = (className: string) => {
          const pred = predictions.find((p: NSFWPrediction) => p.className === className);
          return pred ? pred.probability : 0;
        };

        const drawing = getProbability('Drawing');
        const neutral = getProbability('Neutral');
        const hentai = getProbability('Hentai');
        const porn = getProbability('Porn');
        const sexy = getProbability('Sexy');

        // TIER 2 (HIDE): Most severe - hide entire post/sighting
        // Hide anything that shows signs of porn/hentai content
        // More conservative thresholds to catch potentially explicit content
        const isExplicitDrawing = drawing > 0.5 && neutral < 0.1;
        const isExplicit = hentai > 0.01 || porn > 0.01 || sexy > 0.15; // Lower thresholds for porn/hentai
        const shouldHide = isExplicitDrawing || isExplicit;

        // TIER 1 (BLUR): Less severe - just blur the image
        // (Drawing > 50% AND Neutral > 10%) - likely suggestive drawn content
        const shouldBlur = drawing > 0.5 && neutral > 0.1;

        // Determine final severity
        let severity: 'none' | 'blur' | 'hide' = 'none';
        if (shouldHide) {
          severity = 'hide';
        } else if (shouldBlur) {
          severity = 'blur';
        }

        setNsfwSeverity(severity);
        setIsNSFW(severity !== 'none');
        setIsLoading(false);

        // Cache the result for future loads
        nsfwCache.set(src, severity, {
          drawing,
          neutral,
          hentai,
          porn,
          sexy,
        });

        // Notify parent component of the severity level
        if (onNSFWDetected) {
          onNSFWDetected(severity);
        }
        // Log predictions for debugging
        console.log('[NSFWImage] Predictions:', predictions);
        console.log('[NSFWImage] Detection values:', {
          drawing: (drawing * 100).toFixed(1) + '%',
          neutral: (neutral * 100).toFixed(1) + '%',
          hentai: (hentai * 100).toFixed(1) + '%',
          porn: (porn * 100).toFixed(1) + '%',
          sexy: (sexy * 100).toFixed(1) + '%',
        });
        console.log('[NSFWImage] TIER 2 (Hide):', shouldHide, `(ExplicitDrawing: ${isExplicitDrawing}, Explicit: ${isExplicit})`);
        console.log('[NSFWImage] TIER 1 (Blur):', shouldBlur);
        console.log('[NSFWImage] Final severity:', severity);
      } catch (err) {
        console.error('[NSFWImage] Error checking image:', err);
        if (mounted) {
          setError('Failed to check image content');
          setIsLoading(false);
          // On error, don't blur - show the image
          setIsNSFW(false);
          // Notify parent that detection failed - default to 'none'
          if (onNSFWDetected) {
            onNSFWDetected('none');
          }
        }
      }
    };

    checkImage();

    return () => {
      mounted = false;
      clearTimeout(timeoutId);
      // Clean up TensorFlow resources
      if (model && model.dispose) {
        try {
          model.dispose();
        } catch (e) {
          console.error('[NSFWImage] Error disposing model:', e);
        }
      }
    };
  }, [src, threshold, scriptsLoaded, onNSFWDetected]);

  const handleReveal = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsRevealed(!isRevealed);
  };

  const handleImageClick = (e: React.MouseEvent) => {
    if (isNSFW && !isRevealed) {
      e.stopPropagation();
      return;
    }
    onClick?.(e);
  };

  return (
    <div className="relative">
      {/* Hidden image for NSFW detection */}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        className="hidden"
        crossOrigin="anonymous"
        onError={() => {
          // If image fails to load with CORS, disable NSFW check
          console.warn('[NSFWImage] CORS error on image, skipping NSFW check');
          setIsLoading(false);
          setIsNSFW(false);
          // Notify parent that detection failed - default to 'none'
          if (onNSFWDetected) {
            onNSFWDetected('none');
          }
        }}
      />

      {/* Loading state - Simple skeleton to avoid UI glitches */}
      {isLoading ? (
        <div className={`${className} bg-muted animate-pulse`} style={{ minHeight: '200px' }} />
      ) : (
        /* Visible image container */
        <div className="relative">
          <img
            src={src}
            alt={alt}
            className={`${className} ${
              isNSFW && !isRevealed ? 'blur-3xl' : ''
            } transition-all duration-300`}
            onClick={handleImageClick}
            data-testid={dataTestId}
          />

          {/* NSFW Overlay - Only for blur severity, hide severity is handled by parent */}
          {isNSFW && nsfwSeverity === 'blur' && !isRevealed && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 backdrop-blur-sm">
              <AlertTriangle className="w-12 h-12 text-yellow-500 mb-3" />
              <p className="text-white text-sm font-medium mb-2">Potentially Sensitive Content</p>
              <p className="text-white/70 text-xs mb-4 px-4 text-center">
                This image may contain content that some users find sensitive
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleReveal}
                className="gap-2"
              >
                <Eye className="w-4 h-4" />
                Show Image
              </Button>
            </div>
          )}

          {/* Hide button when revealed */}
          {isNSFW && nsfwSeverity === 'blur' && isRevealed && (
            <div className="absolute top-2 right-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleReveal}
                className="gap-2 opacity-80 hover:opacity-100"
              >
                <EyeOff className="w-4 h-4" />
                Hide
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Canvas for rendering (not displayed) */}
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
