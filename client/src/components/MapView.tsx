import { useEffect, useRef, useState, useImperativeHandle, forwardRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Sighting } from '@shared/schema';
import { parseDetentionDescription, formatDetentionAsText } from '@/lib/detentionCenterFormatter';

interface MapViewProps {
  sightings: Sighting[];
  onMapClick?: (lat: number, lng: number) => void;
  center?: [number, number];
  zoom?: number;
  selectedSighting?: Sighting | null;
  onSightingClick?: (sighting: Sighting) => void;
}

export interface MapViewRef {
  resetView: () => void;
}

const SHEEP_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="w-6 h-6">
  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z"/>
</svg>`;

// US map bounds - restricts view to continental United States
const US_BOUNDS: L.LatLngBoundsExpression = [
  [24.396308, -125.0],     // Southwest corner (Southern CA/TX)
  [49.384358, -66.93457]   // Northeast corner (Northern ME/WA)
];

export default forwardRef<MapViewRef, MapViewProps>(function MapView({ 
  sightings, 
  onMapClick, 
  center = [39.8283, -98.5795], // Geographic center of US
  zoom = 4,
  selectedSighting,
  onSightingClick
}, ref) {
  const mapRef = useRef<L.Map | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const markersRef = useRef<L.Marker[]>([]);

  // Expose resetView method to parent
  useImperativeHandle(ref, () => ({
    resetView: () => {
      if (mapRef.current) {
        mapRef.current.setView(center, zoom, { animate: true });
      }
    }
  }));

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    // Initialize map with US bounds restriction
    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
      maxBounds: US_BOUNDS,
      maxBoundsViscosity: 1.0, // Prevents dragging outside bounds
      minZoom: 4,
    }).setView(center, zoom);

    // Add tile layer
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    // Add zoom control to top right
    L.control.zoom({ position: 'topright' }).addTo(map);

    // Handle map clicks
    if (onMapClick) {
      map.on('click', (e) => {
        onMapClick(e.latlng.lat, e.latlng.lng);
      });
    }

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;

    // Clear existing markers
    markersRef.current.forEach(marker => marker.remove());
    markersRef.current = [];

    // Calculate min and max detainees for scaling
    const detentionCenters = sightings.filter(s => s.numberOfDetainees !== undefined);
    const detaineeCounts = detentionCenters.map(s => s.numberOfDetainees || 0).filter(n => n > 0);
    const minDetainees = detaineeCounts.length > 0 ? Math.min(...detaineeCounts) : 0;
    const maxDetainees = detaineeCounts.length > 0 ? Math.max(...detaineeCounts) : 0;

    // Scale marker size based on detainee count (20px to 48px range)
    const getMarkerSize = (detaineeCount: number | undefined): number => {
      if (!detaineeCount || maxDetainees === minDetainees) return 32; // Default size
      const minSize = 20;
      const maxSize = 48;
      const normalized = (detaineeCount - minDetainees) / (maxDetainees - minDetainees);
      return minSize + (normalized * (maxSize - minSize));
    };

    // Add markers for each sighting
    sightings.forEach(sighting => {
      const isDetention = sighting.numberOfDetainees !== undefined;
      const markerSize = isDetention ? getMarkerSize(sighting.numberOfDetainees) : 32;
      const iconSize = Math.floor(markerSize * 0.625); // Icon is 62.5% of marker size

      // Create custom icon with dynamic sizing
      const sheepIcon = L.divIcon({
        className: 'custom-sheep-marker',
        html: `<div class="bg-primary text-primary-foreground rounded-full flex items-center justify-center shadow-lg border-2 border-primary-border hover-elevate active-elevate-2 cursor-pointer transition-transform hover:scale-110" style="width: ${markerSize}px; height: ${markerSize}px;">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" style="width: ${iconSize}px; height: ${iconSize}px;">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
          </svg>
        </div>`,
        iconSize: [markerSize, markerSize],
        iconAnchor: [markerSize / 2, markerSize],
      });

      const marker = L.marker([sighting.latitude, sighting.longitude], {
        icon: sheepIcon,
      }).addTo(mapRef.current!);

      marker.on('click', () => {
        onSightingClick?.(sighting);
      });

      // Format detention center descriptions nicely
      let descriptionHTML = '';
      if (sighting.description) {
        const parsed = parseDetentionDescription(sighting.description);
        if (parsed) {
          // It's a detention center, format it nicely
          const formatted = formatDetentionAsText(parsed);
          descriptionHTML = `<p class="text-xs text-muted-foreground mb-2" style="white-space: pre-line;">${formatted}</p>`;
        } else {
          // Regular description
          descriptionHTML = `<p class="text-xs text-muted-foreground mb-2">${sighting.description}</p>`;
        }
      }

      marker.bindPopup(`
        <div class="p-2 min-w-[200px]">
          <h3 class="font-semibold text-sm mb-1">${sighting.location}</h3>
          ${descriptionHTML}
          <div class="text-xs text-muted-foreground">
            ${new Date(sighting.timestamp).toLocaleString()}
          </div>
          ${sighting.nostrAuthor ? `
            <div class="text-xs font-mono text-muted-foreground mt-1">
              By: ${sighting.nostrAuthor.slice(0, 12)}...
            </div>
          ` : ''}
        </div>
      `);

      markersRef.current.push(marker);
    });
  }, [sightings, onSightingClick]);

  useEffect(() => {
    if (!mapRef.current || !selectedSighting) return;
    
    // Don't zoom in for detention centers
    const isDetention = selectedSighting.numberOfDetainees !== undefined || selectedSighting.criminalPercentage !== undefined;
    if (isDetention) {
      return; // Skip zooming for detention centers
    }
    
    mapRef.current.setView([selectedSighting.latitude, selectedSighting.longitude], 12, {
      animate: true,
    });
  }, [selectedSighting]);

  return (
    <div ref={mapContainerRef} className="w-full h-full" data-testid="map-container" />
  );
});
