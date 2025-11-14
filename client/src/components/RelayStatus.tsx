import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Wifi, WifiOff } from 'lucide-react';
import type { RelayConnection } from '@shared/schema';

interface RelayStatusProps {
  relays: RelayConnection[];
}

export default function RelayStatus({ relays }: RelayStatusProps) {
  const connectedCount = relays.filter(r => r.connected).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between text-base">
          <span className="flex items-center gap-2">
            <Wifi className="w-4 h-4" />
            Relay Connections
          </span>
          <Badge variant={connectedCount > 0 ? 'default' : 'secondary'}>
            {connectedCount}/{relays.length}
          </Badge>
        </CardTitle>
        <CardDescription>
          Connected to NOSTR relays for real-time updates
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {relays.map((relay) => (
            <div
              key={relay.url}
              className="flex items-center justify-between gap-2 p-2 rounded-md hover-elevate"
              data-testid={`relay-${relay.url}`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {relay.connected ? (
                  <Wifi className="w-3.5 h-3.5 text-status-online flex-shrink-0" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                )}
                <span className="text-sm font-mono truncate">{relay.url.replace('wss://', '')}</span>
              </div>
              <Badge
                variant="outline"
                className={`text-xs flex-shrink-0 ${
                  relay.status === 'connected'
                    ? 'border-status-online text-status-online'
                    : relay.status === 'connecting'
                    ? 'border-status-away text-status-away'
                    : 'border-muted text-muted-foreground'
                }`}
              >
                {relay.status}
              </Badge>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
