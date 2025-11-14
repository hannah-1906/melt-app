import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Link } from 'wouter';
import NewsArticleCard from '@/components/NewsArticleCard';
import NewsComments from '@/components/NewsComments';
import FollowButton from '@/components/FollowButton';
import ProfileDisplay from '@/components/ProfileDisplay';
import NewsArticleForm from '@/components/NewsArticleForm';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { RefreshCw, Plus } from 'lucide-react';
import { getKeysFromStorage, createNewsArticleEvent, publishToRelays, subscribeToContactList, subscribeToNewsArticles, subscribeToReports, DEFAULT_RELAYS, type NostrEvent } from '@/lib/nostr';
import { useToast } from '@/hooks/use-toast';
import { useNostrData } from '@/lib/useNostrData';
import { nostrStorage } from '@/lib/storage';
import * as nip19 from 'nostr-tools/nip19';
import { TIMEOUTS } from '@/lib/constants';

const ITEMS_PER_PAGE = 20;

// Filter news feed to only show articles from this specific npub
const ALLOWED_NEWS_NPUB = 'npub1mu49r6pe3p6hngvvcpfpdnh86vf8drewvplrnvdxsfw5u2xm2z8s8ppptx';

// Blocked event IDs that should not be displayed in the feed
const BLOCKED_EVENT_IDS = [
  'ad0e665638fa5fac89f9da4572b3bffbc84eeda6422fd1d91c1c3f42d0f45e59',
  '1a7e219c212017d73b259abd5852e4949418cbabd99b532a2d154012da3600af',
  'e609b7e9f8180050b60da8254f704b80ddcc1c45a0d1c8de2eae7cabcc5bc38a'
];

interface NewsArticle {
  id: string;
  url: string;
  comment?: string;
  pubkey: string;
  timestamp: number;
  tags?: string[];
}

interface LinkMetadata {
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
}

export default function Feed() {
  const [selectedNewsArticle, setSelectedNewsArticle] = useState<NewsArticle | null>(null);
  const [selectedArticleMetadata, setSelectedArticleMetadata] = useState<LinkMetadata | null>(null);
  const [isLoadingMetadata, setIsLoadingMetadata] = useState(false);
  const [showNewsArticleForm, setShowNewsArticleForm] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [reportCounts, setReportCounts] = useState<Record<string, number>>({});
  const [followingList, setFollowingList] = useState<string[]>([]);
  const [displayedCount, setDisplayedCount] = useState(ITEMS_PER_PAGE);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [newsArticles, setNewsArticles] = useState<NewsArticle[]>([]);
  const [isLoadingNews, setIsLoadingNews] = useState(true);
  const { toast } = useToast();
  
  const sentinelRef = useRef<HTMLDivElement>(null);
  
  const { refreshData } = useNostrData();

  useEffect(() => {
    const loadCachedData = async () => {
      try {
        console.log('[Feed] Loading cached news articles from IndexedDB...');
        const cachedArticles = await nostrStorage.getAllNewsArticles();
        
        console.log('[Feed] 📊 Cached articles loaded:', cachedArticles.length);
        
        if (cachedArticles.length > 0) {
          setNewsArticles(cachedArticles);
          setIsLoadingNews(false);
          console.log('[Feed] ✅ Loaded', cachedArticles.length, 'articles from cache');
        }
      } catch (error) {
        console.error('[Feed] Error loading cached articles:', error);
      }
    };
    
    loadCachedData();
  }, []);

  const sortedArticles = useMemo(() => {
    console.log('[Feed] News articles count:', newsArticles.length);

    // Decode allowed npub to hex format for filtering
    let allowedPubkeyHex: string;
    try {
      const decoded = nip19.decode(ALLOWED_NEWS_NPUB);
      allowedPubkeyHex = decoded.data as string;
      console.log('[Feed] Filtering articles from npub:', ALLOWED_NEWS_NPUB);
      console.log('[Feed] Converted to hex:', allowedPubkeyHex);
    } catch (e) {
      console.error('[Feed] Failed to decode allowed npub:', e);
      allowedPubkeyHex = '';
    }

    // Filter articles to only show content from the allowed npub and exclude blocked events
    const filteredArticles = newsArticles.filter(article => {
      // First check if event is blocked
      if (BLOCKED_EVENT_IDS.includes(article.id)) {
        console.log('[Feed] 🚫 Blocked event filtered out:', article.id);
        return false;
      }
      
      let articlePubkeyHex = article.pubkey;
      
      // Convert article pubkey to hex if it's in npub format
      if (article.pubkey.startsWith('npub')) {
        try {
          const decoded = nip19.decode(article.pubkey);
          articlePubkeyHex = decoded.data as string;
        } catch (e) {
          console.error('[Feed] Failed to decode article pubkey:', article.pubkey, e);
        }
      }
      
      const isAllowed = articlePubkeyHex === allowedPubkeyHex;
      if (isAllowed) {
        console.log('[Feed] ✅ Article from allowed npub:', article.id);
      }
      
      return isAllowed;
    });

    console.log('[Feed] Filtered articles:', filteredArticles.length, 'of', newsArticles.length);

    const scoredArticles = filteredArticles.map(article => {
      const isFollowed = followingList.includes(article.pubkey);
      
      const reports = reportCounts[article.id] || 0;
      const ageInHours = (Date.now() / 1000 - article.timestamp) / 3600;
      
      const followBoost = isFollowed ? 1000 : 0;
      const reportPenalty = reports * 50;
      const recencyScore = Math.max(0, 100 - ageInHours);
      
      const legitimacyScore = followBoost - reportPenalty + recencyScore;
      
      return { article, legitimacyScore, timestamp: article.timestamp };
    });
    
    return scoredArticles
      .sort((a, b) => {
        const scoreDiff = b.legitimacyScore - a.legitimacyScore;
        if (Math.abs(scoreDiff) > 50) {
          return scoreDiff;
        }
        return b.timestamp - a.timestamp;
      })
      .map(item => item.article);
  }, [newsArticles, followingList, reportCounts]);

  const displayedArticles = useMemo(() => {
    return sortedArticles.slice(0, displayedCount);
  }, [sortedArticles, displayedCount]);

  const loadMore = useCallback(() => {
    if (isLoadingMore || displayedCount >= sortedArticles.length) return;
    
    setIsLoadingMore(true);
    
    setTimeout(() => {
      setDisplayedCount(prev => Math.min(prev + ITEMS_PER_PAGE, sortedArticles.length));
      setIsLoadingMore(false);
    }, 300);
  }, [isLoadingMore, displayedCount, sortedArticles.length]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry.isIntersecting && !isLoadingMore && displayedCount < sortedArticles.length) {
          loadMore();
        }
      },
      {
        root: null,
        rootMargin: '100px',
        threshold: 0.1,
      }
    );

    observer.observe(sentinel);

    return () => {
      observer.disconnect();
    };
  }, [loadMore, displayedCount, sortedArticles.length, isLoadingMore]);

  useEffect(() => {
    if (sortedArticles.length < displayedCount) {
      setDisplayedCount(Math.max(ITEMS_PER_PAGE, sortedArticles.length));
    }
  }, [sortedArticles.length, displayedCount]);

  useEffect(() => {
    console.log('[Feed] Subscribing to news articles...');
    setIsLoadingNews(true);

    const loadingTimeout = setTimeout(() => {
      console.warn(`[Feed] ⚠️ News articles loading timeout after ${TIMEOUTS.FEED_LOADING / 1000}s`);
      setIsLoadingNews(false);
    }, TIMEOUTS.FEED_LOADING);

    const seenArticleIds = new Set<string>();
    let eventCount = 0;

    const unsubscribe = subscribeToNewsArticles(
      DEFAULT_RELAYS,
      (event: NostrEvent) => {
        eventCount++;
        
        if (seenArticleIds.has(event.id)) return;
        seenArticleIds.add(event.id);

        const urlTag = event.tags.find(tag => tag[0] === 'url');
        if (!urlTag || !urlTag[1]) return;

        let comment: string | undefined;
        const content = event.content;
        if (content && content !== urlTag[1] && !content.endsWith(urlTag[1])) {
          comment = content;
        } else if (content && content.includes('\n\n')) {
          const parts = content.split('\n\n');
          if (parts[0]) comment = parts[0];
        }

        const tags = event.tags
          .filter(tag => tag[0] === 't' && tag[1])
          .map(tag => tag[1]);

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
          
          nostrStorage.saveNewsArticle(article).catch(err => 
            console.error('[Feed] Failed to cache article:', err)
          );
          
          return [...prev, article];
        });
      },
      () => {
        console.log('[Feed] ✅ End of stored news articles');
        clearTimeout(loadingTimeout);
        setIsLoadingNews(false);
      }
    );

    return () => {
      clearTimeout(loadingTimeout);
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const reportsByEventId = new Map<string, Set<string>>();

    const unsubscribe = subscribeToReports(
      DEFAULT_RELAYS,
      (event: NostrEvent) => {
        const reportedEventTag = event.tags.find(tag => tag[0] === 'e');
        if (!reportedEventTag || !reportedEventTag[1]) return;

        const reportedEventId = reportedEventTag[1];
        const reporterPubkey = event.pubkey;

        if (!reportsByEventId.has(reportedEventId)) {
          reportsByEventId.set(reportedEventId, new Set());
        }
        reportsByEventId.get(reportedEventId)!.add(reporterPubkey);

        const counts: Record<string, number> = {};
        reportsByEventId.forEach((reporters, eventId) => {
          counts[eventId] = reporters.size;
        });
        setReportCounts(counts);
      }
    );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const loadFollowingList = async () => {
      const userKeys = getKeysFromStorage();
      if (!userKeys) return;

      const getUserHex = (pubkey: string): string => {
        try {
          if (pubkey.startsWith('npub')) {
            const decoded = nip19.decode(pubkey);
            return decoded.data as string;
          }
          return pubkey;
        } catch (e) {
          return pubkey;
        }
      };

      const userHex = getUserHex(userKeys.publicKey);
      
      const cached = await nostrStorage.getContactList(userHex);
      if (cached) {
        setFollowingList(cached);
      }

      const unsubscribe = subscribeToContactList(
        DEFAULT_RELAYS,
        userHex,
        async (event) => {
          const following = event.tags
            .filter(tag => tag[0] === 'p')
            .map(tag => tag[1]);
          
          setFollowingList(following);
          await nostrStorage.saveContactList(userHex, following);
        }
      );

      return unsubscribe;
    };

    loadFollowingList();
  }, []);

  const handleOpenPostDialog = () => {
    const userKeys = getKeysFromStorage();
    if (!userKeys) {
      toast({
        title: 'Identity required',
        description: 'Before you can post, you must set up your profile in the Profile section first.',
        variant: 'destructive',
      });
      return;
    }
    setShowNewsArticleForm(true);
  };

  const handlePostNewsArticle = async (data: { url: string; comment?: string; }) => {
    const userKeys = getKeysFromStorage();
    if (!userKeys) {
      throw new Error('No NOSTR keys found. Please set up your identity first.');
    }

    setIsPosting(true);

    try {
      const event = createNewsArticleEvent(
        userKeys.privateKey,
        data.url,
        data.comment
      );

      await publishToRelays(event, DEFAULT_RELAYS);

      setShowNewsArticleForm(false);
      
      toast({
        title: 'News article posted!',
        description: 'Your news article has been published to NOSTR relays.',
      });
      
      const newArticle: NewsArticle = {
        id: event.id,
        url: data.url,
        comment: data.comment,
        pubkey: event.pubkey,
        timestamp: event.created_at,
      };
      setNewsArticles(prev => [newArticle, ...prev]);
      
      await nostrStorage.saveNewsArticle(newArticle);
    } catch (error) {
      console.error('[Feed] Error posting news article:', error);
      toast({
        title: 'Failed to post news article',
        description: error instanceof Error ? error.message : 'Unknown error occurred',
        variant: 'destructive',
      });
      throw error;
    } finally {
      setIsPosting(false);
    }
  };

  const hasMore = displayedCount < sortedArticles.length;

  // Fetch metadata when a news article is selected
  useEffect(() => {
    if (!selectedNewsArticle) {
      setSelectedArticleMetadata(null);
      return;
    }

    const fetchMetadata = async () => {
      setIsLoadingMetadata(true);
      
      try {
        const apiUrl = `https://api.microlink.io?url=${encodeURIComponent(selectedNewsArticle.url)}`;
        const response = await fetch(apiUrl);
        
        if (!response.ok) {
          throw new Error('Failed to fetch metadata');
        }
        
        const data = await response.json();
        
        if (data.status === 'success' && data.data) {
          setSelectedArticleMetadata({
            title: data.data.title,
            description: data.data.description,
            image: data.data.image?.url,
            siteName: data.data.publisher,
          });
        }
      } catch (error) {
        console.error('Error fetching link metadata:', error);
        setSelectedArticleMetadata(null);
      } finally {
        setIsLoadingMetadata(false);
      }
    };

    fetchMetadata();
  }, [selectedNewsArticle]);

  if (isLoadingNews && newsArticles.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-muted-foreground">Loading news articles...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full">
      <div className="max-w-2xl mx-auto border-x min-h-screen">
        <div className="sticky top-0 bg-background/95 backdrop-blur z-10 border-b">
          <div className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h1 className="text-xl font-bold">News Feed</h1>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={refreshData}
                  disabled={isLoadingNews}
                >
                  <RefreshCw className={`h-4 w-4 ${isLoadingNews ? 'animate-spin' : ''}`} />
                </Button>
                <Button
                  onClick={handleOpenPostDialog}
                  size="sm"
                  className="gap-2"
                >
                  <Plus className="h-4 w-4" />
                  <span>Post</span>
                </Button>
              </div>
            </div>
          </div>
        </div>

        {sortedArticles.length === 0 ? (
          <div className="text-center py-16 px-4">
            <div className="text-6xl mb-4">📰</div>
            <h2 className="text-xl font-semibold mb-2">No news articles yet</h2>
            <p className="text-muted-foreground mb-6">
              Be the first to share a news article!
            </p>
            <Button onClick={handleOpenPostDialog} size="lg" className="gap-2">
              <Plus className="h-5 w-5" />
              Share News Article
            </Button>
          </div>
        ) : (
          <div>
            {displayedArticles.map((article) => (
              <NewsArticleCard
                key={article.id}
                article={article}
                onClick={() => setSelectedNewsArticle(article)}
              />
            ))}
            
            <div ref={sentinelRef} className="h-1" />
            
            {isLoadingMore && (
              <div className="flex items-center justify-center py-8">
                <div className="text-center space-y-2">
                  <div className="w-6 h-6 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
                  <p className="text-sm text-muted-foreground">Loading more...</p>
                </div>
              </div>
            )}
            
            {!hasMore && sortedArticles.length > ITEMS_PER_PAGE && (
              <div className="text-center py-8 text-sm text-muted-foreground">
                You've reached the end of the feed
              </div>
            )}
          </div>
        )}
      </div>

      <Dialog open={showNewsArticleForm} onOpenChange={setShowNewsArticleForm}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-md max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader className="flex-shrink-0">
            <DialogTitle>Share News Article</DialogTitle>
            <DialogDescription>
              Post a link to a news article with the community
            </DialogDescription>
          </DialogHeader>
          <div className="overflow-y-auto flex-1 px-1">
            <NewsArticleForm
              onSubmit={handlePostNewsArticle}
              onCancel={() => setShowNewsArticleForm(false)}
            />
          </div>
        </DialogContent>
      </Dialog>

      <Sheet open={!!selectedNewsArticle} onOpenChange={(open) => !open && setSelectedNewsArticle(null)}>
        <SheetContent 
          side="bottom" 
          className="h-[90vh] flex flex-col p-0 max-w-2xl mx-auto"
        >
          {selectedNewsArticle && (
            <>
              <div className="flex-shrink-0 border-b px-6 py-4">
                <SheetHeader>
                  <SheetTitle>
                    {isLoadingMetadata ? (
                      'Loading...'
                    ) : selectedArticleMetadata?.title ? (
                      selectedArticleMetadata.title
                    ) : (
                      'News Article'
                    )}
                  </SheetTitle>
                  <SheetDescription>
                    Posted on {new Date(selectedNewsArticle.timestamp * 1000).toLocaleString()}
                  </SheetDescription>
                </SheetHeader>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-4">
                <div className="space-y-6 pb-20">
                  {/* Article Image */}
                  {!isLoadingMetadata && selectedArticleMetadata?.image && (
                    <div className="w-full rounded-lg overflow-hidden">
                      <img
                        src={selectedArticleMetadata.image}
                        alt={selectedArticleMetadata.title || 'Article preview'}
                        className="w-full h-auto object-cover max-h-[400px]"
                      />
                    </div>
                  )}

                  {selectedNewsArticle.pubkey && (
                    <div className="bg-muted/50 p-3 rounded-lg">
                      <div className="flex items-center justify-between mb-2">
                        <div className="text-xs font-medium text-muted-foreground">Posted by</div>
                        <FollowButton 
                          targetPubkey={selectedNewsArticle.pubkey}
                          size="sm"
                        />
                      </div>
                      <Link 
                        href={`/user/${selectedNewsArticle.pubkey.startsWith('npub') ? selectedNewsArticle.pubkey : nip19.npubEncode(selectedNewsArticle.pubkey)}`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="hover:opacity-80 transition-opacity cursor-pointer">
                          <ProfileDisplay 
                            pubkey={selectedNewsArticle.pubkey} 
                            size="md"
                            showFullPubkey={true}
                          />
                        </div>
                      </Link>
                    </div>
                  )}
                  
                  <div>
                    <h4 className="text-sm font-medium mb-2">Article</h4>
                    <a
                      href={selectedNewsArticle.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-primary hover:underline break-all"
                    >
                      {selectedNewsArticle.url}
                    </a>
                  </div>
                  
                  {selectedNewsArticle.comment && (
                    <div>
                      <h4 className="text-sm font-medium mb-1">Comment</h4>
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap">{selectedNewsArticle.comment}</p>
                    </div>
                  )}
                  
                  {/* Comments Section */}
                  <div className="border-t pt-6">
                    <h4 className="text-lg font-semibold mb-4">Discussion</h4>
                    <NewsComments 
                      articleEventId={selectedNewsArticle.id}
                      articleAuthor={selectedNewsArticle.pubkey}
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
