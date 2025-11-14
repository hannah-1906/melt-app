import { useState, useEffect } from 'react';
import { Shield, ShieldCheck, ShieldAlert, Eye, EyeOff } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import {
  getModerationSettings,
  saveModerationSettings,
  type ModerationSettings,
} from '@/lib/contentModeration';

export default function ModerationSettingsCard({ noCard = false }: { noCard?: boolean }) {
  const [settings, setSettings] = useState<ModerationSettings>(getModerationSettings());
  const { toast } = useToast();

  const updateSettings = (updates: Partial<ModerationSettings>) => {
    const newSettings = { ...settings, ...updates };
    setSettings(newSettings);
    saveModerationSettings(newSettings);
    
    toast({
      title: 'Settings saved',
      description: 'Your content moderation preferences have been updated.',
    });
  };

  const content = (
    <>
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Shield className="h-5 w-5 text-primary" />
          <h3 className="text-lg font-semibold">Content Moderation</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          Control how offensive content and profanity are handled in the app.
        </p>
      </div>

      {/* Enable/Disable Moderation */}
      <div className="flex items-start justify-between space-x-4">
        <div className="space-y-1 flex-1">
          <Label htmlFor="moderation-enabled" className="text-base flex items-center gap-2">
            {settings.enabled ? (
              <ShieldCheck className="h-4 w-4 text-green-600" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-amber-600" />
            )}
            Enable Content Filtering
          </Label>
          <p className="text-sm text-muted-foreground">
            Filter profanity and offensive content from posts and comments
          </p>
        </div>
        <Switch
          id="moderation-enabled"
          checked={settings.enabled}
          onCheckedChange={(enabled) => updateSettings({ enabled })}
        />
      </div>

      {/* Strict Mode */}
      {settings.enabled && (
        <div className="flex items-start justify-between space-x-4">
          <div className="space-y-1 flex-1">
            <Label htmlFor="strict-mode" className="text-base">
              Strict Mode
            </Label>
            <p className="text-sm text-muted-foreground">
              Hide offensive content completely instead of filtering it with asterisks
            </p>
          </div>
          <Switch
            id="strict-mode"
            checked={settings.strictMode}
            onCheckedChange={(strictMode) => updateSettings({ strictMode })}
          />
        </div>
      )}

      {/* Click to Reveal */}
      {settings.enabled && (
        <div className="flex items-start justify-between space-x-4">
          <div className="space-y-1 flex-1">
            <Label htmlFor="allow-reveal" className="text-base flex items-center gap-2">
              {settings.allowClickToReveal ? (
                <Eye className="h-4 w-4" />
              ) : (
                <EyeOff className="h-4 w-4" />
              )}
              Allow Click to Reveal
            </Label>
            <p className="text-sm text-muted-foreground">
              Allow revealing filtered content by clicking a button
            </p>
          </div>
          <Switch
            id="allow-reveal"
            checked={settings.allowClickToReveal}
            onCheckedChange={(allowClickToReveal) => updateSettings({ allowClickToReveal })}
          />
        </div>
      )}

      {/* Current Settings Summary */}
      <div className="bg-muted/50 rounded-lg p-4 space-y-2">
        <p className="text-sm font-medium">Current Settings:</p>
        <ul className="text-sm text-muted-foreground space-y-1">
          <li className="flex items-center gap-2">
            <div className={`h-2 w-2 rounded-full ${settings.enabled ? 'bg-green-600' : 'bg-red-600'}`} />
            Content filtering: <span className="font-medium">{settings.enabled ? 'Enabled' : 'Disabled'}</span>
          </li>
          {settings.enabled && (
            <>
              <li className="flex items-center gap-2">
                <div className={`h-2 w-2 rounded-full ${settings.strictMode ? 'bg-red-600' : 'bg-amber-600'}`} />
                Strict mode: <span className="font-medium">{settings.strictMode ? 'On' : 'Off'}</span>
              </li>
              <li className="flex items-center gap-2">
                <div className={`h-2 w-2 rounded-full ${settings.allowClickToReveal ? 'bg-blue-600' : 'bg-gray-600'}`} />
                Click to reveal: <span className="font-medium">{settings.allowClickToReveal ? 'Allowed' : 'Disabled'}</span>
              </li>
            </>
          )}
        </ul>
      </div>

      {/* Information */}
      <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-lg p-4 space-y-2">
        <p className="text-sm text-blue-900 dark:text-blue-300">
          <strong>Note:</strong> Content moderation is applied <strong>client-side only</strong> within the Melt app. 
          All content posted to NOSTR is never censored or deleted.
        </p>
        <p className="text-xs text-blue-800 dark:text-blue-400">
          Content deemed spam, abusive, or offensive may be filtered or hidden in this app, 
          but remains accessible through other NOSTR clients. We respect the decentralized and 
          censorship-resistant nature of NOSTR while providing options for a better experience.
        </p>
      </div>
    </>
  );

  if (noCard) {
    return <div className="space-y-6">{content}</div>;
  }

  return (
    <Card className="p-6 space-y-6">
      {content}
    </Card>
  );
}
