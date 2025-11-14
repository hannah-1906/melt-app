import { useState, useEffect } from 'react';
import { useLocation } from 'wouter';
import { Building2 } from 'lucide-react';
import NostrKeyManager from '@/components/NostrKeyManager';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { ExternalLink } from 'lucide-react';
import type { UserKeys, RelayConnection } from '@shared/schema';
import { getKeysFromStorage, saveKeysToStorage, clearKeysFromStorage, DEFAULT_RELAYS } from '@/lib/nostr';

export default function SetupIdentity() {
  const [, setLocation] = useLocation();
  const [userKeys, setUserKeys] = useState<UserKeys | null>(null);
  const [relays, setRelays] = useState<RelayConnection[]>([]);

  // Load keys on mount
  useEffect(() => {
    const keys = getKeysFromStorage();
    setUserKeys(keys);
    
    // Update relay status
    if (!keys) {
      setRelays(DEFAULT_RELAYS.map(url => ({
        url,
        connected: false,
        status: 'disconnected' as const,
      })));
    } else {
      setRelays(DEFAULT_RELAYS.map(url => ({
        url,
        connected: true,
        status: 'connected' as const,
      })));
    }
  }, []);

  // When keys are set, redirect to profile
  useEffect(() => {
    if (userKeys) {
      setLocation('/profile');
    }
  }, [userKeys, setLocation]);

  const handleKeysChange = (keys: UserKeys) => {
    setUserKeys(keys);
    saveKeysToStorage(keys);
    
    setRelays(DEFAULT_RELAYS.map(url => ({
      url,
      connected: true,
      status: 'connected' as const,
    })));
  };

  const handleClearKeys = () => {
    setUserKeys(null);
    clearKeysFromStorage();
    
    setRelays(DEFAULT_RELAYS.map(url => ({
      url,
      connected: false,
      status: 'disconnected' as const,
    })));
  };

  return (
    <div className="h-full overflow-y-auto bg-background">
      <div className="max-w-2xl mx-auto p-4 md:p-6 space-y-4">
        {/* Organization Info Button at Top */}
        <div className="flex justify-end">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" className="gap-2">
                <Building2 className="h-4 w-4" />
                Organization?
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Building2 className="h-5 w-5" />
                  Verifying Your Organization on NOSTR
                </DialogTitle>
                <DialogDescription>
                  How organizations prove authenticity on decentralized networks
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <p>
                  NOSTR is a <strong>decentralized, censorship-resistant</strong> network with no central authority. 
                  All participants use cryptographic public/private keys instead of usernames.
                </p>
                
                <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-lg p-3">
                  <p className="font-semibold text-blue-900 dark:text-blue-300 mb-2">
                    How to verify your organization:
                  </p>
                  <ol className="space-y-2 text-blue-800 dark:text-blue-400 text-xs list-decimal list-inside">
                    <li>Generate your NOSTR keys</li>
                    <li>Publish your public key via official channels (website, press release, social media)</li>
                    <li>All your posts are cryptographically signed and verifiable</li>
                  </ol>
                </div>
                
                <p>
                  <strong>No "verified checkmarks" needed.</strong> Users verify authenticity by checking your 
                  publicly announced key. Once you publicize your public key, everyone can verify your posts 
                  are genuine—no central authority required.
                </p>
                
                <a 
                  href="https://www.forbes.com/sites/digital-assets/2024/07/17/your-guide-to-nostr-the-decentralized-network-for-everything/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-primary hover:underline"
                >
                  Learn more about NOSTR
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {/* NOSTR Identity Section */}
        <NostrKeyManager
          keys={userKeys}
          onKeysChange={handleKeysChange}
          onClearKeys={handleClearKeys}
          showOrgButton={false}
        />
      </div>
    </div>
  );
}
