import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Plus, Info } from 'lucide-react';
import { Link } from 'wouter';
import MapView, { type MapViewRef } from '@/components/MapView';
import FilterControls, { type FilterOptions } from '@/components/FilterControls';
import QuickTimeFilter, { type TimeFilterOption } from '@/components/QuickTimeFilter';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import SightingCard from '@/components/SightingCard';
import ProfileDisplay from '@/components/ProfileDisplay';
import SightingLocationMap from '@/components/SightingLocationMap';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useToast } from '@/hooks/use-toast';
import type { Sighting, UserKeys } from '@shared/schema';
import { getKeysFromStorage } from '@/lib/nostr';
import { useNostrData } from '@/lib/useNostrData';
import { getMuteList } from '@/lib/muteLists';
import * as nip19 from 'nostr-tools/nip19';

export default function Home() {
  const [selectedItem, setSelectedItem] = useState<Sighting | null>(null);
  const [userKeys, setUserKeys] = useState<UserKeys | null>(null);
  const [filters, setFilters] = useState<FilterOptions>({});
  const [timeFilter, setTimeFilter] = useState<TimeFilterOption>(null);
  const [showNpubTooltip, setShowNpubTooltip] = useState(false);
  const [mutedPubkeys, setMutedPubkeys] = useState<string[]>([]);
  const [displayedCount, setDisplayedCount] = useState(12);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [viewMode, setViewMode] = useState<'encounters' | 'detention'>('encounters');
  const [showEyesUpDialog, setShowEyesUpDialog] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapViewRef>(null);
  const { toast } = useToast();

  const { encounters, detentionCenters, isLoading } = useNostrData();

  const currentData = viewMode === 'encounters' ? encounters : detentionCenters;

  useEffect(() => {
    const keys = getKeysFromStorage();
    setUserKeys(keys);
  }, []);

  useEffect(() => {
    const loadMuteList = async () => {
      try {
        const muteList = await getMuteList();
        setMutedPubkeys(muteList);
      } catch (error) {
        console.error('[Home] Failed to load mute list:', error);
      }
    };
    loadMuteList();
  }, []);

  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 3959;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = 
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  // First, create a base dataset that excludes 0 detainees (this is our reference point)
  const dataBeforeUserFilters = currentData.filter(item => {
    // TEMPORARY: Only show posts from specific npub
    const allowedNpub = 'npub1mu49r6pe3p6hngvvcpfpdnh86vf8drewvplrnvdxsfw5u2xm2z8s8ppptx';
    let allowedPubkeyHex: string;
    try {
      const decoded = nip19.decode(allowedNpub);
      allowedPubkeyHex = decoded.data as string;
    } catch (e) {
      allowedPubkeyHex = '';
    }
    
    let itemPubkeyHex = item.pubkey;
    if (item.pubkey.startsWith('npub')) {
      try {
        const decoded = nip19.decode(item.pubkey);
        itemPubkeyHex = decoded.data as string;
      } catch (e) {
      }
    }
    
    if (itemPubkeyHex !== allowedPubkeyHex) {
      return false;
    }

    // Filter out detention centers with 0 detainees (not counted as "filtered")
    if (viewMode === 'detention' && item.numberOfDetainees === 0) {
      return false;
    }
    
    return true;
  });

  // Then apply user filters (time, location, muted accounts)
  const filteredItems = dataBeforeUserFilters.filter(item => {
    let itemPubkeyHex = item.pubkey;
    if (mutedPubkeys.length > 0) {
      if (item.pubkey.startsWith('npub')) {
        try {
          const decoded = nip19.decode(item.pubkey);
          itemPubkeyHex = decoded.data as string;
        } catch (e) {
        }
      }
      
      if (mutedPubkeys.includes(itemPubkeyHex)) {
        console.log('[Home] Filtering out muted account:', itemPubkeyHex.slice(0, 8));
        return false;
      }
    }
    
    if (timeFilter) {
      const now = Date.now();
      const itemTime = (item.spottingTime || item.timestamp) * 1000;
      
      let cutoffTime: number;
      switch (timeFilter) {
        case '24h':
          cutoffTime = now - (24 * 60 * 60 * 1000);
          break;
        case '3d':
          cutoffTime = now - (3 * 24 * 60 * 60 * 1000);
          break;
        case '1w':
          cutoffTime = now - (7 * 24 * 60 * 60 * 1000);
          break;
        case '2w':
          cutoffTime = now - (14 * 24 * 60 * 60 * 1000);
          break;
        default:
          cutoffTime = 0;
      }
      
      if (itemTime < cutoffTime) return false;
    }
    
    if (filters.locationLat && filters.locationLng && filters.radiusMiles) {
      const distance = calculateDistance(
        filters.locationLat,
        filters.locationLng,
        item.latitude,
        item.longitude
      );
      if (distance > filters.radiusMiles) return false;
    }
    
    return true;
  });

  const handleMapClick = (lat: number, lng: number) => {
    // Inform users to use Eyes Up App for posting encounters
    setShowEyesUpDialog(true);
  };

  const handleItemClick = (item: Sighting) => {
    setSelectedItem(item);
  };



  const sortedItems = useMemo(() => {
    return [...filteredItems].sort((a, b) => {
      // Sort by spottingTime if available, otherwise fall back to timestamp
      const aTime = a.spottingTime || a.timestamp;
      const bTime = b.spottingTime || b.timestamp;
      return bTime - aTime;
    });
  }, [filteredItems]);

  const displayedItems = useMemo(() => {
    return sortedItems.slice(0, displayedCount);
  }, [sortedItems, displayedCount]);

  const loadMore = useCallback(() => {
    if (isLoadingMore || displayedCount >= sortedItems.length) return;
    
    setIsLoadingMore(true);
    
    setTimeout(() => {
      setDisplayedCount(prev => Math.min(prev + 12, sortedItems.length));
      setIsLoadingMore(false);
    }, 300);
  }, [isLoadingMore, displayedCount, sortedItems.length]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry.isIntersecting && !isLoadingMore && displayedCount < sortedItems.length) {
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
  }, [loadMore, displayedCount, sortedItems.length, isLoadingMore]);

  useEffect(() => {
    if (sortedItems.length < displayedCount) {
      setDisplayedCount(Math.max(12, sortedItems.length));
    }
  }, [sortedItems.length, displayedCount]);

  // Reset map view when switching between encounters and detention centers
  useEffect(() => {
    if (mapRef.current) {
      mapRef.current.resetView();
    }
    // Clear time filter when switching to detention view
    if (viewMode === 'detention' && timeFilter) {
      setTimeFilter(null);
    }
  }, [viewMode]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-muted-foreground">Loading from NOSTR...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-7xl mx-auto p-2 md:p-6 pb-20 md:pb-6 space-y-3 md:space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl md:text-2xl font-bold">ICE {viewMode === 'encounters' ? 'Encounters' : 'Detention Centers'} Map</h1>
            <p className="text-xs md:text-sm text-muted-foreground">
              {filteredItems.length} {viewMode === 'encounters' ? 'encounter' : 'detention center'}{filteredItems.length !== 1 ? 's' : ''} on the map
              {dataBeforeUserFilters.length !== filteredItems.length && (
                <span className="text-yellow-600 dark:text-yellow-400">
                  {' '}({dataBeforeUserFilters.length - filteredItems.length} filtered out by {mutedPubkeys.length > 0 ? 'muted accounts or ' : ''}active filters)
                </span>
              )}
            </p>
          </div>
          {viewMode === 'encounters' && (
            <Button
              size="sm"
              onClick={() => setShowEyesUpDialog(true)}
              className="gap-2"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline text-base font-medium">Submit ICE Encounter</span>
            </Button>
          )}
        </div>

        <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as 'encounters' | 'detention')} className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="encounters">ICE Encounters</TabsTrigger>
            <TabsTrigger value="detention">ICE Detention Centers</TabsTrigger>
          </TabsList>
        </Tabs>

        {viewMode === 'encounters' && (
          <div className="flex gap-2 flex-wrap">
            <QuickTimeFilter selected={timeFilter} onSelect={setTimeFilter} />
            <FilterControls filters={filters} onFiltersChange={setFilters} />
          </div>
        )}
        {viewMode === 'detention' && (
          <div className="flex gap-2 flex-wrap">
            <FilterControls filters={filters} onFiltersChange={setFilters} />
          </div>
        )}

        <Card className="overflow-hidden">
          <div className="h-[300px] md:h-[500px] relative">
            <MapView
              ref={mapRef}
              sightings={filteredItems}
              onMapClick={handleMapClick}
              selectedSighting={selectedItem}
              onSightingClick={handleItemClick}
            />
          </div>
        </Card>

        {/* Statistics for Detention Centers */}
        {viewMode === 'detention' && filteredItems.length > 0 && (
          <Card className="p-4">
            <div className="flex flex-wrap gap-6 justify-center text-center">
              <div>
                <div className="text-2xl font-bold text-primary">47,539</div>
                <div className="text-sm text-muted-foreground">people in ICE detention</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-primary">70%</div>
                <div className="text-sm text-muted-foreground">without criminal records</div>
              </div>
            </div>
          </Card>
        )}

        {/* Attribution for Detention Centers */}
        {viewMode === 'detention' && filteredItems.length > 0 && (
          <Card className="p-4">
            <div className="space-y-3 text-sm text-muted-foreground">
              <div className="flex items-center justify-center gap-3">
                <img 
                  src="/lockdown_systems.svg" 
                  alt="Lockdown Systems"
                  className="h-8 w-auto"
                />
                <span>
                  Thanks to{' '}
                  <a 
                    href="https://lockdown.systems/" 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="font-medium text-primary hover:underline"
                  >
                    Lockdown Systems
                  </a>
                  {' '}for their{' '}
                  <a 
                    href="https://github.com/lockdown-systems/icewatch" 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="font-medium text-primary hover:underline"
                  >
                    open source code
                  </a>
                  {' '}to analyze ICE data
                </span>
              </div>
              <div className="text-center">
                Data sourced directly from publicly available information published by ICE at{' '}
                <a 
                  href="https://www.ice.gov/detain/detention-management" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="font-medium text-primary hover:underline"
                >
                  ice.gov/detain/detention-management
                </a>
              </div>
            </div>
          </Card>
        )}

        <div className="space-y-3">
          <h2 className="text-lg md:text-xl font-semibold">Recent {viewMode === 'encounters' ? 'Encounters' : 'Detention Center Updates'}</h2>
          {sortedItems.length === 0 ? (
            <Card className="p-8 text-center">
              <div className="text-4xl mb-3">📍</div>
              <h3 className="text-base font-semibold mb-3">
                {currentData.length === 0 ? `No ${viewMode === 'encounters' ? 'encounters' : 'detention centers'} yet` : `No ${viewMode === 'encounters' ? 'encounters' : 'detention centers'} match filters`}
              </h3>
              <Button
                size="sm"
                onClick={() => setShowEyesUpDialog(true)}
                className="gap-2 text-base font-medium"
              >
                <Plus className="w-4 h-4" />
                Submit an ICE Encounter
              </Button>
            </Card>
          ) : (
            <>
              <div className="grid gap-2 sm:gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {displayedItems.map((item) => (
                  <SightingCard
                    key={item.id}
                    sighting={item}
                    onClick={() => setSelectedItem(item)}
                  />
                ))}
              </div>
              
              <div ref={sentinelRef} className="h-1" />
              
              {isLoadingMore && (
                <div className="flex items-center justify-center py-8">
                  <div className="text-center space-y-2">
                    <div className="w-6 h-6 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className="text-sm text-muted-foreground">Loading more...</p>
                  </div>
                </div>
              )}
              
              {displayedCount >= sortedItems.length && sortedItems.length > 12 && (
                <div className="text-center py-8 text-sm text-muted-foreground">
                  You've reached the end of the feed
                </div>
              )}
            </>
          )}
        </div>
      </div>



      <Dialog open={!!selectedItem} onOpenChange={(open) => !open && setSelectedItem(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0">
          {selectedItem && (
            <>
              <div className="flex-shrink-0 border-b px-6 py-4">
                <DialogHeader>
                  {/* Show Eyes Up branding only for encounters, not detention centers */}
                  {selectedItem.numberOfDetainees === undefined && selectedItem.criminalPercentage === undefined && (
                    <a 
                      href="https://eyesupapp.com/" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 mb-3 hover:opacity-80 transition-opacity w-fit"
                    >
                      <img 
                        src="/eyesup-icon.webp" 
                        alt="Eyes Up App"
                        className="w-6 h-6 rounded-full object-cover flex-shrink-0"
                      />
                      <span className="text-sm font-semibold">Sourced from Eyes Up App</span>
                    </a>
                  )}

                  <div className="flex items-start gap-3 mb-3">
                    <ProfileDisplay pubkey={selectedItem.pubkey} size="md" />
                  </div>

                  <DialogTitle className="text-base">{selectedItem.location}</DialogTitle>
                  <DialogDescription className="space-y-1">
                    {selectedItem.spottingTime && (
                      <div>
                        Encounter Date: {new Date(selectedItem.spottingTime * 1000).toLocaleDateString('en-US', { 
                          month: 'short', 
                          day: 'numeric', 
                          year: 'numeric'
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
                  </DialogDescription>
                </DialogHeader>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-4">
                <div className="space-y-4">
                  <SightingLocationMap
                    latitude={selectedItem.latitude}
                    longitude={selectedItem.longitude}
                    location={selectedItem.location}
                  />
                  
                  {selectedItem.mediaUrl && (
                    <div className="rounded-lg overflow-hidden">
                      {selectedItem.mediaUrl.match(/\.(mp4|webm|mov)$/i) ? (
                        <div className="relative">
                          {/* Transparent overlay for fullscreen - covers video but not controls */}
                          <div 
                            className="absolute inset-0 z-10 cursor-pointer"
                            style={{ height: 'calc(100% - 50px)' }} // Leave space for controls at bottom
                            onClick={(e) => {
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
                            src={selectedItem.mediaUrl} 
                            controls 
                            muted
                            playsInline
                            webkit-playsinline="true"
                            x-webkit-airplay="allow"
                            preload="metadata"
                            className="w-full max-h-[400px] object-cover"
                          />
                        </div>
                      ) : (
                        <img 
                          src={selectedItem.mediaUrl} 
                          alt={selectedItem.location}
                          className="w-full max-h-[400px] object-cover cursor-pointer"
                          onClick={() => window.open(selectedItem.mediaUrl, '_blank')}
                        />
                      )}
                    </div>
                  )}
                  
                  {selectedItem.videoUrl && (
                    <div className="rounded-lg overflow-hidden" onClick={(e) => e.stopPropagation()}>
                      {selectedItem.videoUrl.includes('youtube.com') || selectedItem.videoUrl.includes('youtu.be') ? (
                        <div 
                          className="w-full relative" 
                          style={{ aspectRatio: '16/9' }}
                        >
                          {/* Transparent overlay for fullscreen */}
                          <div 
                            className="absolute inset-0 z-10 cursor-pointer"
                            onClick={(e) => {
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
                            src={`${selectedItem.videoUrl.replace('watch?v=', 'embed/').replace('youtu.be/', 'youtube.com/embed/')}?playsinline=1`}
                            className="w-full h-full"
                            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            style={{ border: 'none' }}
                          />
                        </div>
                      ) : selectedItem.videoUrl.includes('vimeo.com') ? (
                        <div 
                          className="w-full relative" 
                          style={{ aspectRatio: '16/9' }}
                        >
                          {/* Transparent overlay for fullscreen */}
                          <div 
                            className="absolute inset-0 z-10 cursor-pointer"
                            onClick={(e) => {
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
                            src={`${selectedItem.videoUrl.replace('vimeo.com/', 'player.vimeo.com/video/')}?playsinline=1`}
                            className="w-full h-full"
                            allow="fullscreen; picture-in-picture"
                            allowFullScreen
                            style={{ border: 'none' }}
                          />
                        </div>
                      ) : selectedItem.videoUrl.includes('eyesupapp.com') ? (
                        <div 
                          className="w-full relative" 
                          style={{ aspectRatio: '16/9' }}
                        >
                          {/* Transparent overlay for fullscreen */}
                          <div 
                            className="absolute inset-0 z-10 cursor-pointer"
                            onClick={(e) => {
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
                            src={`${selectedItem.videoUrl}?playsinline=1`}
                            className="w-full h-full"
                            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            style={{ border: 'none' }}
                          />
                        </div>
                      ) : selectedItem.videoUrl.match(/\.(mp4|webm|mov|m3u8)$/i) ? (
                        <div className="relative">
                          {/* Transparent overlay for fullscreen - covers video but not controls */}
                          <div 
                            className="absolute inset-0 z-10 cursor-pointer"
                            style={{ height: 'calc(100% - 50px)' }} // Leave space for controls at bottom
                            onClick={(e) => {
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
                            src={selectedItem.videoUrl} 
                            controls 
                            muted
                            playsInline
                            webkit-playsinline="true"
                            x-webkit-airplay="allow"
                            preload="metadata"
                            className="w-full max-h-[400px] object-cover"
                          />
                        </div>
                      ) : (
                        <a 
                          href={selectedItem.videoUrl} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="block p-4 text-center text-primary hover:underline"
                        >
                          View Video →
                        </a>
                      )}
                    </div>
                  )}
                  
                  {selectedItem.description && (
                    <div>
                      <h4 className="text-sm font-medium mb-1">Description</h4>
                      <div className="text-sm text-muted-foreground">
                        {(() => {
                          // Check if this is a detention center by checking for the tags
                          const isDetention = selectedItem.numberOfDetainees !== undefined || selectedItem.criminalPercentage !== undefined;
                          if (isDetention) {
                            // Format detention center info from structured tags
                            const detentionTitle = selectedItem.description.split('\n')[0] || 'Detention Facility';
                            const formattedTitle = detentionTitle === detentionTitle.toUpperCase() 
                              ? detentionTitle.toLowerCase().split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ') 
                              : detentionTitle;
                            return (
                              <div>
                                <div className="font-bold text-base mb-2">
                                  {formattedTitle}
                                </div>
                                <div className="space-y-0.5 text-sm">
                                  {selectedItem.numberOfDetainees !== undefined && (
                                    <div>• Number of Detainees: {selectedItem.numberOfDetainees}</div>
                                  )}
                                  {selectedItem.criminalPercentage !== undefined && (
                                    <div>• Percentage with no criminal record: {selectedItem.criminalPercentage}%</div>
                                  )}
                                </div>
                              </div>
                            );
                          }
                          // Regular description - extract just the first part (before metadata)
                          const parts = selectedItem.description.split(/\n\n|\nLocation:/i);
                          return parts[0].trim();
                        })()}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Eyes Up App Dialog */}
      <Dialog open={showEyesUpDialog} onOpenChange={setShowEyesUpDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Submit ICE Encounter</DialogTitle>
            <DialogDescription>
              To submit an ICE encounter, please visit the Eyes Up App website and click "Upload Video".
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Button
              onClick={() => {
                window.open('https://eyesupapp.com/', '_blank');
                setShowEyesUpDialog(false);
              }}
              className="w-full"
            >
              Visit Eyes Up App
            </Button>
            <Button
              variant="outline"
              onClick={() => setShowEyesUpDialog(false)}
              className="w-full"
            >
              Cancel
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
