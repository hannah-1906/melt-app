import { useState, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { MapPin, Loader2, Search } from 'lucide-react';
import ImageUploader from '@/components/ImageUploader';
import { getKeysFromStorage, type BlossomUploadResult } from '@/lib/nostr';
import type { UserKeys } from '@shared/schema';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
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

const formSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  location: z.string().min(1, 'Location is required').max(200),
  description: z.string().max(500).optional(),
  photoUrl: z.string().optional(),
  videoUrl: z.string().url('Must be a valid URL').optional().or(z.literal('')),
  spottingDate: z.string().optional(),
  spottingTime: z.string().optional(),
});

type FormData = z.infer<typeof formSchema>;

interface PostSightingFormProps {
  onSubmit: (data: FormData & { blossomResult?: BlossomUploadResult }) => Promise<void>;
  initialLocation?: { lat: number; lng: number; name?: string };
  onCancel?: () => void;
}

export default function PostSightingForm({ onSubmit, initialLocation, onCancel }: PostSightingFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGettingLocation, setIsGettingLocation] = useState(false);
  const [addressSearch, setAddressSearch] = useState('');
  const [addressSuggestions, setAddressSuggestions] = useState<AddressSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showAddressPopover, setShowAddressPopover] = useState(false);
  const [userKeys, setUserKeys] = useState<UserKeys | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [blossomResult, setBlossomResult] = useState<BlossomUploadResult | null>(null);
  const [hasUnuploadedImage, setHasUnuploadedImage] = useState(false);
  const [showUploadWarning, setShowUploadWarning] = useState(false);
  const pendingFormData = useRef<FormData | null>(null);

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      latitude: initialLocation?.lat || 39.8283,
      longitude: initialLocation?.lng || -98.5795,
      location: initialLocation?.name || '',
      description: '',
      videoUrl: '',
      spottingDate: new Date().toISOString().split('T')[0], // Today's date
      spottingTime: new Date().toTimeString().slice(0, 5), // Current time
    },
  });

  useEffect(() => {
    if (initialLocation) {
      form.setValue('latitude', initialLocation.lat);
      form.setValue('longitude', initialLocation.lng);
      if (initialLocation.name) {
        form.setValue('location', initialLocation.name);
      }
    }
  }, [initialLocation, form]);

  useEffect(() => {
    const keys = getKeysFromStorage();
    setUserKeys(keys);
  }, []);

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
          `countrycodes=us&` + // Restrict to United States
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

  const handleGetCurrentLocation = () => {
    if (!navigator.geolocation) {
      return;
    }

    setIsGettingLocation(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        
        form.setValue('latitude', lat);
        form.setValue('longitude', lng);
        
        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`
          );
          const data = await response.json();
          
          const location = data.display_name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
          form.setValue('location', location);
        } catch {
          form.setValue('location', `${lat.toFixed(4)}, ${lng.toFixed(4)}`);
        } finally {
          setIsGettingLocation(false);
        }
      },
      () => {
        setIsGettingLocation(false);
      }
    );
  };

  const handleSubmit = async (data: FormData) => {
    // Check if user has selected an image but hasn't uploaded it
    if (hasUnuploadedImage) {
      pendingFormData.current = data;
      setShowUploadWarning(true);
      return;
    }

    await submitForm(data);
  };

  const submitForm = async (data: FormData) => {
    console.log('[PostSightingForm] Submitting with:', {
      hasPhotoUrl: !!photoUrl,
      hasBlossomResult: !!blossomResult,
      blossomResult: blossomResult ? {
        url: blossomResult.url,
        sha256: blossomResult.sha256?.slice(0, 16) + '...',
        mirrors: blossomResult.mirrors.length
      } : null
    });
    
    setIsSubmitting(true);
    try {
      await onSubmit({
        ...data,
        photoUrl: photoUrl || undefined,
        blossomResult: blossomResult || undefined,
      });
      form.reset();
      setPhotoUrl(null);
      setBlossomResult(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={handleGetCurrentLocation}
          disabled={isGettingLocation}
          data-testid="button-get-location"
        >
          {isGettingLocation ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Getting location...
            </>
          ) : (
            <>
              <MapPin className="mr-2 h-4 w-4" />
              Use My Current Location
            </>
          )}
        </Button>

        <FormField
          control={form.control}
          name="location"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Address or Location</FormLabel>
              <Popover open={showAddressPopover} onOpenChange={setShowAddressPopover} modal={false}>
                <PopoverTrigger asChild>
                  <FormControl>
                    <Button
                      variant="outline"
                      role="combobox"
                      className="w-full justify-between font-normal h-auto min-h-[40px] whitespace-normal text-left"
                      data-testid="button-address-search"
                    >
                      <span className="flex-1 break-words pr-2">
                        {field.value || "Search for a US address..."}
                      </span>
                      <Search className="h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </FormControl>
                </PopoverTrigger>
                <PopoverContent 
                  className="w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-4rem)] p-0" 
                  align="start"
                  side="bottom"
                  sideOffset={4}
                >
                  <Command>
                    <CommandInput
                      placeholder="Enter address (e.g., Times Square, NYC)"
                      value={addressSearch}
                      onValueChange={setAddressSearch}
                      data-testid="input-address-search"
                    />
                    <CommandList className="max-h-[150px] sm:max-h-[250px] overflow-y-auto">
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
                              onSelect={() => {
                                form.setValue('location', suggestion.display_name);
                                form.setValue('latitude', parseFloat(suggestion.lat));
                                form.setValue('longitude', parseFloat(suggestion.lon));
                                setShowAddressPopover(false);
                                setAddressSearch('');
                              }}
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
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Notes (Optional)</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Add notes about this sighting (e.g., number of ICE personel, behavior, etc.)"
                  className="resize-none"
                  rows={3}
                  {...field}
                  data-testid="input-description"
                />
              </FormControl>
              <FormMessage />
              </FormItem>
              )}
              />

        {userKeys && (
          <FormItem>
            <FormLabel>Photo (Optional)</FormLabel>
            <ImageUploader
              userKeys={userKeys}
              onUploadComplete={(result) => {
                console.log('[PostSightingForm] Upload complete, received:', 
                  typeof result === 'string' ? 'URL string' : 'BlossomUploadResult',
                  result
                );
                
                if (typeof result === 'string') {
                  // Traditional upload (just URL)
                  setPhotoUrl(result);
                  form.setValue('photoUrl', result);
                  setBlossomResult(null);
                  console.log('[PostSightingForm] Set as traditional URL');
                } else {
                  // Blossom upload (full result)
                  setPhotoUrl(result.url);
                  form.setValue('photoUrl', result.url);
                  setBlossomResult(result);
                  console.log('[PostSightingForm] Set as Blossom result with SHA-256:', result.sha256.slice(0, 16) + '...');
                }
              }}
              onUploadError={(error) => {
                console.error('Upload error:', error);
              }}
              maxSizeMB={10}
              useBlossom={true}
              onFileSelect={(hasFile) => setHasUnuploadedImage(hasFile)}
            />
          </FormItem>
        )}

        <FormField
          control={form.control}
          name="videoUrl"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Video URL (Optional)</FormLabel>
              <FormControl>
                <Input
                  placeholder="https://example.com/video.mp4"
                  {...field}
                  data-testid="input-video-url"
                />
              </FormControl>
              <p className="text-xs text-muted-foreground">
                Paste a link to a video hosted online (e.g., YouTube, Vimeo, or direct video file URL)
              </p>
              <FormMessage />
            </FormItem>
          )}
        />

              <div className="grid grid-cols-2 gap-3">
              <FormField
        control={form.control}
        name="spottingDate"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Date Spotted</FormLabel>
            <FormControl>
              <Input
                type="date"
                {...field}
                max={new Date().toISOString().split('T')[0]}
                data-testid="input-spotting-date"
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name="spottingTime"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Time Spotted</FormLabel>
            <FormControl>
              <Input
                type="time"
                {...field}
                data-testid="input-spotting-time"
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>

        <div className="flex gap-2">
          {onCancel && (
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              className="flex-1"
              data-testid="button-cancel"
            >
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            disabled={isSubmitting}
            className="flex-1"
            data-testid="button-submit"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Posting...
              </>
            ) : (
              'Post'
            )}
          </Button>
        </div>
      </form>

      <AlertDialog open={showUploadWarning} onOpenChange={setShowUploadWarning}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Image Not Uploaded</AlertDialogTitle>
            <AlertDialogDescription>
              You've selected an image but haven't clicked "Upload Image" yet. 
              Do you want to post without the image, or go back to upload it?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Go Back to Upload</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (pendingFormData.current) {
                  await submitForm(pendingFormData.current);
                  pendingFormData.current = null;
                }
              }}
            >
              Post Without Image
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Form>
  );
}
