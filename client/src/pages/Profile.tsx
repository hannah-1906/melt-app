import { useState, useEffect, useMemo } from 'react';
import { Settings, Pencil, Key, Shield, LogOut, Info, UserX, Upload } from 'lucide-react';
import { useLocation } from 'wouter';
import SightingCard from '@/components/SightingCard';
import GenericPostCard from '@/components/GenericPostCard';
import NewsArticleCard from '@/components/NewsArticleCard';
import FollowButton from '@/components/FollowButton';
import ProfileDisplay, { ProfileAvatar } from '@/components/ProfileDisplay';
import { useNostrProfile } from '@/lib/useNostrProfile';
import ModeratedText from '@/components/ModeratedText';
import { type TextModerationResult } from '@/lib/textModeration';
import NSFWImage from '@/components/NSFWImage';
import Comments from '@/components/Comments';
import VoteButtons from '@/components/VoteButtons';
import NostrKeyManager from '@/components/NostrKeyManager';
import ModerationSettingsCard from '@/components/ModerationSettingsCard';
import MutedAccountsList from '@/components/MutedAccountsList';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { Sighting, UserKeys, RelayConnection, NostrEvent } from '@shared/schema';
import { useNostrData } from '@/lib/NostrDataContext';

interface GenericPost {
  id: string;
  content: string;
  pubkey: string;
  timestamp: number;
  location?: string;
  mediaUrl?: string;
  tags?: string[];
}

interface NewsArticle {
  id: string;
  url: string;
  comment?: string;
  pubkey: string;
  timestamp: number;
  tags?: string[];
}
import {
getKeysFromStorage,
  subscribeToGenericPosts,
  subscribeToNewsArticles,
  saveKeysToStorage, 
  clearKeysFromStorage, 
  DEFAULT_RELAYS, 
  getProfileFromStorage, 
  saveProfileToStorage, 
  createProfileEvent, 
  publishToRelays,
  subscribeToContactList,
  uploadToBlossom,
  type ProfileMetadata 
} from '@/lib/nostr';
import { nostrStorage } from '@/lib/storage';
import { useToast } from '@/hooks/use-toast';
import * as nip19 from 'nostr-tools/nip19';
import { Link } from 'wouter';

export default function Profile() {
  const [userKeys, setUserKeys] = useState<UserKeys | null>(null);
  const [selectedSighting, setSelectedSighting] = useState<Sighting | null>(null);
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});
  const [voteCounts, setVoteCounts] = useState<Record<string, { upvotes: number; downvotes: number }>>({});
  const [followingList, setFollowingList] = useState<string[]>([]);
  const [followersList, setFollowersList] = useState<string[]>([]);
  const [followersRefreshKey, setFollowersRefreshKey] = useState(0);
  const [profile, setProfile] = useState<ProfileMetadata>({
    name: '',
    about: '',
    picture: '',
  });
  const [relays, setRelays] = useState<RelayConnection[]>([]);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPicture, setIsUploadingPicture] = useState(false);
  const [showNpubTooltip, setShowNpubTooltip] = useState(false);
  const [genericPosts, setGenericPosts] = useState<GenericPost[]>([]);
  const [newsArticles, setNewsArticles] = useState<NewsArticle[]>([]);
  const [shouldHideProfile, setShouldHideProfile] = useState(false); // Track if profile should be hidden due to harmful content
  const { toast } = useToast();

  // Use shared NOSTR data
  const { sightings: allSightings, getSightingsByAuthor, isLoading, refreshSightings, getCommentsForSighting, getReactionsForSighting, clearCache } = useNostrData();
  
  // Fetch user's profile from NOSTR
  const userProfile = useNostrProfile(userKeys?.publicKey);

  // Load keys and profile
  useEffect(() => {
    const keys = getKeysFromStorage();
    setUserKeys(keys);

    // Load profile from storage (for editing form)
    const savedProfile = getProfileFromStorage();
    if (savedProfile) {
      setProfile(savedProfile);
    }
    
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

  // Update form when NOSTR profile loads
  useEffect(() => {
    if (userProfile) {
      setProfile({
        name: userProfile.name || '',
        about: userProfile.about || '',
        picture: userProfile.picture || '',
      });
    }
  }, [userProfile]);

  // Get hex pubkey for queries
  const hexPubkey = userKeys ? (() => {
    try {
      if (userKeys.publicKey.startsWith('npub')) {
        const decoded = nip19.decode(userKeys.publicKey);
        return decoded.data as string;
      }
      return userKeys.publicKey;
    } catch (e) {
      return userKeys.publicKey;
    }
  })() : '';

  // Load cached posts immediately on mount
  useEffect(() => {
    if (!hexPubkey) return;
    
    const loadCachedData = async () => {
      try {
        console.log('[Profile] Loading cached posts from IndexedDB...');
        const [cachedPosts, cachedArticles] = await Promise.all([
          nostrStorage.getGenericPostsByAuthor(hexPubkey),
          nostrStorage.getNewsArticlesByAuthor(hexPubkey),
        ]);
        
        console.log('[Profile] 📊 Cached posts loaded:', cachedPosts.length);
        console.log('[Profile] 📊 Cached articles loaded:', cachedArticles.length);
        
        if (cachedPosts.length > 0) {
          setGenericPosts(cachedPosts);
          console.log('[Profile] ✅ Loaded', cachedPosts.length, 'posts from cache');
        }
        if (cachedArticles.length > 0) {
          setNewsArticles(cachedArticles);
          console.log('[Profile] ✅ Loaded', cachedArticles.length, 'articles from cache');
        }
      } catch (error) {
        console.error('[Profile] Error loading cached posts:', error);
      }
    };
    
    loadCachedData();
  }, [hexPubkey]);

  // Subscribe to generic posts and news articles
  useEffect(() => {
    console.log('[Profile] Subscribing to generic posts...');
    const seenPostIds = new Set<string>();

    const unsubscribe = subscribeToGenericPosts(
      DEFAULT_RELAYS,
      (event: NostrEvent) => {
        if (seenPostIds.has(event.id)) return;
        seenPostIds.add(event.id);

        const locationTag = event.tags.find(tag => tag[0] === 'location-desc');
        const imetaTag = event.tags.find(tag => tag[0] === 'imeta');
        const urlTag = event.tags.find(tag => tag[0] === 'url');
        let mediaUrl: string | undefined;
        
        // Check for 'url' tag first (used by Blossom uploads)
        if (urlTag && urlTag[1]) {
          mediaUrl = urlTag[1];
        } 
        // Fallback to imeta tag (older format)
        else if (imetaTag) {
          const urlMatch = imetaTag[1].match(/url\s+(\S+)/);
          if (urlMatch) mediaUrl = urlMatch[1];
        }
        // Last resort: extract URL from content
        else {
          const urlMatch = event.content.match(/https?:\/\/\S+\.(jpg|jpeg|png|gif|webp|mp4|webm|mov)/i);
          if (urlMatch) {
            mediaUrl = urlMatch[0];
          }
        }

        // Clean up content: remove media URL if it's present
        let content = event.content;
        if (mediaUrl && content.includes(mediaUrl)) {
          content = content.replace(mediaUrl, '').trim();
          // Also remove common URL separators (newlines, etc.)
          content = content.replace(/\n\s*\n+$/, '').trim();
        }

        const tags = event.tags
          .filter(tag => tag[0] === 't' && tag[1])
          .map(tag => tag[1]);

        const post: GenericPost = {
          id: event.id,
          content,
          pubkey: event.pubkey,
          timestamp: event.created_at,
          location: locationTag?.[1],
          mediaUrl,
          tags: tags.length > 0 ? tags : undefined,
        };

        setGenericPosts(prev => {
          const exists = prev.some(p => p.id === event.id);
          if (exists) return prev;
          
          // Save to IndexedDB cache
          nostrStorage.saveGenericPost(post).catch(err => 
            console.error('[Profile] Failed to cache post:', err)
          );
          
          return [...prev, post];
        });
      }
    );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    console.log('[Profile] Subscribing to news articles...');
    const seenArticleIds = new Set<string>();

    const unsubscribe = subscribeToNewsArticles(
      DEFAULT_RELAYS,
      (event: NostrEvent) => {
        if (seenArticleIds.has(event.id)) return;
        seenArticleIds.add(event.id);

        const urlTag = event.tags.find(tag => tag[0] === 'url');
        if (!urlTag || !urlTag[1]) return;

        const tags = event.tags
          .filter(tag => tag[0] === 't' && tag[1])
          .map(tag => tag[1]);

        let comment: string | undefined;
        const content = event.content;
        if (content && content !== urlTag[1] && !content.endsWith(urlTag[1])) {
          comment = content;
        } else if (content && content.includes('\n\n')) {
          const parts = content.split('\n\n');
          if (parts[0]) comment = parts[0];
        }

        const article: NewsArticle = {
          id: event.id,
          url: urlTag[1],
          comment,
          pubkey: event.pubkey,
          timestamp: event.created_at,
          tags: tags.length > 0 ? tags : undefined,
        };

        setNewsArticles(prev => {
          const exists = prev.some(a => a.id === event.id);
          if (exists) return prev;
          
          // Save to IndexedDB cache
          nostrStorage.saveNewsArticle(article).catch(err => 
            console.error('[Profile] Failed to cache article:', err)
          );
          
          return [...prev, article];
        });
      }
    );

    return () => unsubscribe();
  }, []);

  // Combine all post types and filter by allowed tags
  const ALLOWED_TAGS = ['melt-app-news', 'melt-app-post', 'melt-app-sighting', 'melt-app-encounter'];
  
  const userSightings = useMemo(() => {
    if (!hexPubkey) return [];
    
    const allUserSightings = getSightingsByAuthor(hexPubkey);
    return allUserSightings.filter(sighting => {
      if (!sighting.tags || sighting.tags.length === 0) return false;
      return sighting.tags.some(tag => ALLOWED_TAGS.includes(tag));
    });
  }, [hexPubkey, getSightingsByAuthor]);

  const userPosts = useMemo(() => {
    if (!hexPubkey) return [];
    return genericPosts.filter(post => {
      if (post.pubkey !== hexPubkey) return false;
      if (!post.tags || post.tags.length === 0) return false;
      return post.tags.some(tag => ALLOWED_TAGS.includes(tag));
    });
  }, [hexPubkey, genericPosts]);

  const userNewsArticles = useMemo(() => {
    if (!hexPubkey) return [];
    return newsArticles.filter(article => {
      if (article.pubkey !== hexPubkey) return false;
      if (!article.tags || article.tags.length === 0) return false;
      return article.tags.some(tag => ALLOWED_TAGS.includes(tag));
    });
  }, [hexPubkey, newsArticles]);

  // Combine all post types for display
  const allUserPosts = useMemo(() => {
    type PostWithType = (Sighting & { type: 'sighting' }) | (GenericPost & { type: 'post' }) | (NewsArticle & { type: 'news' });
    
    const combined: PostWithType[] = [
      ...userSightings.map(s => ({ ...s, type: 'sighting' as const })),
      ...userPosts.map(p => ({ ...p, type: 'post' as const })),
      ...userNewsArticles.map(a => ({ ...a, type: 'news' as const })),
    ];
    
    return combined.sort((a, b) => b.timestamp - a.timestamp);
  }, [userSightings, userPosts, userNewsArticles]);

  // Fetch comment counts and vote counts
  useEffect(() => {
    const fetchCounts = async () => {
      const comments: Record<string, number> = {};
      const votes: Record<string, { upvotes: number; downvotes: number }> = {};
      
      for (const post of allUserPosts) {
        const commentList = await getCommentsForSighting(post.id);
        comments[post.id] = commentList.length;
        
        const reactions = await getReactionsForSighting(post.id);
        votes[post.id] = {
          upvotes: reactions.upvotes,
          downvotes: reactions.downvotes
        };
      }
      
      setCommentCounts(comments);
      setVoteCounts(votes);
    };

    if (allUserPosts.length > 0) {
      fetchCounts();
    }
  }, [allUserPosts, getCommentsForSighting, getReactionsForSighting]);

  // Load following list
  useEffect(() => {
    if (!hexPubkey) return;

    const loadFollowing = async () => {
      // Load from cache
      const cached = await nostrStorage.getContactList(hexPubkey);
      if (cached) {
        setFollowingList(cached);
      }

      // Subscribe to updates
      const unsubscribe = subscribeToContactList(
        DEFAULT_RELAYS,
        hexPubkey,
        async (event) => {
          const following = event.tags
            .filter(tag => tag[0] === 'p')
            .map(tag => tag[1]);
          
          setFollowingList(following);
          await nostrStorage.saveContactList(hexPubkey, following);
          // Refresh followers when following list changes
          setFollowersRefreshKey(prev => prev + 1);
        }
      );

      return unsubscribe;
    };

    loadFollowing();
  }, [hexPubkey]);

  // Calculate followers
  useEffect(() => {
    if (!hexPubkey) return;

    const calculateFollowers = async () => {
      let followers: string[] = [];
      
      // Get all unique pubkeys from sightings, posts, and articles
      const uniquePubkeys = new Set<string>();
      
      allSightings.forEach(s => {
        if (s.pubkey) uniquePubkeys.add(s.pubkey);
      });
      
      genericPosts.forEach(p => {
        if (p.pubkey) uniquePubkeys.add(p.pubkey);
      });
      
      newsArticles.forEach(a => {
        if (a.pubkey) uniquePubkeys.add(a.pubkey);
      });
      
      // Check who follows this user
      for (const pk of uniquePubkeys) {
        const contactList = await nostrStorage.getContactList(pk);
        if (contactList && contactList.includes(hexPubkey)) {
          followers.push(pk);
        }
      }
      
      setFollowersList(followers);
    };

    calculateFollowers();
  }, [hexPubkey, allSightings, genericPosts, newsArticles, followersRefreshKey]);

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

  const handleClearCache = async () => {
    if (!confirm('Are you sure you want to clear all cached data? This will reload all posts from the relays.')) {
      return;
    }

    setIsClearing(true);
    try {
      await clearCache();
      toast({
        title: 'Cache cleared',
        description: 'All cached data has been removed. Reloading from relays...',
      });
      
      // Give it a moment for the subscription to refetch
      setTimeout(() => {
        window.location.reload();
      }, 1000);
    } catch (error) {
      toast({
        title: 'Error clearing cache',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsClearing(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!userKeys) {
      toast({
        title: 'No keys found',
        description: 'Please set up your NOSTR keys first.',
        variant: 'destructive',
      });
      return;
    }

    setIsSaving(true);

    try {
      const event = createProfileEvent(userKeys.privateKey, profile);
      await publishToRelays(event, DEFAULT_RELAYS);
      
      saveProfileToStorage(profile);
      setShowEditProfile(false);

      toast({
        title: 'Profile updated!',
        description: 'Your profile has been published to NOSTR relays.',
      });
    } catch (error) {
      console.error('[Profile] Failed to publish profile:', error);
      toast({
        title: 'Failed to update profile',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleProfilePictureUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !userKeys) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      toast({
        title: 'Invalid file type',
        description: 'Please select an image file',
        variant: 'destructive',
      });
      return;
    }

    setIsUploadingPicture(true);

    try {
      toast({
        title: 'Uploading...',
        description: 'Please wait while we upload your profile picture',
      });

      const result = await uploadToBlossom(file, userKeys);
      
      setProfile({ ...profile, picture: result.url });
      
      toast({
        title: 'Upload successful!',
        description: 'Your profile picture has been uploaded',
      });
    } catch (error) {
      console.error('[Profile] Failed to upload picture:', error);
      toast({
        title: 'Upload failed',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsUploadingPicture(false);
      // Reset the input so the same file can be selected again if needed
      event.target.value = '';
    }
  };

  const handleCommentPosted = async () => {
    await refreshSightings();
    
    if (selectedSighting) {
      const comments = await getCommentsForSighting(selectedSighting.id);
      setCommentCounts(prev => ({
        ...prev,
        [selectedSighting.id]: comments.length
      }));
    }
  };

  // Handle text moderation for profile bio
  const handleBioModeration = (result: TextModerationResult) => {
    // Don't hide user's own profile - let them see and edit it
    // Only hide when OTHER users view this profile
    return; // This is the user's own profile page, never hide
  };

  // Handle NSFW detection for banner
  const handleBannerNSFW = (severity: 'none' | 'blur' | 'hide') => {
    // Don't hide user's own profile - let them see and edit it
    return; // This is the user's own profile page, never hide
  };

  // Handle NSFW detection for profile picture  
  const handlePictureNSFW = (severity: 'none' | 'blur' | 'hide') => {
    // Don't hide user's own profile - let them see and edit it
    return; // This is the user's own profile page, never hide
  };

  const sortedSightings = [...userSightings].sort((a, b) => 
    new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  const [, setLocation] = useLocation();

  if (!userKeys) {
    return (
      <>
        <div className="flex items-center justify-center h-full">
          <Card className="max-w-md mx-4">
            <CardHeader>
              <CardTitle>Set Up Your Profile</CardTitle>
              <CardDescription>
                You need to set up your identity before you can like, comment, or post in Melt.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="text-center text-6xl mb-4">🔑</div>
              <Button 
                onClick={() => setLocation('/setup-identity')}
                className="w-full"
              >
                Set Up Identity
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Settings Dialog - Simplified for users without keys */}
        <Dialog open={showSettings} onOpenChange={setShowSettings}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Settings</DialogTitle>
              <DialogDescription>
                Set up your identity to access all features
              </DialogDescription>
            </DialogHeader>
            
            <Accordion type="single" collapsible className="w-full">
              {/* Key Management Section */}
              <AccordionItem value="keys">
                <AccordionTrigger className="hover:no-underline">
                  <div className="flex items-center gap-2">
                    <Key className="h-4 w-4" />
                    <span>NOSTR Identity</span>
                  </div>
                </AccordionTrigger>
                <AccordionContent>
                  <div className="pt-2">
                    <p className="text-sm text-muted-foreground mb-4">
                      Manage your cryptographic keys
                    </p>
                    <NostrKeyManager
                      keys={userKeys}
                      onKeysChange={handleKeysChange}
                      onClearKeys={handleClearKeys}
                    />
                  </div>
                </AccordionContent>
              </AccordionItem>

              {/* Muted Accounts */}
              <AccordionItem value="muted">
                <AccordionTrigger className="hover:no-underline">
                  <div className="flex items-center gap-2">
                    <UserX className="h-4 w-4" />
                    <span>Muted Accounts</span>
                  </div>
                </AccordionTrigger>
                <AccordionContent>
                  <div className="pt-2">
                    <MutedAccountsList noCard={true} />
                  </div>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  const npubKey = userKeys.publicKey.startsWith('npub') 
    ? userKeys.publicKey 
    : nip19.npubEncode(userKeys.publicKey);

  return (
    <div className="h-full overflow-hidden">
      {/* Twitter-style max-width container */}
      <div className="max-w-2xl mx-auto border-x h-full overflow-y-auto overflow-x-hidden">
        {/* Header - Sticky */}
        <div className="sticky top-0 bg-background/95 backdrop-blur z-10 border-b">
          <div className="p-4">
            <div className="flex items-center justify-between">
              <h1 className="text-xl font-bold">Profile</h1>
              <Button 
                variant="ghost" 
                size="sm"
                onClick={() => setShowSettings(true)}
              >
                <Settings className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Profile Section */}
        {shouldHideProfile ? (
          <div className="border-b bg-card p-8 text-center">
            <div className="max-w-md mx-auto">
              <div className="w-16 h-16 rounded-full bg-red-100 dark:bg-red-950/30 flex items-center justify-center mx-auto mb-4">
                <Shield className="w-8 h-8 text-red-600 dark:text-red-400" />
              </div>
              <h2 className="text-xl font-semibold mb-2">Profile Hidden</h2>
              <p className="text-sm text-muted-foreground">
                This profile has been hidden due to harmful or inappropriate content.
              </p>
            </div>
          </div>
        ) : (
        <div className="border-b bg-card">
          {/* Banner - with NSFW detection */}
          {userProfile?.banner ? (
            <div className="h-40 relative z-0 overflow-hidden">
              <NSFWImage
                src={userProfile.banner}
                alt="Profile banner"
                className="w-full h-full object-cover"
                onNSFWDetected={handleBannerNSFW}
              />
            </div>
          ) : (
            <div className="h-40 bg-gradient-to-br from-primary/30 via-primary/20 to-primary/10 relative z-0">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_120%,rgba(120,119,198,0.3),rgba(255,255,255,0))]" />
            </div>
          )}
          
          <div className="px-4 pb-6">
            {/* Avatar & Edit Button Row */}
            <div className="flex items-end justify-between -mt-20 mb-4 relative z-10">
              <div className="w-32 h-32 rounded-full bg-background border-4 border-background shadow-xl overflow-hidden">
                {userKeys && userProfile?.picture ? (
                  <NSFWImage
                    src={userProfile.picture}
                    alt={userProfile.name || 'Profile picture'}
                    className="w-full h-full object-cover"
                    onNSFWDetected={handlePictureNSFW}
                  />
                ) : userKeys ? (
                  <ProfileAvatar 
                    pubkey={userKeys.publicKey} 
                    size="lg" 
                    className="w-full h-full"
                    clickable={false}
                  />
                ) : null}
              </div>
              
              <div className="mb-2">
                <Button 
                  variant="outline" 
                  size="sm"
                  onClick={() => setShowEditProfile(true)}
                  className="gap-2"
                >
                  <Pencil className="h-4 w-4" />
                  Edit profile
                </Button>
              </div>
            </div>

            <div className="space-y-3 mb-5">
              <div>
                <h2 className="text-2xl font-bold">
                  {userProfile?.name || `${npubKey.slice(0, 16)}...`}
                </h2>
                {userProfile?.about && (
                  <div className="text-sm text-muted-foreground mt-2">
                    <ModeratedText
                      content={userProfile.about}
                      className="whitespace-pre-wrap"
                      useML={true}
                      onModerationComplete={handleBioModeration}
                    />
                  </div>
                )}
                <div className="text-xs font-mono text-muted-foreground mt-2 flex items-start gap-1">
                  <p className="break-all flex-1" title={npubKey}>
                    {npubKey}
                  </p>
                  <TooltipProvider>
                    <Tooltip open={showNpubTooltip} onOpenChange={setShowNpubTooltip}>
                      <TooltipTrigger asChild>
                        <button 
                          onClick={() => setShowNpubTooltip(!showNpubTooltip)}
                          className="inline-flex items-center flex-shrink-0"
                        >
                          <Info className="h-3 w-3 cursor-pointer" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs">
                        <p className="text-xs">
                          This is your public key. Melt uses a decentralized network that identifies 
                          people by public keys instead of names, addresses, or emails. 
                          This allows you to remain anonymous, if you choose.
                        </p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                {!userProfile && (
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    onClick={async () => {
                      await nostrStorage.clearProfiles();
                      window.location.reload();
                    }}
                    className="mt-2 text-xs"
                  >
                    Refresh Profile Data
                  </Button>
                )}
              </div>
            </div>

            {/* Stats */}
            <div className="flex gap-6 text-sm border-t pt-4">
            <div>
            <span className="font-bold text-base">{allUserPosts.length}</span>
            <span className="text-muted-foreground ml-1.5">Posts</span>
            </div>
            <div 
            className="cursor-pointer hover:opacity-80 transition-opacity"
            onClick={() => setFollowersRefreshKey(prev => prev + 1)}
              title="Click to refresh followers"
            >
            <span className="font-bold text-base">{followersList.length}</span>
            <span className="text-muted-foreground ml-1.5">Followers</span>
            </div>
              <div>
                <span className="font-bold text-base">{followingList.length}</span>
                <span className="text-muted-foreground ml-1.5">Following</span>
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Tabs - Only show if profile not hidden */}
        {!shouldHideProfile && (
        <Tabs defaultValue="posts" className="w-full">
          <TabsList className="w-full justify-start rounded-none border-b bg-transparent h-auto p-0">
            <TabsTrigger 
              value="posts" 
              className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent"
            >
              Posts
            </TabsTrigger>
            <TabsTrigger 
              value="following" 
              className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent"
            >
              Following
            </TabsTrigger>
            <TabsTrigger 
              value="followers" 
              className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent"
            >
              Followers
            </TabsTrigger>
          </TabsList>

          {/* Posts Tab */}
          <TabsContent value="posts" className="mt-0">
            {allUserPosts.length === 0 ? (
              <div className="text-center py-16 px-4">
                <div className="text-6xl mb-4">📍</div>
                <h2 className="text-xl font-semibold mb-2">No posts yet</h2>
                <p className="text-muted-foreground">
                  Your sightings will appear here
                </p>
              </div>
            ) : (
              <div>
                {allUserPosts.map((item) => {
                  if (item.type === 'sighting') {
                    return (
                      <SightingCard
                        key={item.id}
                        sighting={item}
                        onClick={() => setSelectedSighting(item)}
                        commentCount={commentCounts[item.id] || 0}
                        upvotes={voteCounts[item.id]?.upvotes || 0}
                        downvotes={voteCounts[item.id]?.downvotes || 0}
                      />
                    );
                  } else if (item.type === 'news') {
                    return (
                      <NewsArticleCard
                        key={item.id}
                        article={item}
                        onClick={() => setSelectedSighting(null)}
                        commentCount={commentCounts[item.id] || 0}
                        upvotes={voteCounts[item.id]?.upvotes || 0}
                        downvotes={voteCounts[item.id]?.downvotes || 0}
                      />
                    );
                  } else {
                    return (
                      <GenericPostCard
                        key={item.id}
                        post={item}
                        onClick={() => setSelectedSighting(null)}
                        commentCount={commentCounts[item.id] || 0}
                        upvotes={voteCounts[item.id]?.upvotes || 0}
                        downvotes={voteCounts[item.id]?.downvotes || 0}
                      />
                    );
                  }
                })}
              </div>
            )}
          </TabsContent>

          {/* Following Tab */}
          <TabsContent value="following" className="mt-0">
            {followingList.length === 0 ? (
              <div className="text-center py-16 px-4">
                <div className="text-6xl mb-4">👥</div>
                <h2 className="text-xl font-semibold mb-2">Not following anyone yet</h2>
                <p className="text-muted-foreground">
                  Follow others to see their posts in your feed
                </p>
              </div>
            ) : (
              <div>
                {followingList.map((pubkey) => {
                  const npub = pubkey.startsWith('npub') ? pubkey : nip19.npubEncode(pubkey);
                  return (
                    <div key={pubkey} className="border-b p-4 flex items-center justify-between hover:bg-accent/5">
                      <Link href={`/user/${npub}`}>
                        <div className="cursor-pointer">
                          <ProfileDisplay pubkey={npub} size="md" />
                        </div>
                      </Link>
                      <FollowButton targetPubkey={npub} size="sm" />
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* Followers Tab */}
          <TabsContent value="followers" className="mt-0">
            {followersList.length === 0 ? (
              <div className="text-center py-16 px-4">
                <div className="text-6xl mb-4">👥</div>
                <h2 className="text-xl font-semibold mb-2">No followers yet</h2>
                <p className="text-muted-foreground">
                  Post sightings to grow your following
                </p>
              </div>
            ) : (
              <div>
                {followersList.map((pubkey) => {
                  const npub = pubkey.startsWith('npub') ? pubkey : nip19.npubEncode(pubkey);
                  return (
                    <div key={pubkey} className="border-b p-4 flex items-center justify-between hover:bg-accent/5">
                      <Link href={`/user/${npub}`}>
                        <div className="cursor-pointer">
                          <ProfileDisplay pubkey={npub} size="md" />
                        </div>
                      </Link>
                      <FollowButton targetPubkey={npub} size="sm" />
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>
        )}
      </div>

      {/* Edit Profile Dialog */}
      <Dialog open={showEditProfile} onOpenChange={setShowEditProfile}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Profile</DialogTitle>
            <DialogDescription>
              Update your public profile information
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Display Name</Label>
              <Input
                id="name"
                placeholder="Your name"
                value={profile.name || ''}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="about">Bio</Label>
              <Textarea
                id="about"
                placeholder="Tell people about yourself..."
                value={profile.about || ''}
                onChange={(e) => setProfile({ ...profile, about: e.target.value })}
                rows={3}
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="picture">Profile Picture</Label>
              <div className="flex items-start gap-4">
                {profile.picture && (
                  <div className="flex-shrink-0">
                    <img 
                      src={profile.picture} 
                      alt="Profile preview" 
                      className="w-24 h-24 rounded-full object-cover border"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  </div>
                )}
                <div className="flex-1 space-y-2">
                  <div className="relative">
                    <Input
                      id="picture"
                      type="file"
                      accept="image/*"
                      onChange={handleProfilePictureUpload}
                      disabled={isUploadingPicture}
                      className="cursor-pointer file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-primary file:text-primary-foreground hover:file:bg-primary/90 file:cursor-pointer h-10 py-0 flex items-center"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {isUploadingPicture ? 'Uploading...' : profile.picture ? 'Upload a new image to replace your current profile picture' : 'Upload an image to use as your profile picture'}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex gap-2 justify-end">
              <Button 
                variant="outline"
                onClick={() => setShowEditProfile(false)}
              >
                Cancel
              </Button>
              <Button 
                onClick={handleSaveProfile}
                disabled={isSaving}
              >
                {isSaving ? 'Saving...' : 'Save'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Settings Dialog */}
      <Dialog open={showSettings} onOpenChange={setShowSettings}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
            <DialogDescription>
              Manage your identity and preferences
            </DialogDescription>
          </DialogHeader>
          
          <Accordion type="single" collapsible className="w-full">
          {/* Key Management Section */}
          <AccordionItem value="keys">
          <AccordionTrigger className="hover:no-underline">
          <div className="flex items-center gap-2">
          <Key className="h-4 w-4" />
          <span>NOSTR Identity</span>
          </div>
          </AccordionTrigger>
          <AccordionContent>
          <div className="pt-2">
          <p className="text-sm text-muted-foreground mb-4">
          Manage your cryptographic keys
          </p>
          <NostrKeyManager
          keys={userKeys}
          onKeysChange={handleKeysChange}
          onClearKeys={handleClearKeys}
          />
          </div>
          </AccordionContent>
          </AccordionItem>

          {/* Muted Accounts */}
          <AccordionItem value="muted">
          <AccordionTrigger className="hover:no-underline">
          <div className="flex items-center gap-2">
          <UserX className="h-4 w-4" />
          <span>Muted Accounts</span>
          </div>
          </AccordionTrigger>
          <AccordionContent>
          <div className="pt-2">
          <MutedAccountsList noCard={true} />
          </div>
          </AccordionContent>
          </AccordionItem>

          {/* Sign Out Section */}
          <AccordionItem value="signout">
          <AccordionTrigger className="hover:no-underline">
          <div className="flex items-center gap-2 text-destructive">
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
          </div>
          </AccordionTrigger>
          <AccordionContent>
          <div className="pt-2 space-y-4">
          <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-lg p-4">
              <p className="text-sm text-amber-900 dark:text-amber-300">
                  <strong>Warning:</strong> Signing out will remove your keys from this device. Make sure you've saved your private key somewhere safe before signing out.
                  </p>
                    </div>
                <Button
                  variant="destructive"
                onClick={handleClearKeys}
              className="w-full gap-2"
          >
            <LogOut className="h-4 w-4" />
              Sign Out
              </Button>
            </div>
          </AccordionContent>
          </AccordionItem>
          </Accordion>
        </DialogContent>
      </Dialog>

      {/* Sighting Detail Sheet */}
      <Sheet open={!!selectedSighting} onOpenChange={(open) => !open && setSelectedSighting(null)}>
        <SheetContent 
          side="bottom" 
          className="h-[90vh] flex flex-col p-0"
        >
          {selectedSighting && (
            <>
              <div className="flex-shrink-0 border-b px-6 py-4">
                <SheetHeader>
                  {/* User Profile Section */}
                  <div className="flex items-start gap-3 mb-3">
                    <ProfileAvatar pubkey={selectedSighting.pubkey} size="md" />
                    <div className="flex-1 min-w-0">
                      <ProfileDisplay pubkey={selectedSighting.pubkey} size="sm" />
                      <div className="text-xs text-muted-foreground mt-0.5 font-mono break-all">
                        {selectedSighting.pubkey.startsWith('npub') 
                          ? selectedSighting.pubkey 
                          : nip19.npubEncode(selectedSighting.pubkey)}
                      </div>
                    </div>
                  </div>

                  <SheetTitle>{selectedSighting.location}</SheetTitle>
                  <SheetDescription className="space-y-1">
                    {selectedSighting.spottingTime && (
                      <div>
                        Spotted on {new Date(selectedSighting.spottingTime * 1000).toLocaleString('en-US', { 
                          month: 'short', 
                          day: 'numeric', 
                          year: 'numeric', 
                          hour: 'numeric', 
                          minute: '2-digit' 
                        })}
                      </div>
                    )}
                    <div className="text-xs">
                      Posted {new Date(selectedSighting.timestamp * 1000).toLocaleString('en-US', { 
                        month: 'short', 
                        day: 'numeric', 
                        year: 'numeric', 
                        hour: 'numeric', 
                        minute: '2-digit' 
                      })}
                    </div>
                  </SheetDescription>
                </SheetHeader>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-4">
                <div className="space-y-4 pb-20">
                  <VoteButtons 
                    sightingId={selectedSighting.id}
                    sightingEventId={selectedSighting.id}
                    sightingAuthor={selectedSighting.pubkey}
                  />
                  
                  {selectedSighting.mediaUrl && (
                    <div className="rounded-lg overflow-hidden">
                      {selectedSighting.mediaUrl.match(/\.(mp4|webm|mov)$/i) ? (
                        <video 
                          src={selectedSighting.mediaUrl} 
                          controls 
                          muted
                          playsInline
                          className="w-full max-h-[300px]"
                        />
                      ) : (
                        <img 
                          src={selectedSighting.mediaUrl} 
                          alt={selectedSighting.location}
                          className="w-full"
                        />
                      )}
                    </div>
                  )}
                  
                  {selectedSighting.videoUrl && (
                    <div className="rounded-lg overflow-hidden">
                      {selectedSighting.videoUrl.match(/\.(mp4|webm|mov)$/i) ? (
                        <video 
                          src={selectedSighting.videoUrl} 
                          controls 
                          muted
                          playsInline
                          className="w-full max-h-[300px]"
                        />
                      ) : selectedSighting.videoUrl.includes('youtube.com') || selectedSighting.videoUrl.includes('youtu.be') ? (
                        <div className="aspect-video">
                          <iframe
                            src={selectedSighting.videoUrl.replace('watch?v=', 'embed/').replace('youtu.be/', 'youtube.com/embed/')}
                            className="w-full h-full"
                            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        </div>
                      ) : selectedSighting.videoUrl.includes('vimeo.com') ? (
                        <div className="aspect-video">
                          <iframe
                            src={selectedSighting.videoUrl.replace('vimeo.com/', 'player.vimeo.com/video/')}
                            className="w-full h-full"
                            allow="fullscreen; picture-in-picture"
                            allowFullScreen
                          />
                        </div>
                      ) : (
                        <a 
                          href={selectedSighting.videoUrl} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="block p-4 text-center text-primary hover:underline"
                        >
                          View Video →
                        </a>
                      )}
                    </div>
                  )}
                  
                  {selectedSighting.description && (
                    <div>
                      <h4 className="text-sm font-medium mb-1">Description</h4>
                      <p className="text-sm text-muted-foreground">
                        {(() => {
                          // Extract just the first part of the description (before metadata)
                          const parts = selectedSighting.description.split(/\n\n|\nLocation:/i);
                          return parts[0].trim();
                        })()}
                      </p>
                    </div>
                  )}

                  <Comments 
                    sightingId={selectedSighting.id}
                    sightingEventId={selectedSighting.id}
                    onCommentPosted={handleCommentPosted}
                  />
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
