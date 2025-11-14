import { useState } from 'react';
import { Link } from 'wouter';
import { useNostrProfile, getDisplayName } from '@/lib/useNostrProfile';
import { getModerationSettings } from '@/lib/contentModeration';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Info } from 'lucide-react';
import * as nip19 from 'nostr-tools/nip19';

interface ProfileDisplayProps {
  pubkey: string | null | undefined;
  size?: 'sm' | 'md' | 'lg';
  showFullPubkey?: boolean;
  className?: string;
  clickable?: boolean;
}

/**
 * Display a user's profile with avatar and name
 * Automatically fetches and displays NOSTR profile metadata
 */
export default function ProfileDisplay({ 
  pubkey, 
  size = 'md',
  showFullPubkey = false,
  className = '',
  clickable = true 
}: ProfileDisplayProps) {
  const [showNpubTooltip, setShowNpubTooltip] = useState(false);
  const profile = useNostrProfile(pubkey);
  const settings = getModerationSettings();
  
  if (!pubkey) {
    return <span className={className}>Anonymous</span>;
  }

  const { name: displayName, wasFiltered } = getDisplayName(pubkey, profile);
  
  // Only show filtered badge if moderation is enabled
  const showFilteredBadge = wasFiltered && settings.enabled;
  
  // Size configurations
  const sizeClasses = {
    sm: { avatar: 'w-6 h-6 text-xs', text: 'text-xs' },
    md: { avatar: 'w-10 h-10 text-sm', text: 'text-sm' },
    lg: { avatar: 'w-16 h-16 text-lg', text: 'text-base' },
  };

  const sizes = sizeClasses[size];

  // Get initials for fallback avatar
  const getInitials = (name: string) => {
    const words = name.trim().split(/\s+/);
    if (words.length >= 2) {
      return (words[0][0] + words[words.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  // Fallback to first 3 chars after 'npub1' if no profile name
  const fallbackText = profile?.name 
    ? getInitials(profile.name)
    : pubkey.slice(5, 8).toUpperCase();

  const npubKey = pubkey.startsWith('npub') ? pubkey : nip19.npubEncode(pubkey);
  const profileUrl = `/user/${npubKey}`;

  const content = (
    <div className={`flex items-center gap-2 ${className} ${clickable ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}`}>
      {/* Avatar */}
      <div className={`${sizes.avatar} rounded-full flex items-center justify-center flex-shrink-0 overflow-hidden bg-primary/10`}>
        {profile?.picture ? (
          <img 
            src={profile.picture} 
            alt={displayName}
            className="w-full h-full object-cover"
            onError={(e) => {
              // Fallback to text if image fails to load
              e.currentTarget.style.display = 'none';
              const parent = e.currentTarget.parentElement;
              if (parent) {
                parent.classList.add('bg-primary/10');
                parent.innerHTML = `<span class="${sizes.text} font-semibold text-primary">${fallbackText}</span>`;
              }
            }}
          />
        ) : (
          <span className={`${sizes.text} font-semibold text-primary`}>
            {fallbackText}
          </span>
        )}
      </div>

      {/* Name/Pubkey */}
      <div className="flex flex-col min-w-0">
        <div className="flex items-center gap-1.5">
          <span className={`${sizes.text} font-semibold truncate`}>
            {displayName}
          </span>
          {showFilteredBadge && (
            <span 
              className="text-[10px] px-1.5 py-0.5 bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 rounded"
              title="Display name filtered due to inappropriate content"
            >
              Filtered
            </span>
          )}
        </div>
        {showFullPubkey && (
          <div className="flex items-center gap-1">
            <span className="text-xs text-muted-foreground font-mono truncate">
              {pubkey.startsWith('npub') ? pubkey : nip19.npubEncode(pubkey)}
            </span>
            <TooltipProvider>
              <Tooltip open={showNpubTooltip} onOpenChange={setShowNpubTooltip}>
                <TooltipTrigger asChild>
                  <button 
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setShowNpubTooltip(!showNpubTooltip);
                    }}
                    className="inline-flex items-center flex-shrink-0"
                  >
                    <Info className="h-3 w-3 cursor-pointer" />
                  </button>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  <p className="text-xs">
                    This is the user's npub (NOSTR public key). It's their unique identifier on the NOSTR network.
                  </p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        )}
      </div>
    </div>
  );

  if (clickable) {
    return (
      <Link href={profileUrl}>
        {content}
      </Link>
    );
  }

  return content;
}

interface ProfileAvatarProps {
  pubkey: string | null | undefined;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  clickable?: boolean;
}

/**
 * Display just the avatar without name
 */
export function ProfileAvatar({ pubkey, size = 'md', className = '', clickable = true }: ProfileAvatarProps) {
  const profile = useNostrProfile(pubkey);
  
  if (!pubkey) {
    return null;
  }

  const sizeClasses = {
    sm: 'w-6 h-6 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-16 h-16 text-lg',
  };

  const sizeClass = sizeClasses[size];

  const getInitials = (name: string) => {
    const words = name.trim().split(/\s+/);
    if (words.length >= 2) {
      return (words[0][0] + words[words.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const fallbackText = profile?.name 
    ? getInitials(profile.name)
    : pubkey.slice(5, 8).toUpperCase();

  const npubKey = pubkey.startsWith('npub') ? pubkey : nip19.npubEncode(pubkey);
  const profileUrl = `/user/${npubKey}`;

  const avatar = (
    <div className={`${sizeClass} rounded-full flex items-center justify-center flex-shrink-0 overflow-hidden bg-primary/10 ${className} ${clickable ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}`}>
      {profile?.picture ? (
        <img 
          src={profile.picture} 
          alt={profile.name || 'User avatar'}
          className="w-full h-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
            const parent = e.currentTarget.parentElement;
            if (parent) {
              parent.classList.add('bg-primary/10');
              parent.innerHTML = `<span class="text-sm font-semibold text-primary">${fallbackText}</span>`;
            }
          }}
        />
      ) : (
        <span className="text-sm font-semibold text-primary">
          {fallbackText}
        </span>
      )}
    </div>
  );

  if (clickable) {
    return (
      <Link href={profileUrl}>
        {avatar}
      </Link>
    );
  }

  return avatar;
}
