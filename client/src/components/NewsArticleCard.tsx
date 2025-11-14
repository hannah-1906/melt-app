import { Card } from '@/components/ui/card';
import { ExternalLink, Newspaper, MoreVertical, Trash2, UserX, UserCheck, Flag, MessageCircle, Heart } from 'lucide-react';
import { Link } from 'wouter';
import FollowButton from '@/components/FollowButton';
import { ProfileAvatar } from '@/components/ProfileDisplay';
import { useNostrProfile, getDisplayName } from '@/lib/useNostrProfile';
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
import { getKeysFromStorage, createDeleteEvent, createReportEvent, publishToRelays, subscribeToComments, subscribeToReactions, DEFAULT_RELAYS, type NostrEvent } from '@/lib/nostr';
import { useToast } from '@/hooks/use-toast';
import { useNostrData } from '@/lib/useNostrData';
import { addToMuteList, removeFromMuteList, isUserMuted } from '@/lib/muteLists';

interface NewsArticle {
  id: string;
  url: string;
  comment?: string;
  pubkey: string;
  timestamp: number;
}

interface NewsArticleCardProps {
  article: NewsArticle;
  onClick?: () => void;
}

interface LinkMetadata {
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
}

export default function NewsArticleCard({ 
  article, 
  onClick
}: NewsArticleCardProps) {
  const [metadata, setMetadata] = useState<LinkMetadata | null>(null);
  const [isLoadingMetadata, setIsLoadingMetadata] = useState(true);
  const [metadataError, setMetadataError] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showReportDialog, setShowReportDialog] = useState(false);
  const [reportType, setReportType] = useState<'nudity' | 'profanity' | 'illegal' | 'spam' | 'impersonation' | 'other'>('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [isReporting, setIsReporting] = useState(false);
  const [isMuted, setIsMuted] = useState(false); // Track if author is muted
  const [isMuting, setIsMuting] = useState(false); // Track mute operation
  const [commentCount, setCommentCount] = useState(0);
  const [likeCount, setLikeCount] = useState(0);
  const { toast } = useToast();
  const { deleteSighting } = useNostrData();

  // Load comment count
  useEffect(() => {
    const unsubscribe = subscribeToComments(
      DEFAULT_RELAYS,
      article.id,
      (event: NostrEvent) => {
        setCommentCount(prev => prev + 1);
      },
      () => {}
    );

    return () => unsubscribe();
  }, [article.id]);

  // Load like count
  useEffect(() => {
    const likers = new Set<string>();
    
    const unsubscribe = subscribeToReactions(
      DEFAULT_RELAYS,
      article.id,
      (event: NostrEvent) => {
        const reactionType = event.content;
        if (reactionType === '+') {
          likers.add(event.pubkey);
        } else if (reactionType === '-') {
          likers.delete(event.pubkey);
        }
        setLikeCount(likers.size);
      },
      () => {}
    );

    return () => unsubscribe();
  }, [article.id]);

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
  const profile = useNostrProfile(article.pubkey);
  const { name: displayName } = getDisplayName(article.pubkey, profile);
  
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

  const displayPubkey = article.pubkey ? getDisplayPubkey(article.pubkey) : null;

  // Check if current user is the author
  const userKeys = getKeysFromStorage();
  const isAuthor = userKeys && (() => {
    try {
      const userHex = userKeys.publicKey.startsWith('npub')
        ? (nip19.decode(userKeys.publicKey).data as string)
        : userKeys.publicKey;
      const articleHex = article.pubkey.startsWith('npub')
        ? (nip19.decode(article.pubkey).data as string)
        : article.pubkey;
      return userHex === articleHex;
    } catch {
      return false;
    }
  })();

  // Extract domain from URL for display
  const getDomain = (url: string) => {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname.replace('www.', '');
    } catch {
      return url;
    }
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
      const deleteEvent = createDeleteEvent(userKeys.privateKey, article.id);
      
      // Publish to default relays plus additional news relays
      const newsRelays = [
        ...DEFAULT_RELAYS,
        'wss://relay.damus.io',
        'wss://relay.nostr.band',
        'wss://nos.lol'
      ];
      
      await publishToRelays(deleteEvent, newsRelays);
      
      setShowDeleteDialog(false);
      
      // Delete from local cache immediately
      await deleteSighting(article.id);
      
      toast({
        title: 'Post deleted',
        description: 'Your deletion request has been sent to relays and the post has been removed from your local cache.',
      });
    } catch (error) {
      console.error('[NewsArticleCard] Error deleting:', error);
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
        article.id,
        article.pubkey,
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
      console.error('[NewsArticleCard] Error reporting:', error);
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
      if (article.pubkey) {
        const muted = await isUserMuted(article.pubkey);
        setIsMuted(muted);
        if (muted) {
          console.log('[NewsArticleCard] Post author is muted:', article.pubkey);
        }
      }
    };
    checkMuteStatus();
  }, [article.pubkey]);

  // Handle muting a user
  const handleMute = async () => {
    if (!article.pubkey) return;
    
    setIsMuting(true);
    try {
      await addToMuteList(article.pubkey);
      setIsMuted(true);
      toast({
        title: 'User muted',
        description: `You will no longer see posts from ${displayName}.`,
      });
    } catch (error) {
      console.error('[NewsArticleCard] Error muting user:', error);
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
    if (!article.pubkey) return;
    
    setIsMuting(true);
    try {
      await removeFromMuteList(article.pubkey);
      setIsMuted(false);
      toast({
        title: 'User unmuted',
        description: `You will now see posts from ${displayName}.`,
      });
    } catch (error) {
      console.error('[NewsArticleCard] Error unmuting user:', error);
      toast({
        title: 'Failed to unmute user',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsMuting(false);
    }
  };

  // Fetch link metadata using Microlink API (free, no auth required)
  useEffect(() => {
    const fetchMetadata = async () => {
      setIsLoadingMetadata(true);
      setMetadataError(false);
      
      try {
        // Use Microlink API - has a generous free tier
        const apiUrl = `https://api.microlink.io?url=${encodeURIComponent(article.url)}`;
        
        const response = await fetch(apiUrl);
        
        if (!response.ok) {
          throw new Error('Failed to fetch metadata');
        }
        
        const data = await response.json();
        
        if (data.status === 'success' && data.data) {
          setMetadata({
            title: data.data.title,
            description: data.data.description,
            image: data.data.image?.url,
            siteName: data.data.publisher,
          });
        } else {
          setMetadataError(true);
        }
      } catch (error) {
        console.error('Error fetching link metadata:', error);
        setMetadataError(true);
      } finally {
        setIsLoadingMetadata(false);
      }
    };

    fetchMetadata();
  }, [article.url]);

  // Hide posts from muted users
  if (isMuted) {
    return null;
  }

  return (
    <>
      <Card 
        className="hover:bg-accent/5 cursor-pointer transition-colors border-l-0 border-r-0 border-t-0 rounded-none" 
        onClick={onClick}
        data-testid={`card-news-${article.id}`}
      >
        <div className="p-3">
          {/* Header - User info */}
          <div className="flex items-start gap-2 mb-3">
            {/* Avatar */}
            <ProfileAvatar pubkey={article.pubkey} size="md" />
            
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
                {getPostingTimeDisplay(article.timestamp)}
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

          {/* Comment */}
          {article.comment && (
            <p className="text-sm mb-3 whitespace-pre-wrap">{article.comment}</p>
          )}

          {/* News Article Link Preview with Image */}
          <a
            href={article.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block mb-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border rounded-lg overflow-hidden hover:border-purple-500 transition-colors">
              {/* Preview Image */}
              {!isLoadingMetadata && !metadataError && metadata?.image && (
                <div className="w-full aspect-video bg-muted overflow-hidden">
                  <img
                    src={metadata.image} 
                    alt={metadata.title || 'Article preview'}
                    className="w-full h-full object-cover"
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>
              )}
              
              {/* Loading state for image */}
              {isLoadingMetadata && (
                <div className="w-full aspect-video bg-muted flex items-center justify-center">
                  <div className="text-xs text-muted-foreground">Loading preview...</div>
                </div>
              )}
              
              <div className="bg-purple-50 dark:bg-purple-950/20 border-b border-purple-200 dark:border-purple-900 p-3">
                <div className="flex items-center gap-2 text-purple-700 dark:text-purple-300">
                  <Newspaper className="w-4 h-4 flex-shrink-0" />
                  <span className="font-medium text-sm">
                    {!isLoadingMetadata && metadata?.siteName ? metadata.siteName : 'News Article'}
                  </span>
                </div>
              </div>
              
              <div className="p-3 bg-card">
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-xs text-muted-foreground mb-1">
                      {getDomain(article.url)}
                    </div>
                    
                    {/* Show title if available, otherwise show URL */}
                    {!isLoadingMetadata && !metadataError && metadata?.title ? (
                      <>
                        <div className="font-medium text-sm line-clamp-2 mb-1 hover:text-purple-600 dark:hover:text-purple-400 transition-colors">
                          {metadata.title}
                        </div>
                        {metadata.description && (
                          <div className="text-xs text-muted-foreground line-clamp-2">
                            {metadata.description}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="font-medium text-sm line-clamp-2 mb-1 hover:text-purple-600 dark:hover:text-purple-400 transition-colors">
                        {article.url}
                      </div>
                    )}
                  </div>
                  <ExternalLink className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
                </div>
              </div>
            </div>
          </a>
          
          {/* Comment and Like Counts */}
          <div className="flex items-center gap-4 text-xs text-muted-foreground pt-2 border-t">
            <div className="flex items-center gap-1">
              <MessageCircle className="h-4 w-4" />
              <span>{commentCount > 0 ? commentCount : 0}</span>
            </div>
            <div className="flex items-center gap-1">
              <Heart className="h-4 w-4" />
              <span>{likeCount > 0 ? likeCount : 0}</span>
            </div>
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
