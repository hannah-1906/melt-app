import { Download, Smartphone, Zap, Shield, Info } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePWAInstall } from './usePWAInstall';

interface PWAInstallDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function PWAInstallDialog({ open, onOpenChange }: PWAInstallDialogProps) {
  const { promptInstall, isInstalled, isIOSDevice, isAndroidDevice } = usePWAInstall();

  const handleInstall = async () => {
    if (isIOSDevice || isAndroidDevice) {
      // Can't programmatically install on iOS or Android, just keep dialog open to show instructions
      return;
    }
    const accepted = await promptInstall();
    if (accepted) {
      onOpenChange(false);
    }
  };

  if (isInstalled) {
    return null;
  }

  const features = [
    {
      icon: Smartphone,
      title: 'Works Offline',
      description: 'Access your sightings even without internet',
    },
    {
      icon: Zap,
      title: 'Fast & Reliable',
      description: 'Instant loading and smooth performance',
    },
    {
      icon: Shield,
      title: 'Secure',
      description: 'Your data stays safe with NOSTR encryption',
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex justify-center mb-4">
            <img 
              src="/melt-icon.png" 
              alt="Melt" 
              className="w-20 h-20 rounded-2xl shadow-lg"
            />
          </div>
          <DialogTitle className="text-center text-xl">
            Install Melt
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="why" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="why">Why Melt?</TabsTrigger>
            <TabsTrigger value="how">How to Install</TabsTrigger>
          </TabsList>
          
          <TabsContent value="why" className="space-y-3 py-4">
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                  Melt is built to be <strong>resistant to censorship</strong>. In early October 2025, ICEBlock, an ICE-tracking app, was removed from the Apple App Store at the direction of the US Government.
              </p>
              
              <div className="bg-primary/5 border-l-4 border-primary p-3 rounded">
                <p className="text-foreground">
                  Unlike traditional applications, Melt is a <strong>web application</strong> that can also be installed on your device. Therefore, since it's not something you download from an App Store, <strong>you don't need anyone's permission to access it</strong>.
                </p>
              </div>
              
              <p className="text-muted-foreground">
                  Additionally, Melt is built using a modern decentralized data storage architecture called <strong>"NOSTR"</strong>. This means the data is not stored on a single centralized database. Instead, it's stored on databases all over the world. Read the FAQ to learn more.
              </p>
            </div>
          </TabsContent>
          
          <TabsContent value="how" className="space-y-4 py-4">
            {isIOSDevice ? (
              <div>
                <h4 className="font-semibold text-sm mb-3">How to Install on iPhone/iPad:</h4>
                <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-lg p-4">
                  <ol className="text-sm text-blue-800 dark:text-blue-400 space-y-2 list-decimal list-inside">
                    <li>Tap the <strong>Share button</strong> <span className="inline-block px-1.5 py-0.5 bg-blue-100 dark:bg-blue-900 rounded text-xs">□↑</span> at the bottom of Safari</li>
                    <li>Scroll down and tap <strong>"Add to Home Screen"</strong></li>
                    <li>Tap <strong>"Add"</strong> in the top right</li>
                    <li>Find Melt on your home screen!</li>
                  </ol>
                </div>
              </div>
            ) : isAndroidDevice ? (
              <div>
                <h4 className="font-semibold text-sm mb-3">How to Install on Android:</h4>
                <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-lg p-4">
                  <ol className="text-sm text-blue-800 dark:text-blue-400 space-y-2 list-decimal list-inside">
                    <li>Tap the <strong>three-dot menu</strong> <span className="inline-block px-1.5 py-0.5 bg-blue-100 dark:bg-blue-900 rounded text-xs">⋮</span> in Chrome</li>
                    <li>Tap <strong>"Add to Home screen"</strong> or <strong>"Install app"</strong></li>
                    <li>Tap <strong>"Add"</strong> or <strong>"Install"</strong> to confirm</li>
                    <li>Find Melt on your home screen!</li>
                  </ol>
                </div>
              </div>
            ) : (
              <div>
                <h4 className="font-semibold text-sm mb-3">How to Install:</h4>
                <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-lg p-4">
                  <ol className="text-sm text-blue-800 dark:text-blue-400 space-y-2 list-decimal list-inside">
                    <li>Click <strong>"Install Now"</strong> below</li>
                    <li>Confirm when your browser asks</li>
                    <li>Find Melt in your apps or on your desktop!</li>
                  </ol>
                </div>
              </div>
            )}
            
            <div className="space-y-2">
              <h4 className="font-semibold text-sm">What happens when you install?</h4>
              <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
                <li>Melt gets its own icon on your device</li>
                <li>Opens in full-screen like a native app</li>
                <li>Works offline after first visit</li>
                <li>Automatically updates in the background</li>
                <li>No app store approval needed</li>
              </ul>
            </div>
            
            <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-lg p-3">
              <p className="text-sm text-amber-800 dark:text-amber-400">
                <strong>⚠️ Note:</strong> This is a Progressive Web App (PWA). It's just a website with superpowers. You can uninstall it anytime like any other app.
              </p>
            </div>
          </TabsContent>
        </Tabs>

        <div className="flex gap-2 pt-2">
          {isIOSDevice || isAndroidDevice ? (
            <Button
              onClick={() => onOpenChange(false)}
              className="flex-1"
            >
              Got It
            </Button>
          ) : (
            <>
              <Button
                onClick={handleInstall}
                className="flex-1 gap-2"
              >
                <Download className="h-4 w-4" />
                Install Now
              </Button>
              <Button
                onClick={() => onOpenChange(false)}
                variant="outline"
                className="flex-1"
              >
                Maybe Later
              </Button>
            </>
          )}
        </div>

        <p className="text-xs text-center text-muted-foreground pt-2">
          Melt is free, open, and community-driven. You can uninstall anytime.
        </p>
      </DialogContent>
    </Dialog>
  );
}
