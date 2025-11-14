import { useState, useEffect } from 'react';

interface BeforeInstallPromptEvent extends Event {
prompt: () => Promise<void>;
userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;  
}

// Detect if user is on iOS
const isIOS = () => {
return /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
};

// Detect if user is on Android
const isAndroid = () => {
  return /Android/.test(navigator.userAgent);
};

// Detect if user is on standalone mode (already installed)
const isInStandaloneMode = () => {
return window.matchMedia('(display-mode: standalone)').matches || 
   (window.navigator as any).standalone === true;
};

export function usePWAInstall() {
const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
const [isInstallable, setIsInstallable] = useState(false);
const [isInstalled, setIsInstalled] = useState(false);
const [isIOSDevice, setIsIOSDevice] = useState(false);
  const [isAndroidDevice, setIsAndroidDevice] = useState(false);

useEffect(() => {
// Check if running on iOS or Android
const ios = isIOS();
const android = isAndroid();
    setIsIOSDevice(ios);
    setIsAndroidDevice(android);

// Check if app is already installed
if (isInStandaloneMode()) {
setIsInstalled(true);
  return;
    }

// On iOS Safari, we can't use beforeinstallprompt, so always show as installable
    if (ios) {
  setIsInstallable(true);
return;
}

  // For other browsers, listen for the beforeinstallprompt event
    const handleBeforeInstallPrompt = (e: Event) => {
    e.preventDefault();
  setDeferredPrompt(e as BeforeInstallPromptEvent);
setIsInstallable(true);
console.log('[PWA] Install prompt ready');
};

const handleAppInstalled = () => {
  console.log('[PWA] App installed successfully');
  setIsInstalled(true);
      setIsInstallable(false);
  setDeferredPrompt(null);
};

window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);

  return () => {
  window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.removeEventListener('appinstalled', handleAppInstalled);
  };
  }, []);

const promptInstall = async () => {
// On iOS, we can't programmatically trigger install
if (isIOSDevice) {
  console.log('[PWA] iOS detected - user must install via Share menu');
return false;
}

if (!deferredPrompt) {
console.log('[PWA] No install prompt available');
  return false;
    }

  deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
  console.log(`[PWA] User response: ${outcome}`);

setDeferredPrompt(null);
setIsInstallable(false);

return outcome === 'accepted';
};

  const dismissInstall = () => {
    setIsInstallable(false);
    localStorage.setItem('pwa-install-dismissed', Date.now().toString());
  };

  const shouldShowPrompt = () => {
    if (!isInstallable || isInstalled) return false;
    
    const dismissed = localStorage.getItem('pwa-install-dismissed');
    if (dismissed) {
      const dismissedTime = parseInt(dismissed);
      const sevenDaysAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);
      if (dismissedTime > sevenDaysAgo) {
        return false;
      }
    }

    return true;
  };

  return {
    isInstallable,
    isInstalled,
    isIOSDevice,
    isAndroidDevice,
    promptInstall,
    dismissInstall,
    shouldShowPrompt,
  };
}
