import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Badge } from '@/components/ui/badge';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Filter, X, MapPin, Loader2, Info } from 'lucide-react';

export interface FilterOptions {
  locationLat?: number;
  locationLng?: number;
  locationName?: string;
  radiusMiles?: number;
}

interface FilterControlsProps {
  filters: FilterOptions;
  onFiltersChange: (filters: FilterOptions) => void;
}

interface AddressSuggestion {
  display_name: string;
  lat: string;
  lon: string;
  address: {
    city?: string;
    state?: string;
    country?: string;
  };
}

export default function FilterControls({ filters, onFiltersChange }: FilterControlsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [addressSearch, setAddressSearch] = useState('');
  const [addressSuggestions, setAddressSuggestions] = useState<AddressSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showAddressPopover, setShowAddressPopover] = useState(false);

  // Search for addresses using Nominatim API (restricted to US)
  useEffect(() => {
    const searchAddresses = async () => {
      if (addressSearch.length < 3) {
        setAddressSuggestions([]);
        return;
      }

      setIsSearching(true);
      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?` +
          `q=${encodeURIComponent(addressSearch)}&` +
          `countrycodes=us&` +
          `format=json&` +
          `addressdetails=1&` +
          `limit=5`
        );
        const data = await response.json();
        setAddressSuggestions(data);
      } catch (error) {
        console.error('Address search failed:', error);
        setAddressSuggestions([]);
      } finally {
        setIsSearching(false);
      }
    };

    const timer = setTimeout(searchAddresses, 300);
    return () => clearTimeout(timer);
  }, [addressSearch]);

  const handleClearFilters = () => {
    onFiltersChange({});
    setAddressSearch('');
  };

  const handleSelectAddress = (suggestion: AddressSuggestion) => {
    onFiltersChange({
      ...filters,
      locationLat: parseFloat(suggestion.lat),
      locationLng: parseFloat(suggestion.lon),
      locationName: suggestion.display_name,
      radiusMiles: filters.radiusMiles || 25, // Default to 25 miles
    });
    setShowAddressPopover(false);
    setAddressSearch('');
  };

  const handleClearLocation = () => {
    onFiltersChange({
      ...filters,
      locationLat: undefined,
      locationLng: undefined,
      locationName: undefined,
      radiusMiles: undefined,
    });
  };

  // Count active filters
  const activeFilterCount = [
    filters.locationLat && filters.locationLng,
  ].filter(Boolean).length;

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="relative" data-testid="button-filters">
          <MapPin className="h-4 w-4 mr-2" />
          Location
          {activeFilterCount > 0 && (
            <Badge variant="secondary" className="ml-2 h-5 min-w-5 px-1">
              {activeFilterCount}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80" data-testid="popover-filters">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h4 className="font-medium">Filter by Location</h4>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Info className="h-4 w-4 text-muted-foreground cursor-help" />
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs">
                    <p className="text-xs">
                      Privacy Notice: All filtering is done locally in your browser.
                      Your search data is never saved or sent to any server.
                    </p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
            {activeFilterCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleClearFilters}
                data-testid="button-clear-filters"
              >
                Clear All
              </Button>
            )}
          </div>

          {/* Location Filter */}
          <div className="space-y-2">
            <Label className="text-sm font-medium">Location & Radius</Label>
            
            {/* Address Search */}
            <Popover open={showAddressPopover} onOpenChange={setShowAddressPopover} modal={false}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  className="w-full justify-between font-normal h-auto min-h-[40px] whitespace-normal text-left"
                  data-testid="button-address-search"
                >
                  <span className="flex-1 break-words pr-2">
                    {filters.locationName || "Search for an address..."}
                  </span>
                  <MapPin className="h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent 
                className="w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-4rem)] p-0" 
                align="start"
                side="bottom"
                sideOffset={4}
              >
                <Command>
                  <CommandInput
                    placeholder="Enter address (e.g., San Francisco, CA)"
                    value={addressSearch}
                    onValueChange={setAddressSearch}
                    data-testid="input-address-search"
                  />
                  <CommandList className="max-h-[200px] overflow-y-auto">
                    {isSearching ? (
                      <div className="p-4 text-center text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin mx-auto mb-2" />
                        Searching addresses...
                      </div>
                    ) : addressSuggestions.length === 0 && addressSearch.length >= 3 ? (
                      <CommandEmpty>No US addresses found. Try a different search.</CommandEmpty>
                    ) : addressSuggestions.length === 0 ? (
                      <div className="p-4 text-center text-sm text-muted-foreground">
                        Type at least 3 characters to search
                      </div>
                    ) : (
                      <CommandGroup>
                        {addressSuggestions.map((suggestion, index) => (
                          <CommandItem
                            key={`${suggestion.lat}-${suggestion.lon}-${index}`}
                            value={suggestion.display_name}
                            onSelect={() => handleSelectAddress(suggestion)}
                            data-testid={`address-suggestion-${index}`}
                          >
                            <MapPin className="mr-2 h-4 w-4 text-primary" />
                            <div className="flex-1">
                              <div className="text-sm">{suggestion.display_name}</div>
                              {suggestion.address.city && suggestion.address.state && (
                                <div className="text-xs text-muted-foreground">
                                  {suggestion.address.city}, {suggestion.address.state}
                                </div>
                              )}
                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    )}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>

            {/* Clear Location Button */}
            {filters.locationName && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleClearLocation}
                className="w-full"
                data-testid="button-clear-location"
              >
                <X className="h-3 w-3 mr-1" />
                Clear Location
              </Button>
            )}

            {/* Radius Selection */}
            {filters.locationLat && filters.locationLng && (
              <div className="space-y-2">
                <Label htmlFor="radius" className="text-sm">Within radius (miles)</Label>
                <Select
                  value={filters.radiusMiles?.toString() || '25'}
                  onValueChange={(value) => onFiltersChange({ ...filters, radiusMiles: parseInt(value) })}
                >
                  <SelectTrigger id="radius" data-testid="select-radius">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="5">5 miles</SelectItem>
                    <SelectItem value="10">10 miles</SelectItem>
                    <SelectItem value="25">25 miles</SelectItem>
                    <SelectItem value="50">50 miles</SelectItem>
                    <SelectItem value="100">100 miles</SelectItem>
                    <SelectItem value="250">250 miles</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
