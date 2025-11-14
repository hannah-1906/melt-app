import { useState, useEffect } from 'react';
import { useNostrData } from '@/lib/NostrDataContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Wifi, WifiOff, RefreshCw, Database, Info } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

export function NostrStatus() {
  const { sightings, isConnected, isLoading, refreshSightings, storageSize } = useNostrData();
  const [showDetails, setShowDetails] = useState(false);

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {isConnected ? (
            <>
              <Wifi className="w-4 h-4 text-green-500" />
              <span className="text-sm font-medium">Connected to NOSTR</span>
            </>
          ) : (
            <>
              <WifiOff className="w-4 h-4 text-yellow-500" />
              <span className="text-sm font-medium">Connecting...</span>
            </>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowDetails(!showDetails)}
        >
          <Info className="w-4 h-4" />
        </Button>
      </div>

      <div className="flex items-center gap-4 text-sm">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-muted-foreground" />
          <span>{sightings.length} sightings cached</span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={refreshSightings}
          disabled={isLoading}
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </Button>
      </div>

      {showDetails && (
        <div className="pt-3 border-t space-y-2">
          <Alert>
            <AlertDescription>
              <div className="space-y-2 text-xs">
                <p className="font-semibold">What the app is searching for:</p>
                <ul className="list-disc list-inside space-y-1 ml-2">
                  <li>NOSTR events with tag <code className="bg-muted px-1">['t', 'bird']</code></li>
                  <li>Events with location data (coordinates)</li>
                  <li>Recent posts from connected relays</li>
                </ul>
                
                {sightings.length === 0 && (
                  <div className="mt-3 p-2 bg-yellow-50 dark:bg-yellow-900/20 rounded">
                    <p className="font-semibold text-yellow-800 dark:text-yellow-200">No sightings found yet</p>
                    <p className="mt-1 text-yellow-700 dark:text-yellow-300">
                      This is normal! The app uses a custom format for bird sightings.
                      Post your first sighting to get started.
                    </p>
                  </div>
                )}

                {storageSize && (
                  <div className="mt-3 text-muted-foreground">
                    <p className="font-semibold">IndexedDB Storage:</p>
                    <ul className="ml-2">
                      <li>Sightings: {storageSize.sightings}</li>
                      <li>Profiles: {storageSize.profiles}</li>
                      <li>Comments: {storageSize.comments}</li>
                      <li>Reactions: {storageSize.reactions}</li>
                    </ul>
                  </div>
                )}
              </div>
            </AlertDescription>
          </Alert>

          <div className="text-xs text-muted-foreground">
            <p className="font-semibold mb-1">Connected Relays:</p>
            <div className="flex flex-wrap gap-1">
              <Badge variant="outline">relay.damus.io</Badge>
              <Badge variant="outline">nos.lol</Badge>
              <Badge variant="outline">relay.primal.net</Badge>
              <Badge variant="outline">nostr.mom</Badge>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
