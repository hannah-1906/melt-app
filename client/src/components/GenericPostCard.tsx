import { Card } from '@/components/ui/card';
import { MapPin, MessageCircle, ThumbsUp, ThumbsDown, Info, MoreVertical, Trash2, UserX, UserCheck, Flag } from 'lucide-react';
import { Link } from 'wouter';
import ModeratedText from '@/components/ModeratedText';
import { type TextModerationResult } from '@/lib/textModeration';
import FollowButton from '@/components/FollowButton';
import VoteButtons from '@/components/VoteButtons';
import { ProfileAvatar } from '@/components/ProfileDisplay';
import { useNostrProfile, getDisplayName } from '@/lib/useNostrProfile';
import NSFWImage from '@/components/NSFWImage';
import { nsfwCache } from '@/lib/nsfwCache';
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
import { useState, useEffect, useMemo } from 'react';
import { getKeysFromStorage, createDeleteEvent, createReportEvent, publishToRelays, DEFAULT_RELAYS } from '@/lib/nostr';
import { useToast } from '@/hooks/use-toast';
import { useNostrData } from '@/lib/useNostrData';
import { addToMuteList, removeFromMuteList, isUserMuted } from '@/lib/muteLists';

interface GenericPost {
  id: string;
  content: string;
  pubkey: string;
  timestamp: number;
  location?: string;
  mediaUrl?: string;
}

interface GenericPostCardProps {
  post: GenericPost;
  onClick?: () => void;
  commentCount?: number;
}

export default function GenericPostCard({ 
  post, 
  onClick, 
  commentCount = 0
}: GenericPostCardProps) {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showReportDialog, setShowReportDialog] = useState(false);
  const [reportType, setReportType] = useState<'nudity' | 'profanity' | 'illegal' | 'spam' | 'impersonation' | 'other'>('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [isReporting, setIsReporting] = useState(false);
  const [shouldHidePost, setShouldHidePost] = useState(false); // Track if post should be hidden
  const [isMuted, setIsMuted] = useState(false); // Track if author is muted
  const [isMuting, setIsMuting] = useState(false); // Track mute operation
  const { toast } = useToast();
  const { deleteSighting } = useNostrData();
  
  // Format the posting time in a friendly way
  const getPostingTimeDisplay = (timestamp: number) => {
    const date = new Date(timestamp * 1000);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffHours = diffMs / (1000 * 60 * 60);
    
    if (diffHours < 1) {
      const minutes = Math.floor(diffMs / (1000 * 60));
      return minutes <= 1 ? 'just now' : `${minutes}m ago`;
    } else if (diffHours < 24) {
      return `${Math.floor(diffHours)}h ago`;
    } else if (diffHours < 48) {
      return 'yesterday';
    } else if (diffHours < 168) {
      // Within a week, show day name
      return date.toLocaleDateString('en-US', { weekday: 'long' });
    }
    
    // Otherwise show date
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };
  
  // Get profile information
  const profile = useNostrProfile(post.pubkey);
  const { name: displayName } = getDisplayName(post.pubkey, profile);
  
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

  const displayPubkey = post.pubkey ? getDisplayPubkey(post.pubkey) : null;

  // Check if current user is the author
  const userKeys = getKeysFromStorage();
  const isAuthor = userKeys && (() => {
    try {
      const userHex = userKeys.publicKey.startsWith('npub')
        ? (nip19.decode(userKeys.publicKey).data as string)
        : userKeys.publicKey;
      const postHex = post.pubkey.startsWith('npub')
        ? (nip19.decode(post.pubkey).data as string)
        : post.pubkey;
      return userHex === postHex;
    } catch {
      return false;
    }
  })();

  // No longer need old content moderation logic - ModeratedText handles it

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
      const deleteEvent = createDeleteEvent(userKeys.privateKey, post.id);
      await publishToRelays(deleteEvent, DEFAULT_RELAYS);
      
      setShowDeleteDialog(false);
      
      // Delete from local cache immediately
      await deleteSighting(post.id);
      
      toast({
        title: 'Post deleted',
        description: 'Your deletion request has been sent to relays and the post has been removed from your local cache.',
      });
    } catch (error) {
      console.error('[GenericPostCard] Error deleting:', error);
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
        post.id,
        post.pubkey,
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
      console.error('[GenericPostCard] Error reporting:', error);
      toast({
        title: 'Failed to report',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsReporting(false);
    }
  };

  // NEW: Handle NSFW detection callback
  const handleNSFWDetection = (severity: 'none' | 'blur' | 'hide') => {
    if (severity === 'hide') {
      setShouldHidePost(true);
      console.log('[GenericPostCard] Hiding post due to Tier 2 NSFW content:', post.id);
    }
    // Tier 1 'blur' is handled automatically by NSFWImage component
  };

  // NEW: Handle text moderation callback
  const handleTextModeration = (result: TextModerationResult) => {
    // Hide post if it contains pornography (severity='block' with 'pornography' flag)
    if (result.severity === 'block' && result.flags.includes('pornography')) {
      setShouldHidePost(true);
      console.log('[GenericPostCard] Hiding post due to pornographic text content:', post.id);
    }
  };

  // Create stable moderation context to prevent unnecessary re-renders
  const moderationContext = useMemo(() => ({
    category: 'general' as const,
    tags: post.tags
  }), [post.tags]);

  // Check if user is muted on component mount
  useEffect(() => {
    const checkMuteStatus = async () => {
      if (post.pubkey) {
        const muted = await isUserMuted(post.pubkey);
        setIsMuted(muted);
        if (muted) {
          console.log('[GenericPostCard] Post author is muted:', post.pubkey);
        }
      }
    };
    checkMuteStatus();
  }, [post.pubkey]);

  // Handle muting a user
  const handleMute = async () => {
    if (!post.pubkey) return;
    
    setIsMuting(true);
    try {
      await addToMuteList(post.pubkey);
      setIsMuted(true);
      toast({
        title: 'User muted',
        description: `You will no longer see posts from ${displayName}.`,
      });
    } catch (error) {
      console.error('[GenericPostCard] Error muting user:', error);
      toast({
        title: 'Failed to mute user',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsMuting(false);
    }
  };

  // Handle unmuting a user
  const handleUnmute = async () => {
    if (!post.pubkey) return;
    
    setIsMuting(true);
    try {
      await removeFromMuteList(post.pubkey);
      setIsMuted(false);
      toast({
        title: 'User unmuted',
        description: `You will now see posts from ${displayName}.`,
      });
    } catch (error) {
      console.error('[GenericPostCard] Error unmuting user:', error);
      toast({
        title: 'Failed to unmute user',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsMuting(false);
    }
  };

  // Check cache immediately for instant filtering of NSFW content
  if (post.mediaUrl) {
    const cachedResult = nsfwCache.get(post.mediaUrl);
    if (cachedResult?.severity === 'hide') {
      console.log('[GenericPostCard] ❌ Hiding post due to cached NSFW result:', post.id, post.mediaUrl);
      return null;
    }
  }

  // Hide the entire post if Tier 2 NSFW content detected
  if (shouldHidePost) {
    console.log('[GenericPostCard] ❌ Hiding post due to shouldHidePost flag:', post.id);
    return null;
  }

  // Hide posts from muted users
  if (isMuted) {
    console.log('[GenericPostCard] ❌ Hiding post - author is muted:', post.pubkey);
    return null;
  }

  console.log('[GenericPostCard] ✅ Rendering post:', post.id, 'from:', post.pubkey.slice(0, 16) + '...');

  return (
    <>
      <Card 
      className="hover:bg-accent/5 cursor-pointer transition-colors border-l-0 border-r-0 border-t-0 rounded-none" 
      onClick={onClick}
      data-testid={`card-post-${post.id}`}
    >
      <div className="p-3">
      {/* Header - User info */}
      <div className="flex items-start gap-2 mb-3">
          {/* Avatar */}
          <ProfileAvatar pubkey={post.pubkey} size="md" />
          
          {/* User info */}
          <div className="flex-1 min-w-0">
          {/* Name and Follow button */}
          <div className="flex items-center gap-2">
          {displayPubkey && (
          <>
          <Link 
          href={`/user/${displayPubkey}`}
          onClick={(e) => e.stopPropagation()}
          >
          <span className="font-semibold hover:underline text-sm">
          {displayName}
          </span>
          </Link>
          {/* Follow button */}
          <div onClick={(e) => e.stopPropagation()}>
          <FollowButton 
          targetPubkey={displayPubkey}
          variant="ghost"
          size="sm"
          showText={false}
          />
          </div>
          </>
          )}
          </div>
          
          {/* Posted time */}
          <div className="text-xs text-muted-foreground">
          {getPostingTimeDisplay(post.timestamp)}
          </div>
          </div>

          {/* Three-dot menu */}
          {(isAuthor || !isAuthor) && (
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
          )}
        </div>

        {/* Content */}
        {post.content && (
          <ModeratedText
            content={post.content}
            className="text-sm mb-2"
            useML={true}
            context={moderationContext}
            onModerationComplete={handleTextModeration}
          />
        )}

        {/* Media */}
        {post.mediaUrl && (
          <div className="rounded-xl overflow-hidden border mb-2">
            {post.mediaUrl.match(/\.(mp4|webm|mov)$/i) ? (
              <video 
                src={post.mediaUrl} 
                className="w-full max-h-64 object-cover"
                controls
                onClick={(e) => e.stopPropagation()}
              />
            ) : (
              <NSFWImage
                src={post.mediaUrl} 
                alt="Post media"
                className="w-full max-h-64 object-cover cursor-pointer"
                dataTestId="img-post-photo"
                onClick={(e) => {
                  e.stopPropagation();
                  window.open(post.mediaUrl, '_blank');
                }}
                onNSFWDetected={handleNSFWDetection}
              />
            )}
          </div>
        )}

        {/* Engagement metrics - Twitter style */}
        <div className="flex items-center gap-6 pt-1 text-muted-foreground">
          {/* Actual Vote Buttons */}
          <div onClick={(e) => e.stopPropagation()}>
            <VoteButtons
              sightingId={post.id}
              sightingEventId={post.id}
              sightingAuthor={post.pubkey}
            />
          </div>
          
          <button 
            className="flex items-center gap-2 hover:text-blue-600 transition-colors group"
            onClick={(e) => {
              e.stopPropagation();
              onClick?.();
            }}
          >
            <div className="group-hover:bg-blue-600/10 rounded-full p-1.5 -m-1.5 transition-colors">
              <MessageCircle className="w-4 h-4" />
            </div>
            {commentCount > 0 && <span className="text-sm">{commentCount}</span>}
          </button>
        </div>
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
