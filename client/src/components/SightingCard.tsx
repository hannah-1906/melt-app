import { Card } from '@/components/ui/card';
import { MapPin, Info, MoreVertical, Trash2, Clock, UserX, UserCheck, Flag } from 'lucide-react';
import { Link } from 'wouter';
import type { Sighting } from '@shared/schema';
import FollowButton from '@/components/FollowButton';
import { ProfileAvatar } from '@/components/ProfileDisplay';
import { useNostrProfile, getDisplayName } from '@/lib/useNostrProfile';
import { parseDetentionDescription, formatDetentionAsJSX } from '@/lib/detentionCenterFormatter';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import * as nip19 from 'nostr-tools/nip19';
import { useState, useEffect } from 'react';
import { getKeysFromStorage, createDeleteEvent, createReportEvent, publishToRelays, DEFAULT_RELAYS } from '@/lib/nostr';
import { useToast } from '@/hooks/use-toast';
import { useNostrData } from '@/lib/useNostrData';
import { addToMuteList, removeFromMuteList, isUserMuted } from '@/lib/muteLists';

interface SightingCardProps {
  sighting: Sighting;
  onClick?: () => void;
}

export default function SightingCard({ 
  sighting, 
  onClick
}: SightingCardProps) {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showReportDialog, setShowReportDialog] = useState(false);
  const [reportType, setReportType] = useState<'nudity' | 'profanity' | 'illegal' | 'spam' | 'impersonation' | 'other'>('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [isReporting, setIsReporting] = useState(false);
  const [isMuted, setIsMuted] = useState(false); // Track if author is muted
  const [isMuting, setIsMuting] = useState(false); // Track mute operation
  const { toast } = useToast();
  const { deleteSighting } = useNostrData();
  
  const timeAgo = (date: Date) => {
    const seconds = Math.floor((new Date().getTime() - date.getTime()) / 1000);
    
    if (seconds < 60) return 'just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
    return new Date(date).toLocaleDateString();
  };

  // Get profile information
  const profile = useNostrProfile(sighting.pubkey);
  const { name: displayName } = getDisplayName(sighting.pubkey, profile);
  
  // Convert hex pubkey to npub for display
  const getDisplayPubkey = (pubkey: string) => {
    try {
      if (pubkey.startsWith('npub')) {
        return pubkey;
      }
      return nip19.npubEncode(pubkey);
    } catch (e) {
      return pubkey;
    }
  };

  const displayPubkey = sighting.pubkey ? getDisplayPubkey(sighting.pubkey) : null;

  // Check if current user is the author
  const userKeys = getKeysFromStorage();
  const isAuthor = userKeys && (() => {
    try {
      const userHex = userKeys.publicKey.startsWith('npub')
        ? (nip19.decode(userKeys.publicKey).data as string)
        : userKeys.publicKey;
      const sightingHex = sighting.pubkey.startsWith('npub')
        ? (nip19.decode(sighting.pubkey).data as string)
        : sighting.pubkey;
      return userHex === sightingHex;
    } catch {
      return false;
    }
  })();

  // Check if this is a detention center (don't show Eyes Up branding for these)
  const isDetention = sighting.numberOfDetainees !== undefined || sighting.criminalPercentage !== undefined;

  // Parse location to get simplified version (street, city, state)
  const getSimplifiedLocation = (location: string) => {
    // Try to extract meaningful parts from the location
    // Common formats: "123 Main St, City, State" or "City, State" or full address
    const parts = location.split(',').map(p => p.trim());
    
    if (parts.length >= 3) {
      // Has street, city, state (and possibly more)
      return `${parts[0]}, ${parts[1]}, ${parts[2]}`;
    } else if (parts.length === 2) {
      // Has city, state
      return `${parts[0]}, ${parts[1]}`;
    }
    
    // Return as-is if can't parse
    return location;
  };

  // Format the encounter date (without time)
  const getEncounterDateDisplay = (timestamp: number) => {
    const date = new Date(timestamp * 1000);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = diffMs / (1000 * 60 * 60 * 24);
    
    if (diffDays < 1) {
      // If today
      return 'Today';
    } else if (diffDays < 2) {
      // If yesterday
      return 'Yesterday';
    }
    
    // Otherwise show full date without time
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  // Convert all-uppercase text to title case
  const toTitleCase = (text: string) => {
    return text
      .toLowerCase()
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  const handleDelete = async () => {
    if (!userKeys) {
      toast({
        title: 'Not authenticated',
        description: 'You need to be logged in to delete posts.',
        variant: 'destructive',
      });
      return;
    }

    setIsDeleting(true);
    try {
      // Create deletion event (NIP-09)
      const deleteEvent = createDeleteEvent(userKeys.privateKey, sighting.id);
      
      // Publish to relays
      await publishToRelays(deleteEvent, DEFAULT_RELAYS);
      
      setShowDeleteDialog(false);
      
      // Delete from local cache immediately
      await deleteSighting(sighting.id);
      
      toast({
        title: 'Post deleted',
        description: 'Your deletion request has been sent to relays and the post has been removed from your local cache.',
      });
    } catch (error) {
      console.error('[SightingCard] Error deleting:', error);
      toast({
        title: 'Failed to delete',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  // Handle reporting content
  const handleReport = async () => {
    if (!userKeys) {
      toast({
        title: 'Not authenticated',
        description: 'You need to be logged in to report posts.',
        variant: 'destructive',
      });
      return;
    }

    setIsReporting(true);
    try {
      // Create report event (NIP-56)
      const reportEvent = createReportEvent(
        userKeys.privateKey,
        sighting.id,
        sighting.pubkey,
        reportType,
        reportDetails
      );
      
      // Publish to relays
      await publishToRelays(reportEvent, DEFAULT_RELAYS);
      
      setShowReportDialog(false);
      setReportDetails('');
      
      toast({
        title: 'Report submitted',
        description: 'Your report has been sent to relays and will be reviewed by the community.',
      });
    } catch (error) {
      console.error('[SightingCard] Error reporting:', error);
      toast({
        title: 'Failed to report',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsReporting(false);
    }
  };

  // Check if user is muted on component mount
  useEffect(() => {
    const checkMuteStatus = async () => {
      if (sighting.pubkey) {
        const muted = await isUserMuted(sighting.pubkey);
        setIsMuted(muted);
        if (muted) {
          console.log('[SightingCard] Post author is muted:', sighting.pubkey);
        }
      }
    };
    checkMuteStatus();
  }, [sighting.pubkey]);

  // Handle muting a user
  const handleMute = async () => {
    if (!sighting.pubkey) return;
    
    setIsMuting(true);
    try {
      await addToMuteList(sighting.pubkey);
      setIsMuted(true);
      toast({
        title: 'User muted',
        description: 'Refreshing to hide their posts...',
      });
      
      // Reload the page after a short delay to refresh all cached data
      setTimeout(() => {
        window.location.reload();
      }, 1000);
    } catch (error) {
      console.error('[SightingCard] Error muting user:', error);
      toast({
        title: 'Failed to mute user',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
      setIsMuting(false);
    }
  };

  // Handle unmuting a user
  const handleUnmute = async () => {
    if (!sighting.pubkey) return;
    
    setIsMuting(true);
    try {
      await removeFromMuteList(sighting.pubkey);
      setIsMuted(false);
      toast({
        title: 'User unmuted',
        description: 'Refreshing to show their posts...',
      });
      
      // Reload the page after a short delay to refresh all cached data
      setTimeout(() => {
        window.location.reload();
      }, 1000);
    } catch (error) {
      console.error('[SightingCard] Error unmuting user:', error);
      toast({
        title: 'Failed to unmute user',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
      setIsMuting(false);
    }
  };

  // Hide posts from muted users
  if (isMuted) {
    return null;
  }

  return (
    <>
      <Card 
        className="hover:bg-accent/5 cursor-pointer transition-colors border-l-0 border-r-0 border-t-0 rounded-none" 
        onClick={onClick}
        data-testid={`card-sighting-${sighting.id}`}
      >
        <div className="p-3">
          {/* Header - Conditional branding for ICE Encounters only */}
          <div className="flex items-center justify-between gap-3 mb-3">
            {/* Branding - different for encounters vs detention centers */}
            {!isDetention ? (
              // Eyes Up branding for encounters
              <a 
                href="https://eyesupapp.com/" 
                target="_blank" 
                rel="noopener noreferrer"
                className="flex items-center gap-2 flex-1 hover:opacity-80 transition-opacity"
                onClick={(e) => e.stopPropagation()}
              >
                <img 
                  src="/eyesup-icon.webp" 
                  alt="Eyes Up App"
                  className="w-7 h-7 rounded-full object-cover flex-shrink-0"
                />
                <span className="font-semibold text-sm whitespace-nowrap">Sourced from Eyes Up App</span>
              </a>
            ) : (
              // User profile for detention centers
              displayPubkey && (
                <Link 
                  href={`/user/${displayPubkey}`}
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center gap-2 flex-1 hover:opacity-80 transition-opacity"
                >
                  <ProfileAvatar pubkey={sighting.pubkey} size="sm" />
                  <div className="flex flex-col">
                    <span className="text-[10px] text-muted-foreground uppercase tracking-wide leading-none">Posted By</span>
                    <span className="font-semibold text-sm leading-tight mt-0.5">{displayName}</span>
                  </div>
                </Link>
              )
            )}

            {/* Right: Three-dot menu */}
            <div onClick={(e) => e.stopPropagation()}>
              <DropdownMenu>
                <DropdownMenuTrigger className="p-1 hover:bg-accent rounded-full transition-colors">
                  <MoreVertical className="h-4 w-4 text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {isAuthor ? (
                    <DropdownMenuItem 
                      className="text-red-600 focus:text-red-600 cursor-pointer"
                      onClick={() => setShowDeleteDialog(true)}
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      Delete
                    </DropdownMenuItem>
                  ) : (
                    <>
                      <DropdownMenuItem 
                        className="cursor-pointer"
                        onClick={() => setShowReportDialog(true)}
                      >
                        <Flag className="h-4 w-4 mr-2" />
                        Report
                      </DropdownMenuItem>
                      <DropdownMenuItem 
                        className="cursor-pointer"
                        onClick={() => isMuted ? handleUnmute() : handleMute()}
                        disabled={isMuting}
                      >
                        {isMuted ? (
                          <>
                            <UserCheck className="h-4 w-4 mr-2" />
                            Unmute User
                          </>
                        ) : (
                          <>
                            <UserX className="h-4 w-4 mr-2" />
                            Mute User
                          </>
                        )}
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {/* Location and Time Info - Clean display */}
          <div className="mb-3 space-y-2">
            <div className="flex items-center gap-1.5 text-sm">
              <MapPin className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              <span className="font-medium">
                {getSimplifiedLocation(sighting.location)}
              </span>
            </div>
            {sighting.spottingTime && (
              <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Clock className="w-4 h-4 flex-shrink-0" />
                <span>Encounter Date: {getEncounterDateDisplay(sighting.spottingTime)}</span>
              </div>
            )}
          </div>

          {/* Description */}
          {sighting.description && sighting.description !== 'Bird spotted!' && (() => {
            if (isDetention) {
              // Format detention center info from structured tags
              const detentionTitle = sighting.description.split('\n')[0] || 'Detention Facility';
              const formattedTitle = detentionTitle === detentionTitle.toUpperCase() ? toTitleCase(detentionTitle) : detentionTitle;
              return (
                <div className="mb-3">
                  <div className="font-bold text-base mb-2">
                    {formattedTitle}
                  </div>
                  <div className="space-y-0.5 text-sm">
                    {sighting.numberOfDetainees !== undefined && (
                      <div>• Number of Detainees: {sighting.numberOfDetainees}</div>
                    )}
                    {sighting.criminalPercentage !== undefined && (
                      <div>• Percentage with no criminal record: {sighting.criminalPercentage}%</div>
                    )}
                  </div>
                </div>
              );
            }
            
            // Regular description - extract just the first part (before metadata)
            const parts = sighting.description.split(/\n\n|\nLocation:/i);
            const shortDescription = parts[0].trim();
            return (
              <div className="text-sm mb-3">
                {shortDescription}
              </div>
            );
          })()}

          {/* Media */}
          {sighting.mediaUrl && (
            <div className="rounded-xl overflow-hidden border mb-3">
              {sighting.mediaUrl.match(/\.(mp4|webm|mov)$/i) ? (
                <div className="relative">
                  {/* Transparent overlay for fullscreen - covers video but not controls */}
                  <div 
                    className="absolute inset-0 z-10 cursor-pointer"
                    style={{ height: 'calc(100% - 40px)' }} // Leave space for controls at bottom
                    onClick={(e) => {
                      e.stopPropagation();
                      const video = e.currentTarget.parentElement?.querySelector('video');
                      if (video) {
                        if (video.requestFullscreen) {
                          video.requestFullscreen();
                        } else if ((video as any).webkitRequestFullscreen) {
                          (video as any).webkitRequestFullscreen();
                        } else if ((video as any).mozRequestFullScreen) {
                          (video as any).mozRequestFullScreen();
                        } else if ((video as any).msRequestFullscreen) {
                          (video as any).msRequestFullscreen();
                        }
                      }
                    }}
                  />
                  <video 
                    src={sighting.mediaUrl} 
                    className="w-full max-h-64 object-cover"
                    controls
                    muted
                    playsInline
                    webkit-playsinline="true"
                    x-webkit-airplay="allow"
                    preload="metadata"
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>
              ) : (
                <img
                  src={sighting.mediaUrl} 
                  alt={sighting.location}
                  className="w-full max-h-64 object-cover cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    // Open image in new tab for fullscreen viewing
                    window.open(sighting.mediaUrl, '_blank');
                  }}
                />
              )}
            </div>
          )}

          {/* Video URL - Small preview in card */}
          {sighting.videoUrl && (
            <div className="rounded-xl overflow-hidden border mb-3 relative group">
              {sighting.videoUrl.includes('youtube.com') || sighting.videoUrl.includes('youtu.be') ? (
                <div 
                  className="w-full relative" 
                  style={{ aspectRatio: '16/9', maxHeight: '12rem' }}
                >
                  {/* Transparent overlay for fullscreen */}
                  <div 
                    className="absolute inset-0 z-10 cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      const iframe = e.currentTarget.parentElement?.querySelector('iframe');
                      if (iframe) {
                        if (iframe.requestFullscreen) {
                          iframe.requestFullscreen();
                        } else if ((iframe as any).webkitRequestFullscreen) {
                          (iframe as any).webkitRequestFullscreen();
                        } else if ((iframe as any).mozRequestFullScreen) {
                          (iframe as any).mozRequestFullScreen();
                        } else if ((iframe as any).msRequestFullscreen) {
                          (iframe as any).msRequestFullscreen();
                        }
                      }
                    }}
                  />
                  <iframe
                    src={`${sighting.videoUrl.replace('watch?v=', 'embed/').replace('youtu.be/', 'youtube.com/embed/')}?playsinline=1`}
                    className="w-full h-full"
                    allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    style={{ border: 'none', pointerEvents: 'auto' }}
                  />
                </div>
              ) : sighting.videoUrl.includes('vimeo.com') ? (
                <div 
                  className="w-full relative" 
                  style={{ aspectRatio: '16/9', maxHeight: '12rem' }}
                >
                  {/* Transparent overlay for fullscreen */}
                  <div 
                    className="absolute inset-0 z-10 cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      const iframe = e.currentTarget.parentElement?.querySelector('iframe');
                      if (iframe) {
                        if (iframe.requestFullscreen) {
                          iframe.requestFullscreen();
                        } else if ((iframe as any).webkitRequestFullscreen) {
                          (iframe as any).webkitRequestFullscreen();
                        } else if ((iframe as any).mozRequestFullScreen) {
                          (iframe as any).mozRequestFullScreen();
                        } else if ((iframe as any).msRequestFullscreen) {
                          (iframe as any).msRequestFullscreen();
                        }
                      }
                    }}
                  />
                  <iframe
                    src={`${sighting.videoUrl.replace('vimeo.com/', 'player.vimeo.com/video/')}?playsinline=1`}
                    className="w-full h-full"
                    allow="fullscreen; picture-in-picture"
                    allowFullScreen
                    style={{ border: 'none', pointerEvents: 'auto' }}
                  />
                </div>
              ) : sighting.videoUrl.includes('eyesupapp.com') ? (
                <div 
                  className="w-full relative" 
                  style={{ aspectRatio: '16/9', maxHeight: '12rem' }}
                >
                  {/* Transparent overlay for fullscreen */}
                  <div 
                    className="absolute inset-0 z-10 cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      const iframe = e.currentTarget.parentElement?.querySelector('iframe');
                      if (iframe) {
                        if (iframe.requestFullscreen) {
                          iframe.requestFullscreen();
                        } else if ((iframe as any).webkitRequestFullscreen) {
                          (iframe as any).webkitRequestFullscreen();
                        } else if ((iframe as any).mozRequestFullScreen) {
                          (iframe as any).mozRequestFullScreen();
                        } else if ((iframe as any).msRequestFullscreen) {
                          (iframe as any).msRequestFullscreen();
                        }
                      }
                    }}
                  />
                  <iframe
                    src={`${sighting.videoUrl}?playsinline=1`}
                    className="w-full h-full"
                    allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    style={{ border: 'none', pointerEvents: 'auto' }}
                  />
                </div>
              ) : sighting.videoUrl.match(/\.(mp4|webm|mov|m3u8)$/i) ? (
                <div className="relative">
                  {/* Transparent overlay for fullscreen - covers video but not controls */}
                  <div 
                    className="absolute inset-0 z-10 cursor-pointer"
                    style={{ height: 'calc(100% - 40px)' }} // Leave space for controls at bottom
                    onClick={(e) => {
                      e.stopPropagation();
                      const video = e.currentTarget.parentElement?.querySelector('video');
                      if (video) {
                        if (video.requestFullscreen) {
                          video.requestFullscreen();
                        } else if ((video as any).webkitRequestFullscreen) {
                          (video as any).webkitRequestFullscreen();
                        } else if ((video as any).mozRequestFullScreen) {
                          (video as any).mozRequestFullScreen();
                        } else if ((video as any).msRequestFullscreen) {
                          (video as any).msRequestFullscreen();
                        }
                      }
                    }}
                  />
                  <video 
                    src={sighting.videoUrl} 
                    className="w-full h-48 object-cover"
                    preload="metadata"
                    onClick={(e) => e.stopPropagation()}
                    controls
                    muted
                    playsInline
                    webkit-playsinline="true"
                    x-webkit-airplay="allow"
                    style={{ maxHeight: '12rem' }}
                  />
                </div>
              ) : (
                <a 
                  href={sighting.videoUrl} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="block p-4 text-center text-primary hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  View Video →
                </a>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Post?</AlertDialogTitle>
            <AlertDialogDescription className="space-y-3">
              <p>
                Since Melt is a censorship-resistant decentralized application, there is <strong>no guarantee</strong> that this post will be deleted on every database storing this post across the world.
              </p>
              <p>
                Clicking "Delete" will send a deletion request to each server. Some servers may honor this request and remove the content, while others may choose to keep it.
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isDeleting}
              className="bg-red-600 hover:bg-red-700"
            >
              {isDeleting ? 'Sending delete request...' : 'Delete Anyway'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Report Dialog */}
      <AlertDialog open={showReportDialog} onOpenChange={setShowReportDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Report Content</AlertDialogTitle>
            <AlertDialogDescription>
              Report this content to help moderators identify policy violations.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="report-type">Report Type</Label>
              <Select value={reportType} onValueChange={(value: any) => setReportType(value)}>
                <SelectTrigger id="report-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[9999]" position="popper" sideOffset={4}>
                  <SelectItem value="spam">Spam</SelectItem>
                  <SelectItem value="nudity">Nudity/NSFW</SelectItem>
                  <SelectItem value="profanity">Profanity/Hate Speech</SelectItem>
                  <SelectItem value="illegal">Illegal Content</SelectItem>
                  <SelectItem value="impersonation">Impersonation</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="report-details">Additional Details (Optional)</Label>
              <Textarea
                id="report-details"
                placeholder="Provide additional context for your report..."
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                rows={3}
              />
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isReporting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleReport}
              disabled={isReporting}
              className="bg-blue-600 hover:bg-blue-700"
            >
              {isReporting ? 'Submitting report...' : 'Submit Report'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
