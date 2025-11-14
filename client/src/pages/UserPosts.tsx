import { useRoute, Link } from 'wouter';
import { useState, useEffect } from 'react';
import { ArrowLeft, Shield } from 'lucide-react';
import SightingCard from '@/components/SightingCard';
import GenericPostCard from '@/components/GenericPostCard';
import NewsArticleCard from '@/components/NewsArticleCard';
import Comments from '@/components/Comments';
import VoteButtons from '@/components/VoteButtons';
import FollowButton from '@/components/FollowButton';
import ProfileDisplay, { ProfileAvatar } from '@/components/ProfileDisplay';
import { useNostrProfile, getDisplayName } from '@/lib/useNostrProfile';
import ModeratedText from '@/components/ModeratedText';
import { type TextModerationResult } from '@/lib/textModeration';
import NSFWImage from '@/components/NSFWImage';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { Sighting } from '@shared/schema';
import { useNostrData } from '@/lib/useNostrData';
import { subscribeToContactList, DEFAULT_RELAYS, type NostrEvent, getKeysFromStorage } from '@/lib/nostr';
import { nostrStorage } from '@/lib/storage';
import { SimplePool } from 'nostr-tools/pool';
import * as nip19 from 'nostr-tools/nip19';

interface GenericPost {
  id: string;
  content: string;
  pubkey: string;
  timestamp: number;
  location?: string;
  mediaUrl?: string;
  tags?: string[];
  type: 'post';
}

interface NewsArticle {
  id: string;
  url: string;
  comment?: string;
  pubkey: string;
  timestamp: number;
  tags?: string[];
  type: 'news';
}

type UserPost = Sighting | GenericPost | NewsArticle;

export default function UserPosts() {
  const [, params] = useRoute('/user/:pubkey');
  const [selectedItem, setSelectedItem] = useState<UserPost | null>(null);
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});
  const [voteCounts, setVoteCounts] = useState<Record<string, { upvotes: number; downvotes: number }>>({});
  const [followingList, setFollowingList] = useState<string[]>([]);
  const [followersList, setFollowersList] = useState<string[]>([]);
  const [genericPosts, setGenericPosts] = useState<GenericPost[]>([]);
  const [newsArticles, setNewsArticles] = useState<NewsArticle[]>([]);
  const [isLoadingPosts, setIsLoadingPosts] = useState(true);
  const [shouldHideProfile, setShouldHideProfile] = useState(false); // Track if profile should be hidden
  const [isOwnProfile, setIsOwnProfile] = useState(false); // Track if this is the current user's profile
  const pubkey = params?.pubkey || '';
  
  const { sightings: allSightings, getSightingsByAuthor, isLoading, refreshSightings, getCommentsForSighting, getReactionsForSighting } = useNostrData();

  // Decode npub to hex if needed
  let hexPubkey = pubkey;
  let npubKey = pubkey;
  
  try {
    if (pubkey.startsWith('npub')) {
      const decoded = nip19.decode(pubkey);
      if (decoded.type === 'npub') {
        hexPubkey = decoded.data as string;
      }
      npubKey = pubkey;
    } else {
      npubKey = nip19.npubEncode(pubkey);
      hexPubkey = pubkey;
    }
  } catch (e) {
    console.error('[UserPosts] Error decoding pubkey:', e);
  }

  const sightings = getSightingsByAuthor(hexPubkey);
  
  // Get profile information for this user
  const profile = useNostrProfile(pubkey);
  const { name: displayName } = getDisplayName(pubkey, profile);

  // Check if this is the current user's own profile
  useEffect(() => {
    const currentUserKeys = getKeysFromStorage();
    if (!currentUserKeys) {
      setIsOwnProfile(false);
      return;
    }

    // Compare pubkeys (handle both hex and npub formats)
    let currentUserHexPubkey = currentUserKeys.publicKey;
    try {
      if (currentUserKeys.publicKey.startsWith('npub')) {
        const decoded = nip19.decode(currentUserKeys.publicKey);
        if (decoded.type === 'npub') {
          currentUserHexPubkey = decoded.data as string;
        }
      }
    } catch (e) {
      console.error('[UserPosts] Error decoding current user pubkey:', e);
    }

    setIsOwnProfile(currentUserHexPubkey === hexPubkey);
  }, [hexPubkey]);
  
  // Moderation handlers
  const handleBioModeration = (result: TextModerationResult) => {
    // Don't hide if this is the current user's own profile
    if (isOwnProfile) {
      console.log('[UserPosts] Not hiding own profile despite harmful bio content');
      return;
    }
    
    if (result.severity === 'block') {
      setShouldHideProfile(true);
      console.log('[UserPosts] Hiding profile due to harmful bio content');
    }
  };

  const handleBannerNSFW = (severity: 'none' | 'blur' | 'hide') => {
    // Don't hide if this is the current user's own profile
    if (isOwnProfile) {
      console.log('[UserPosts] Not hiding own profile despite NSFW banner');
      return;
    }
    
    if (severity === 'hide') {
      setShouldHideProfile(true);
      console.log('[UserPosts] Hiding profile due to NSFW banner');
    }
  };

  const handlePictureNSFW = (severity: 'none' | 'blur' | 'hide') => {
    // Don't hide if this is the current user's own profile
    if (isOwnProfile) {
      console.log('[UserPosts] Not hiding own profile despite NSFW profile picture');
      return;
    }
    
    if (severity === 'hide') {
      setShouldHideProfile(true);
      console.log('[UserPosts] Hiding profile due to NSFW profile picture');
    }
  };

  // Subscribe to user's generic posts and news articles
  useEffect(() => {
    console.log('[UserPosts] Subscribing to user posts and news...');
    setIsLoadingPosts(true);

    const pool = new SimplePool();
    const seenIds = new Set<string>();

    // Subscribe to both post types
    const filters = [
      {
        kinds: [1],
        authors: [hexPubkey],
        '#t': ['melt-app-post', 'melt-app-news'],
        limit: 500,
      },
    ];

    const sub = pool.subscribeMany(
      DEFAULT_RELAYS,
      filters as any,
      {
        onevent(event: NostrEvent) {
          if (seenIds.has(event.id)) return;
          seenIds.add(event.id);

          const tags = event.tags.map(t => t[0] === 't' && t[1]).filter(Boolean);
          
          if (tags.includes('melt-app-post')) {
            // Generic post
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
              if (urlMatch) {
                mediaUrl = urlMatch[1];
              }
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

            // Extract tags from event
            const eventTags = event.tags
              .filter(tag => tag[0] === 't' && tag[1])
              .map(tag => tag[1]);

            const post: GenericPost = {
              id: event.id,
              content,
              pubkey: event.pubkey,
              timestamp: event.created_at,
              location: locationTag?.[1],
              mediaUrl,
              tags: eventTags.length > 0 ? eventTags : undefined,
              type: 'post',
            };

            setGenericPosts(prev => {
              const exists = prev.some(p => p.id === event.id);
              if (exists) return prev;
              return [...prev, post];
            });
          } else if (tags.includes('melt-app-news')) {
            // News article
            const urlTag = event.tags.find(tag => tag[0] === 'url');
            if (!urlTag || !urlTag[1]) return;

            let comment: string | undefined;
            const content = event.content;
            if (content && content !== urlTag[1] && !content.endsWith(urlTag[1])) {
              comment = content;
            } else if (content && content.includes('\n\n')) {
              const parts = content.split('\n\n');
              if (parts[0]) {
                comment = parts[0];
              }
            }

            // Extract tags from event
            const eventTags = event.tags
              .filter(tag => tag[0] === 't' && tag[1])
              .map(tag => tag[1]);

            const article: NewsArticle = {
              id: event.id,
              url: urlTag[1],
              comment,
              pubkey: event.pubkey,
              timestamp: event.created_at,
              tags: eventTags.length > 0 ? eventTags : undefined,
              type: 'news',
            };

            setNewsArticles(prev => {
              const exists = prev.some(a => a.id === event.id);
              if (exists) return prev;
              return [...prev, article];
            });
          }
        },
        oneose() {
          console.log('[UserPosts] End of stored posts');
          setIsLoadingPosts(false);
        },
      }
    );

    return () => {
      sub.close();
    };
  }, [hexPubkey]);

  // Combine all post types
  const allPosts: UserPost[] = [
    ...sightings,
    ...genericPosts,
    ...newsArticles,
  ].sort((a, b) => b.timestamp - a.timestamp);

  // Fetch comment counts and vote counts
  useEffect(() => {
    const fetchCounts = async () => {
      const comments: Record<string, number> = {};
      const votes: Record<string, { upvotes: number; downvotes: number }> = {};
      
      for (const post of allPosts) {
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

    if (allPosts.length > 0) {
      fetchCounts();
    }
  }, [allPosts.length, getCommentsForSighting, getReactionsForSighting]);

  // Load following list
  useEffect(() => {
    const loadFollowing = async () => {
      const cached = await nostrStorage.getContactList(hexPubkey);
      if (cached) {
        setFollowingList(cached);
      }

      const unsubscribe = subscribeToContactList(
        DEFAULT_RELAYS,
        hexPubkey,
        async (event) => {
          const following = event.tags
            .filter(tag => tag[0] === 'p')
            .map(tag => tag[1]);
          
          setFollowingList(following);
          await nostrStorage.saveContactList(hexPubkey, following);
        }
      );

      return unsubscribe;
    };

    loadFollowing();
  }, [hexPubkey]);

  // Calculate followers
  useEffect(() => {
    const calculateFollowers = async () => {
      let followers: string[] = [];
      
      const uniquePubkeys = new Set(
        allSightings
          .map(s => s.pubkey)
          .filter((pk): pk is string => !!pk)
      );
      
      for (const pk of uniquePubkeys) {
        const contactList = await nostrStorage.getContactList(pk);
        if (contactList && contactList.includes(hexPubkey)) {
          followers.push(pk);
        }
      }
      
      setFollowersList(followers);
    };

    calculateFollowers();
  }, [hexPubkey, allSightings]);

  const handleCommentPosted = async () => {
    await refreshSightings();
    
    if (selectedItem) {
      const comments = await getCommentsForSighting(selectedItem.id);
      setCommentCounts(prev => ({
        ...prev,
        [selectedItem.id]: comments.length
      }));
    }
  };

  if (isLoading || isLoadingPosts) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-muted-foreground">Loading posts from NOSTR...</p>
        </div>
      </div>
    );
  }

  const renderPost = (post: UserPost) => {
    if ('latitude' in post) {
      // Sighting
      return (
        <SightingCard
          key={post.id}
          sighting={post}
          onClick={() => setSelectedItem(post)}
          commentCount={commentCounts[post.id] || 0}
          upvotes={voteCounts[post.id]?.upvotes || 0}
          downvotes={voteCounts[post.id]?.downvotes || 0}
        />
      );
    } else if ('url' in post) {
      // News article
      return (
        <NewsArticleCard
          key={post.id}
          article={post}
          onClick={() => setSelectedItem(post)}
          commentCount={commentCounts[post.id] || 0}
          upvotes={voteCounts[post.id]?.upvotes || 0}
          downvotes={voteCounts[post.id]?.downvotes || 0}
        />
      );
    } else {
      // Generic post
      return (
        <GenericPostCard
          key={post.id}
          post={post}
          onClick={() => setSelectedItem(post)}
          commentCount={commentCounts[post.id] || 0}
          upvotes={voteCounts[post.id]?.upvotes || 0}
          downvotes={voteCounts[post.id]?.downvotes || 0}
        />
      );
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      {/* Twitter-style max-width container */}
      <div className="max-w-2xl mx-auto border-x min-h-screen">
        {/* Header - Sticky */}
        <div className="sticky top-0 bg-background/95 backdrop-blur z-10 border-b">
          <div className="p-4">
            <div className="flex items-center gap-4">
              <Link href="/feed">
                <Button variant="ghost" size="sm">
                  <ArrowLeft className="h-4 w-4" />
                </Button>
              </Link>
              <div className="flex-1 min-w-0">
                <h1 className="text-xl font-bold">Profile</h1>
              </div>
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
          {profile?.banner ? (
            <div className="h-40 relative overflow-hidden">
              <NSFWImage
                src={profile.banner}
                alt="Profile banner"
                className="w-full h-full object-cover"
                onNSFWDetected={handleBannerNSFW}
              />
            </div>
          ) : (
            <div className="h-40 bg-gradient-to-br from-primary/30 via-primary/20 to-primary/10 relative">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_120%,rgba(120,119,198,0.3),rgba(255,255,255,0))]" />
            </div>
          )}
          
          <div className="px-4 pb-6">
            {/* Avatar & Follow Button Row */}
            <div className="flex items-end justify-between -mt-16 mb-4">
              <div className="w-32 h-32 rounded-full bg-background border-4 border-background shadow-xl overflow-hidden">
                {profile?.picture ? (
                  <NSFWImage
                    src={profile.picture}
                    alt={profile.name || 'Profile picture'}
                    className="w-full h-full object-cover"
                    onNSFWDetected={handlePictureNSFW}
                  />
                ) : (
                  <ProfileAvatar pubkey={pubkey} size="lg" className="w-full h-full" clickable={false} />
                )}
              </div>
              
              <div className="mb-2">
                <FollowButton targetPubkey={pubkey} showText={true} />
              </div>
            </div>

            {/* User Info */}
            <div className="space-y-3 mb-5">
              <div>
                <h2 className="text-2xl font-bold break-all">
                  {displayName}
                </h2>
                {profile?.about && (
                  <div className="text-sm text-muted-foreground mt-2">
                    <ModeratedText
                      content={profile.about}
                      className="whitespace-pre-wrap"
                      useML={true}
                      onModerationComplete={handleBioModeration}
                    />
                  </div>
                )}
                <p className="text-xs font-mono text-muted-foreground break-all mt-1" title={npubKey}>
                  {npubKey}
                </p>
              </div>
            </div>

            {/* Stats */}
            <div className="flex gap-6 text-sm border-t pt-4">
              <div>
                <span className="font-bold text-base">{allPosts.length}</span>
                <span className="text-muted-foreground ml-1.5">Posts</span>
              </div>
              <div>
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
            {allPosts.length === 0 ? (
              <div className="text-center py-16 px-4">
                <div className="text-6xl mb-4">📍</div>
                <h2 className="text-xl font-semibold mb-2">No posts yet</h2>
                <p className="text-muted-foreground">
                  This user hasn't posted anything.
                </p>
              </div>
            ) : (
              <div>
                {allPosts.map(renderPost)}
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
                  This user hasn't followed anyone yet
                </p>
              </div>
            ) : (
              <div>
                {followingList.map((pk) => {
                  const npub = pk.startsWith('npub') ? pk : nip19.npubEncode(pk);
                  return (
                    <div key={pk} className="border-b p-4 flex items-center justify-between hover:bg-accent/5">
                      <ProfileDisplay pubkey={npub} size="md" clickable={true} />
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
                  This user doesn't have any followers yet
                </p>
              </div>
            ) : (
              <div>
                {followersList.map((pk) => {
                  const npub = pk.startsWith('npub') ? pk : nip19.npubEncode(pk);
                  return (
                    <div key={pk} className="border-b p-4 flex items-center justify-between hover:bg-accent/5">
                      <ProfileDisplay pubkey={npub} size="md" clickable={true} />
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

      {/* Detail Sheet - handles all post types */}
      <Sheet open={!!selectedItem} onOpenChange={(open) => !open && setSelectedItem(null)}>
        <SheetContent 
          side="bottom" 
          className="h-[90vh] flex flex-col p-0"
        >
          {selectedItem && (
            <>
              <div className="flex-shrink-0 border-b px-6 py-4">
                <SheetHeader>
                  <SheetTitle>
                    {'latitude' in selectedItem ? selectedItem.location : 'url' in selectedItem ? 'News Article' : 'Post'}
                  </SheetTitle>
                  <SheetDescription className="space-y-1">
                    {'spottingTime' in selectedItem && selectedItem.spottingTime && (
                      <div>
                        Spotted on {new Date(selectedItem.spottingTime * 1000).toLocaleString('en-US', { 
                          month: 'short', 
                          day: 'numeric', 
                          year: 'numeric', 
                          hour: 'numeric', 
                          minute: '2-digit' 
                        })}
                      </div>
                    )}
                    <div className="text-xs">
                      Posted {new Date(selectedItem.timestamp * 1000).toLocaleString('en-US', { 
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
                    sightingId={selectedItem.id}
                    sightingEventId={selectedItem.id}
                    sightingAuthor={selectedItem.pubkey}
                  />

                  {selectedItem.pubkey && (
                    <div className="bg-muted/50 p-3 rounded-lg">
                      <div className="flex items-center justify-between mb-2">
                        <div className="text-xs font-medium text-muted-foreground">Posted by</div>
                        <FollowButton 
                          targetPubkey={selectedItem.pubkey}
                          size="sm"
                        />
                      </div>
                      <Link 
                        href={`/user/${selectedItem.pubkey.startsWith('npub') ? selectedItem.pubkey : nip19.npubEncode(selectedItem.pubkey)}`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="hover:opacity-80 transition-opacity cursor-pointer">
                          <ProfileDisplay 
                            pubkey={selectedItem.pubkey} 
                            size="md"
                            showFullPubkey={true}
                          />
                        </div>
                      </Link>
                    </div>
                  )}
                  
                  {'latitude' in selectedItem && selectedItem.mediaUrl && (
                    <div className="rounded-lg overflow-hidden">
                      {selectedItem.mediaUrl.match(/\.(mp4|webm|mov)$/i) ? (
                        <video 
                          src={selectedItem.mediaUrl} 
                          controls 
                          className="w-full max-h-64"
                        />
                      ) : (
                        <img 
                          src={selectedItem.mediaUrl} 
                          alt={selectedItem.location}
                          className="w-full max-h-64 object-cover"
                        />
                      )}
                    </div>
                  )}

                  {'content' in selectedItem && selectedItem.content && (
                    <div>
                      <h4 className="text-sm font-medium mb-1">Content</h4>
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap">{selectedItem.content}</p>
                    </div>
                  )}

                  {'url' in selectedItem && (
                    <div>
                      <h4 className="text-sm font-medium mb-2">Article</h4>
                      <a
                        href={selectedItem.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-primary hover:underline break-all"
                      >
                        {selectedItem.url}
                      </a>
                      {selectedItem.comment && (
                        <div className="mt-3">
                          <h4 className="text-sm font-medium mb-1">Comment</h4>
                          <p className="text-sm text-muted-foreground whitespace-pre-wrap">{selectedItem.comment}</p>
                        </div>
                      )}
                    </div>
                  )}
                  
                  {'latitude' in selectedItem && selectedItem.description && (
                    <div>
                      <h4 className="text-sm font-medium mb-1">Description</h4>
                      <p className="text-sm text-muted-foreground">{selectedItem.description}</p>
                    </div>
                  )}

                  <Comments 
                    sightingId={selectedItem.id}
                    sightingEventId={selectedItem.id}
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
