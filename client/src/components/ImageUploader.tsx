/**
 * ImageUploader Component
 * 
 * Provides image upload functionality with decentralized storage.
 */

import { useState, useRef } from 'react';
import { Upload, X, Loader2, Image as ImageIcon, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { uploadToBlossom, uploadToNostrBuild, type BlossomUploadResult } from '@/lib/nostr';
import type { UserKeys } from '@shared/schema';

interface ImageUploaderProps {
  userKeys: UserKeys;
  onUploadComplete: (result: BlossomUploadResult | string) => void;
  onUploadError?: (error: Error) => void;
  maxSizeMB?: number;
  useBlossom?: boolean;
  onFileSelect?: (hasFile: boolean) => void; // Track if file is selected but not uploaded
}

export default function ImageUploader({
  userKeys,
  onUploadComplete,
  onUploadError,
  maxSizeMB = 10,
  useBlossom = true,
  onFileSelect,
}: ImageUploaderProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (file: File) => {
    // Validate file type
    if (!file.type.startsWith('image/')) {
      onUploadError?.(new Error('Please select an image file'));
      return;
    }

    // Validate file size
    const sizeMB = file.size / (1024 * 1024);
    if (sizeMB > maxSizeMB) {
      onUploadError?.(new Error(`Image must be less than ${maxSizeMB}MB`));
      return;
    }

    setSelectedFile(file);
    onFileSelect?.(true); // Notify parent that file is selected
    
    // Create preview
    const reader = new FileReader();
    reader.onload = (e) => {
      setPreviewUrl(e.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    const file = e.dataTransfer.files[0];
    if (file) {
      handleFileSelect(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;

    setIsUploading(true);
    setUploadProgress(20);

    try {
      if (useBlossom) {
        console.log('[ImageUploader] Uploading...');
        setUploadProgress(40);
        
        const result = await uploadToBlossom(selectedFile, userKeys);
        
        setUploadProgress(100);
        console.log('[ImageUploader] Upload complete:', result.url);
        
        setUploadedUrl(result.url);
        onFileSelect?.(false); // Notify parent that upload is complete
        onUploadComplete(result); // Return full result
      } else {
        console.log('[ImageUploader] Uploading via traditional service...');
        setUploadProgress(40);
        
        const url = await uploadToNostrBuild(selectedFile);
        
        setUploadProgress(100);
        console.log('[ImageUploader] Upload complete:', url);
        
        setUploadedUrl(url);
        onFileSelect?.(false); // Notify parent that upload is complete
        onUploadComplete(url); // Return URL string
      }
    } catch (error) {
      console.error('[ImageUploader] Upload failed:', error);
      onUploadError?.(error as Error);
      setSelectedFile(null);
      setPreviewUrl(null);
    } finally {
      setIsUploading(false);
    }
  };

  const handleClear = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setUploadedUrl(null);
    setUploadProgress(0);
    onFileSelect?.(false); // Notify parent that file is cleared
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  if (uploadedUrl) {
    return (
      <Card className="p-4">
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-green-500" />
            <div className="flex-1">
              <p className="text-sm font-medium">Image uploaded successfully</p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClear}
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
          {/* Show thumbnail of uploaded image */}
          <div className="relative aspect-video bg-muted rounded-lg overflow-hidden">
            <img
              src={uploadedUrl}
              alt="Uploaded"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </Card>
    );
  }

  if (selectedFile && previewUrl) {
    return (
      <Card className="p-4">
        <div className="space-y-3">
          <div className="relative aspect-video bg-muted rounded-lg overflow-hidden">
            <img
              src={previewUrl}
              alt="Preview"
              className="w-full h-full object-cover"
            />
            {!isUploading && (
              <Button
                variant="destructive"
                size="sm"
                className="absolute top-2 right-2"
                onClick={handleClear}
              >
                <X className="w-4 h-4" />
              </Button>
            )}
          </div>

          {isUploading ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">
                  Uploading...
                </span>
              </div>
              <Progress value={uploadProgress} />
            </div>
          ) : (
            <div className="flex gap-2">
              <Button
                onClick={handleUpload}
                className="flex-1"
              >
                <Upload className="w-4 h-4 mr-2" />
                Upload Image
              </Button>
              <Button
                variant="outline"
                onClick={handleClear}
              >
                Cancel
              </Button>
            </div>
          )}
        </div>
      </Card>
    );
  }

  return (
    <div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileSelect(file);
        }}
      />

      <Card
        className={`p-8 border-2 border-dashed transition-colors cursor-pointer ${
          isDragging ? 'border-primary bg-primary/5' : 'border-muted-foreground/25'
        }`}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => fileInputRef.current?.click()}
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="p-3 rounded-full bg-muted">
            <ImageIcon className="w-6 h-6 text-muted-foreground" />
          </div>
          <div>
            <p className="font-medium">
              Click to upload or drag and drop
            </p>
            <p className="text-sm text-muted-foreground">
              PNG, JPG, GIF up to {maxSizeMB}MB
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
