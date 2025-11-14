import { useState, useEffect, useMemo } from 'react';
import { X, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePWAInstall } from './usePWAInstall';

export default function PWAInstallBanner() {
  const { isInstallable, isInstalled, promptInstall, dismissInstall, shouldShowPrompt } = usePWAInstall();
  const [isVisible, setIsVisible] = useState(false);

  // Only show on desktop devices
  // Mobile devices have native install prompts that work better
  const isMobile = useMemo(
    () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent),
    []
  );

  useEffect(() => {
    if (shouldShowPrompt()) {
      const timer = setTimeout(() => {
        setIsVisible(true);
      }, 5000);

      return () => clearTimeout(timer);
    }
  }, [shouldShowPrompt]);

  const handleInstall = async () => {
    const accepted = await promptInstall();
    if (accepted) {
      setIsVisible(false);
    }
  };

  const handleDismiss = () => {
    dismissInstall();
    setIsVisible(false);
  };

  // Don't show on mobile devices or if not installable/installed
  if (isMobile || !isVisible || isInstalled || !isInstallable) {
    return null;
  }

  return (
    <div 
      className="fixed bottom-20 md:bottom-4 left-4 right-4 md:left-auto md:right-4 md:max-w-md z-[1001] animate-in slide-in-from-bottom duration-300"
      role="alert"
      aria-live="polite"
    >
      <div className="bg-card border border-border rounded-lg shadow-lg p-4">
        <div className="flex items-start gap-3">
          <div className="flex-shrink-0">
            <img 
              src="/melt-icon.png" 
              alt="Melt" 
              className="w-12 h-12 rounded-lg"
            />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-sm mb-1">
              Install Melt
            </h3>
            <p className="text-sm text-muted-foreground mb-3">
              Install the Melt app for a better experience.
            </p>
            <div className="flex gap-2">
              <Button
                onClick={handleInstall}
                size="sm"
                className="gap-2"
              >
                <Download className="h-4 w-4" />
                Install
              </Button>
              <Button
                onClick={handleDismiss}
                variant="ghost"
                size="sm"
              >
                Not now
              </Button>
            </div>
          </div>
          <button
            onClick={handleDismiss}
            className="flex-shrink-0 text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
