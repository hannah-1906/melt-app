import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Checkbox } from '@/components/ui/checkbox';
import { Copy, Key, RefreshCw, Eye, EyeOff, AlertTriangle, Check, Building2, ExternalLink, ChevronDown, Info, ShieldAlert } from 'lucide-react';
import type { UserKeys } from '@shared/schema';
import { generateKeys, importKeysFromNsec } from '@/lib/nostr';

interface NostrKeyManagerProps {
  keys: UserKeys | null;
  onKeysChange: (keys: UserKeys) => void;
  onClearKeys: () => void;
  showOrgButton?: boolean;
}

export default function NostrKeyManager({ keys, onKeysChange, onClearKeys, showOrgButton = true }: NostrKeyManagerProps) {
  const [showPrivateKey, setShowPrivateKey] = useState(false);
  const [importKey, setImportKey] = useState('');
  const [copiedPublic, setCopiedPublic] = useState(false);
  const [copiedPrivate, setCopiedPrivate] = useState(false);
  const [showNostrInfo, setShowNostrInfo] = useState(false);
  const [pendingKeys, setPendingKeys] = useState<UserKeys | null>(null);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [hasConfirmedSave, setHasConfirmedSave] = useState(false);

  const handleGenerateKeys = () => {
    console.log('[NostrKeyManager] Generate keys button clicked');
    try {
      const newKeys = generateKeys();
      console.log('[NostrKeyManager] Keys generated successfully:', newKeys.publicKey);
      setPendingKeys(newKeys);
      setShowConfirmDialog(true);
      setHasConfirmedSave(false);
    } catch (error) {
      console.error('[NostrKeyManager] Error generating keys:', error);
    }
  };

  const handleConfirmKeys = () => {
    console.log('[NostrKeyManager] Confirm keys clicked, hasConfirmedSave:', hasConfirmedSave);
    if (pendingKeys && hasConfirmedSave) {
      console.log('[NostrKeyManager] Saving keys to storage');
      onKeysChange(pendingKeys);
      setShowConfirmDialog(false);
      setPendingKeys(null);
      setHasConfirmedSave(false);
    }
  };

  const handleCancelKeys = () => {
    console.log('[NostrKeyManager] Cancel keys clicked');
    setPendingKeys(null);
    setShowConfirmDialog(false);
    setHasConfirmedSave(false);
  };

  const handleImportKeys = () => {
    if (!importKey.trim()) return;
    
    try {
      // Try importing as nsec first
      if (importKey.trim().startsWith('nsec')) {
        const keys = importKeysFromNsec(importKey);
        onKeysChange(keys);
        setImportKey('');
        return;
      }
      
      // Fall back to JSON import
      const parsed = JSON.parse(importKey);
      if (parsed.publicKey && parsed.privateKey) {
        onKeysChange(parsed);
        setImportKey('');
      }
    } catch (error) {
      console.error('Failed to import keys:', error);
      // Could add a toast notification here
    }
  };

  const copyToClipboard = async (text: string, isPrivate: boolean = false) => {
    await navigator.clipboard.writeText(text);
    if (isPrivate) {
      setCopiedPrivate(true);
      setTimeout(() => setCopiedPrivate(false), 2000);
    } else {
      setCopiedPublic(true);
      setTimeout(() => setCopiedPublic(false), 2000);
    }
  };

  // ✅ FIX: Render confirmation dialog at component level so it's always available
  const confirmationDialog = (
    <Dialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
      <DialogContent className="sm:max-w-md" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-5 w-5" />
            Save Your Private Key!
          </DialogTitle>
          <DialogDescription>
            This is critical for keeping access to your identity
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-4">
          <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-lg p-4">
            <p className="text-sm text-amber-900 dark:text-amber-300 font-semibold mb-2">
              ⚠️ Your identity on this decentralized infrastructure is tied to your public/private key pair.
            </p>
            <ul className="text-sm text-amber-800 dark:text-amber-400 space-y-2 list-disc list-inside">
              <li><strong>If you lose your private key</strong>, you cannot recover this identity</li>
              <li>You can create a new identity, but you'll <strong>lose all your reputation</strong>. This means losing: posts, comments, likes, followers, and trust</li>
            </ul>
          </div>

          {pendingKeys && (
            <div className="space-y-2">
              <Label className="text-sm font-semibold">Your Private Key (copy this now):</Label>
              <div className="flex gap-2">
                <Input
                  readOnly
                  value={pendingKeys.privateKey}
                  className="font-mono text-xs"
                />
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => copyToClipboard(pendingKeys.privateKey, true)}
                >
                  {copiedPrivate ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                💡 Save this in a password manager, write it down, or store it somewhere safe
              </p>
            </div>
          )}

          <div className="flex items-start space-x-2 bg-muted p-4 rounded-lg">
            <Checkbox 
              id="confirm-save" 
              checked={hasConfirmedSave}
              onCheckedChange={(checked) => setHasConfirmedSave(checked as boolean)}
            />
            <label
              htmlFor="confirm-save"
              className="text-sm leading-tight cursor-pointer"
            >
              <strong>I have saved my private key somewhere safe.</strong> I understand that if I lose it, I cannot recover this identity and will lose all my reputation.
            </label>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={handleCancelKeys}
          >
            Cancel
          </Button>
          <Button
            onClick={handleConfirmKeys}
            disabled={!hasConfirmedSave}
            className="gap-2"
          >
            <Check className="h-4 w-4" />
            I've Saved It - Continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  if (!keys) {
    return (
      <>
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Key className="w-5 h-5" />
                  Set Up Your Profile
                </CardTitle>
                <CardDescription>
                  Create your account to post and interact with the community.
                </CardDescription>
              </div>
              
              {/* Organization Info Dialog */}
              {showOrgButton && (
                <Dialog>
                  <DialogTrigger asChild>
                    <Button variant="outline" size="sm" className="gap-2">
                      <Building2 className="h-4 w-4" />
                      <span className="hidden sm:inline">Organization?</span>
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-md">
                    <DialogHeader>
                      <DialogTitle className="flex items-center gap-2">
                        <Building2 className="h-5 w-5" />
                        Verifying Your Organization
                      </DialogTitle>
                      <DialogDescription>
                        How organizations prove authenticity on decentralized networks
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 text-sm">
                      <p>
                        Melt is built on a <strong>decentralized, censorship-resistant</strong> network with no central authority. 
                        All participants use cryptographic keys instead of usernames.
                      </p>
                      
                      <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-lg p-3">
                        <p className="font-semibold text-blue-900 dark:text-blue-300 mb-2">
                          How to verify your organization:
                        </p>
                        <ol className="space-y-2 text-blue-800 dark:text-blue-400 text-xs list-decimal list-inside">
                          <li>Generate your keys below</li>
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
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-lg p-4">
              <div className="flex gap-3">
                <Info className="h-5 w-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
                <div className="space-y-2 text-sm">
                  <p className="text-blue-900 dark:text-blue-300">
                    <strong>To post and interact, you'll need a secure key pair.</strong> Think of it like creating a username and password, but more secure.
                  </p>
                  <p className="text-blue-800 dark:text-blue-400">
                    Your <strong>public key</strong> is like your username - you can share it freely. Your <strong>private key</strong> is like your password - keep it safe!
                  </p>
                </div>
              </div>
            </div>

            <Button 
              type="button"
              onClick={handleGenerateKeys} 
              className="w-full"
              size="lg"
              data-testid="button-generate-keys"
            >
              <RefreshCw className="mr-2 h-4 w-4" />
              Create My Profile
            </Button>

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">Or</span>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="import-key">Already have a private key?</Label>
              <Input
                id="import-key"
                placeholder="nsec1..."
                value={importKey}
                onChange={(e) => setImportKey(e.target.value)}
                data-testid="input-import-keys"
              />
              <p className="text-xs text-muted-foreground">
                If you've used Melt before, you can restore your account with your private key
              </p>
              <Button 
                onClick={handleImportKeys} 
                variant="outline" 
                className="w-full"
                disabled={!importKey.trim()}
                data-testid="button-import-keys"
              >
                Restore My Profile
              </Button>
            </div>

            {/* Collapsible NOSTR Info */}
            <Collapsible open={showNostrInfo} onOpenChange={setShowNostrInfo}>
              <CollapsibleTrigger asChild>
                <Button variant="ghost" className="w-full flex items-center justify-between p-4 h-auto">
                  <span className="text-sm font-medium">Want to learn more about how this works?</span>
                  <ChevronDown className={`h-4 w-4 transition-transform ${showNostrInfo ? 'rotate-180' : ''}`} />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-4">
                <div className="bg-muted/50 rounded-lg p-4 space-y-3 text-sm">
                  <h4 className="font-semibold">About the Technology</h4>
                  
                  <p className="text-muted-foreground">
                    Melt uses <strong>NOSTR</strong> (Notes and Other Stuff Transmitted by Relays) - a decentralized protocol that makes Melt censorship-resistant and allows users to remain truly anonymous on the app.
                  </p>
                  
                  <div className="space-y-2">
                    <p className="text-muted-foreground">
                      <strong>What this means for you:</strong>
                    </p>
                    <ul className="list-disc list-inside space-y-1 text-muted-foreground ml-2">
                      <li>No central company controls your data</li>
                      <li>Your posts are stored on servers worldwide</li>
                      <li>No one can delete your account or stop you from seeing public information</li>
                    </ul>
                  </div>
                  
                  <div className="bg-background border rounded-lg p-3 mt-3">
                    <p className="text-xs text-muted-foreground">
                      Each user has a public key (for identity) and a private key (to sign messages), verifying authenticity through cryptography rather than trusting a central authority.
                    </p>
                  </div>
                  
                  <a 
                    href="https://www.forbes.com/sites/digital-assets/2024/07/17/your-guide-to-nostr-the-decentralized-network-for-everything/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 text-primary hover:underline text-xs"
                  >
                    Read more about NOSTR in Forbes
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </CollapsibleContent>
            </Collapsible>
          </CardContent>
        </Card>
        {confirmationDialog}
      </>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Key className="w-5 h-5" />
              Your Profile Keys
            </CardTitle>
            <Badge variant="outline" className="gap-1">
              <div className="w-2 h-2 rounded-full bg-status-online" />
              Active
            </Badge>
          </div>
          <CardDescription>
            Your secure credentials for posting and interacting
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Public Key (shareable)</Label>
            <div className="flex gap-2">
              <Input
                readOnly
                value={keys.publicKey}
                className="font-mono text-xs md:text-sm"
                data-testid="input-public-key"
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => copyToClipboard(keys.publicKey)}
                data-testid="button-copy-public"
              >
                {copiedPublic ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              This is like your username - you can share it freely with others
            </p>
          </div>

          <div className="space-y-2">
            <Label>Private Key (keep secret!)</Label>
            <div className="flex gap-2">
              <Input
                readOnly
                type={showPrivateKey ? 'text' : 'password'}
                value={keys.privateKey}
                className="font-mono text-xs md:text-sm"
                data-testid="input-private-key"
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => setShowPrivateKey(!showPrivateKey)}
                data-testid="button-toggle-private"
              >
                {showPrivateKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={() => copyToClipboard(keys.privateKey, true)}
                data-testid="button-copy-private"
              >
                {copiedPrivate ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              This is like your password - never share it with anyone
            </p>
          </div>

          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription className="text-sm space-y-2">
              <p>
                <strong>Important: Save your private key somewhere safe!</strong>
              </p>
              <p>
                If you lose it, you can always create a new profile, but you'll need to rebuild your reputation - you'll lose your posts, comments, likes, and followers.
              </p>
              <p className="text-xs text-muted-foreground mt-2">
                💡 Tip: Copy it to a password manager or write it down and store it securely.
              </p>
            </AlertDescription>
          </Alert>

          <div className="pt-2 border-t">
            <Button
              variant="destructive"
              onClick={onClearKeys}
              className="w-full"
              data-testid="button-clear-keys"
            >
              Remove Keys (Sign Out)
            </Button>
          </div>
        </CardContent>
      </Card>
      {confirmationDialog}
    </>
  );
}
