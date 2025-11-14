import { useState, useEffect } from 'react';
import { UserX, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import ProfileDisplay, { ProfileAvatar } from '@/components/ProfileDisplay';
import { getMuteList, removeFromMuteList } from '@/lib/muteLists';
import * as nip19 from 'nostr-tools/nip19';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

export default function MutedAccountsList({ noCard = false }: { noCard?: boolean }) {
  const [mutedAccounts, setMutedAccounts] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [unmutingPubkey, setUnmutingPubkey] = useState<string | null>(null);
  const [showUnmuteDialog, setShowUnmuteDialog] = useState(false);
  const { toast } = useToast();

  // Load mute list
  useEffect(() => {
    loadMuteList();
  }, []);

  const loadMuteList = async () => {
    setIsLoading(true);
    try {
      const muteList = await getMuteList();
      setMutedAccounts(muteList);
    } catch (error) {
      console.error('Failed to load mute list:', error);
      toast({
        title: 'Error loading muted accounts',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleUnmuteClick = (pubkey: string) => {
    console.log('[MutedAccountsList] Unmute clicked for:', pubkey);
    setUnmutingPubkey(pubkey);
    setShowUnmuteDialog(true);
    console.log('🟠 DIALOG SHOULD NOW BE OPEN - showUnmuteDialog set to TRUE');
  };

  const handleUnmute = async () => {
    if (!unmutingPubkey) return;

    console.log('[MutedAccountsList] Starting unmute process for:', unmutingPubkey);
    console.log('[MutedAccountsList] Current muted accounts:', mutedAccounts);

    try {
      console.log('[MutedAccountsList] Calling removeFromMuteList...');
      await removeFromMuteList(unmutingPubkey);
      console.log('[MutedAccountsList] Successfully unmuted:', unmutingPubkey);
      
      // Update local state
      setMutedAccounts(prev => {
        const newList = prev.filter(pk => pk !== unmutingPubkey);
        console.log('[MutedAccountsList] Updated local muted list:', newList);
        return newList;
      });
      
      toast({
        title: 'Account unmuted',
        description: 'Refreshing page in 2 seconds...',
      });
      
      // Wait longer to ensure relay propagation (2 seconds)
      console.log('[MutedAccountsList] Waiting 2 seconds before reload...');
      setTimeout(() => {
        console.log('[MutedAccountsList] Reloading page now...');
        window.location.reload();
      }, 2000);
    } catch (error) {
      console.error('[MutedAccountsList] Failed to unmute account:', error);
      toast({
        title: 'Failed to unmute account',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setShowUnmuteDialog(false);
      setUnmutingPubkey(null);
    }
  };

  const content = (
    <>
      {!noCard && (
        <div className="space-y-2 mb-4">
          <div className="flex items-center gap-2">
            <UserX className="h-5 w-5 text-primary" />
            <h3 className="text-lg font-semibold">Muted Accounts</h3>
          </div>
          <p className="text-sm text-muted-foreground">
            Manage accounts you've muted. You won't see their posts or interactions.
          </p>
        </div>
      )}

      {noCard && (
        <div className="mb-4">
          <p className="text-sm text-muted-foreground">
            Manage accounts you've muted. You won't see their posts or interactions.
          </p>
        </div>
      )}

      {isLoading ? (
        <div className="text-center py-8">
          <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full mx-auto"></div>
          <p className="text-sm text-muted-foreground mt-2">Loading muted accounts...</p>
        </div>
      ) : mutedAccounts.length === 0 ? (
        <div className="text-center py-8">
          <UserCheck className="h-12 w-12 text-muted-foreground mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">
            You haven't muted any accounts yet
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {mutedAccounts.map((pubkey) => {
            const npub = pubkey.startsWith('npub') ? pubkey : nip19.npubEncode(pubkey);
            return (
              <div
                key={pubkey}
                className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-accent/5 transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <ProfileDisplay pubkey={npub} size="sm" />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    console.log('🔴 UNMUTE BUTTON CLICKED! Pubkey:', pubkey);
                    handleUnmuteClick(pubkey);
                  }}
                  className="gap-2 flex-shrink-0"
                >
                  <UserCheck className="h-4 w-4" />
                  Unmute
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {/* Information */}
      {mutedAccounts.length > 0 && (
        <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-lg p-4 mt-4">
          <p className="text-sm text-blue-900 dark:text-blue-300">
            <strong>Note:</strong> Unmuting an account will allow their posts and comments to appear in your feed again. This change is saved to NOSTR relays and syncs across all your devices.
          </p>
        </div>
      )}

      {/* Unmute Confirmation Dialog */}
      <AlertDialog open={showUnmuteDialog} onOpenChange={setShowUnmuteDialog}>
        <AlertDialogContent className="z-[9999]">
          <AlertDialogHeader>
            <AlertDialogTitle>Unmute this account?</AlertDialogTitle>
            <AlertDialogDescription>
              You will start seeing posts and interactions from this account again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => console.log('🟡 Cancel clicked')}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              console.log('🟢 CONFIRM UNMUTE CLICKED!');
              handleUnmute();
            }}>
              Unmute Account
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  if (noCard) {
    return <div className="space-y-4">{content}</div>;
  }

  return (
    <Card className="p-6 space-y-4">
      {content}
    </Card>
  );
}
