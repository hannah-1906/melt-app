import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import AddressAutocomplete from '@/components/AddressAutocomplete';
import ImageUploader from '@/components/ImageUploader';
import { getKeysFromStorage, type BlossomUploadResult } from '@/lib/nostr';
import type { UserKeys } from '@shared/schema';
import { Info } from 'lucide-react';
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

interface GenericPostFormProps {
  onSubmit: (data: {
    content: string;
    location?: string;
    mediaUrl?: string;
    blossomResult?: BlossomUploadResult;
  }) => Promise<void>;
  onCancel: () => void;
}

export default function GenericPostForm({ onSubmit, onCancel }: GenericPostFormProps) {
  const [content, setContent] = useState('');
  const [location, setLocation] = useState('');
  const [showLocation, setShowLocation] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [userKeys, setUserKeys] = useState<UserKeys | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [blossomResult, setBlossomResult] = useState<BlossomUploadResult | null>(null);
  const [hasUnuploadedImage, setHasUnuploadedImage] = useState(false);
  const [showUploadWarning, setShowUploadWarning] = useState(false);
  const pendingSubmit = useRef(false);

  useEffect(() => {
    const keys = getKeysFromStorage();
    setUserKeys(keys);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!content.trim()) {
      return;
    }

    // Check if user has selected an image but hasn't uploaded it
    if (hasUnuploadedImage) {
      pendingSubmit.current = true;
      setShowUploadWarning(true);
      return;
    }

    await submitForm();
  };

  const submitForm = async () => {
    setIsSubmitting(true);
    try {
      await onSubmit({
        content: content.trim(),
        location: showLocation && location ? location : undefined,
        mediaUrl: mediaUrl || undefined,
        blossomResult: blossomResult || undefined,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="content">What's on your mind?</Label>
        <Textarea
          id="content"
          placeholder="Share your thoughts..."
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={6}
          className="resize-none"
          required
        />
      </div>

      {userKeys && (
        <div className="space-y-2">
          <Label>Photo (Optional)</Label>
          <ImageUploader
            userKeys={userKeys}
            onUploadComplete={(result) => {
              if (typeof result === 'string') {
                setMediaUrl(result);
                setBlossomResult(null);
              } else {
                setMediaUrl(result.url);
                setBlossomResult(result);
              }
            }}
            onUploadError={(error) => {
            console.error('Upload error:', error);
            }}
            maxSizeMB={10}
            useBlossom={true}
              onFileSelect={(hasFile) => setHasUnuploadedImage(hasFile)}
            />
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Location (optional)</Label>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowLocation(!showLocation)}
          >
            {showLocation ? 'Remove location' : 'Add location'}
          </Button>
        </div>
        
        {showLocation && (
          <>
            <Card className="p-3 bg-blue-50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900">
              <div className="flex gap-2 text-sm text-blue-900 dark:text-blue-300">
                <Info className="h-4 w-4 flex-shrink-0 mt-0.5" />
                <p>
                  Only add a location if it's relevant to your post. The location is public and will be visible to everyone.
                </p>
              </div>
            </Card>
            <AddressAutocomplete
              value={location}
              onValueChange={setLocation}
              onAddressSelect={(lat, lon, address) => setLocation(address)}
            />
          </>
        )}
      </div>

      <div className="flex gap-2 justify-end pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={!content.trim() || isSubmitting}>
          {isSubmitting ? 'Posting...' : 'Post'}
        </Button>
      </div>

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
                if (pendingSubmit.current) {
                  await submitForm();
                  pendingSubmit.current = false;
                }
              }}
            >
              Post Without Image
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
