import { useState, useEffect, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from '@/components/ui/command';

interface AddressResult {
  display_name: string;
  lat: string;
  lon: string;
  address: {
    road?: string;
    city?: string;
    state?: string;
    country?: string;
  };
}

interface AddressAutocompleteProps {
  value: string;
  onValueChange: (value: string) => void;
  onAddressSelect: (lat: number, lon: number, address: string) => void;
}

export default function AddressAutocomplete({ value, onValueChange, onAddressSelect }: AddressAutocompleteProps) {
  const [results, setResults] = useState<AddressResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const debounceRef = useRef<NodeJS.Timeout>();

  useEffect(() => {
    // Debounce search
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    if (value.length < 3) {
      setResults([]);
      setShowResults(false);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setIsSearching(true);
      try {
        // Use OpenStreetMap Nominatim for geocoding (free, no API key needed)
        // Add countrycodes=us to only return US results
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(value)}&addressdetails=1&countrycodes=us&limit=5`,
          {
            headers: {
              'User-Agent': 'ICESightingApp/1.0'
            }
          }
        );
        const data = await response.json();
        setResults(data);
        setShowResults(true);
      } catch (error) {
        console.error('Geocoding error:', error);
        setResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 500);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [value]);

  const handleSelect = (result: AddressResult) => {
    onValueChange(result.display_name);
    onAddressSelect(parseFloat(result.lat), parseFloat(result.lon), result.display_name);
    setShowResults(false);
    setResults([]);
  };

  return (
    <div className="space-y-2">
      <Label htmlFor="address">Address</Label>
      <div className="relative">
        <Input
          id="address"
          placeholder="Start typing an address..."
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          onFocus={() => results.length > 0 && setShowResults(true)}
        />
        {showResults && results.length > 0 && (
          <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-md">
            <Command>
              <CommandList>
                <CommandGroup>
                  {results.map((result, index) => (
                    <CommandItem
                      key={index}
                      onSelect={() => handleSelect(result)}
                      className="cursor-pointer"
                    >
                      <div className="text-sm">
                        {result.display_name}
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </div>
        )}
        {isSearching && (
          <div className="absolute right-3 top-3">
            <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        )}
      </div>
    </div>
  );
}
