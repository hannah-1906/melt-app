import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { MapPin, MessageSquare, Newspaper, Building2 } from 'lucide-react';

interface PostTypeSelectorProps {
  onSelectSighting: () => void;
  onSelectDetention: () => void;
  onSelectPost: () => void;
  onSelectNewsArticle: () => void;
  onCancel: () => void;
}

export default function PostTypeSelector({ onSelectSighting, onSelectDetention, onSelectPost, onSelectNewsArticle, onCancel }: PostTypeSelectorProps) {
  return (
    <div className="space-y-4">
      <div className="text-center mb-6">
        <h3 className="text-lg font-semibold mb-2">What would you like to post?</h3>
        <p className="text-sm text-muted-foreground">Choose the type of content you want to share</p>
      </div>

      <div className="grid grid-cols-1 gap-4">
        <Card 
          className="cursor-pointer hover:border-primary transition-colors"
          onClick={onSelectSighting}
        >
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-full bg-primary/10">
                <MapPin className="h-6 w-6 text-primary" />
              </div>
              <div>
                <CardTitle>ICE Encounter</CardTitle>
                <CardDescription>Report an ICE vehicle or activity</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Share a specific location-based encounter with coordinates and details about what you observed.
            </p>
          </CardContent>
        </Card>

        <Card 
          className="cursor-pointer hover:border-primary transition-colors"
          onClick={onSelectDetention}
        >
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-full bg-red-500/10">
                <Building2 className="h-6 w-6 text-red-500" />
              </div>
              <div>
                <CardTitle>Detention Center</CardTitle>
                <CardDescription>Report information about a detention facility</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Share information about a detention center including location, capacity, and statistics.
            </p>
          </CardContent>
        </Card>

        <Card 
          className="cursor-pointer hover:border-primary transition-colors"
          onClick={onSelectPost}
        >
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-full bg-blue-500/10">
                <MessageSquare className="h-6 w-6 text-blue-500" />
              </div>
              <div>
                <CardTitle>Post</CardTitle>
                <CardDescription>Share your thoughts or updates</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Create a general post to share your thoughts, updates, or information with the community.
            </p>
          </CardContent>
        </Card>

        <Card 
          className="cursor-pointer hover:border-primary transition-colors"
          onClick={onSelectNewsArticle}
        >
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-full bg-blue-500/10">
                <Newspaper className="h-6 w-6 text-blue-500" />
              </div>
              <div>
                <CardTitle>News Article</CardTitle>
                <CardDescription>Share a news article link</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Post a link to a news article with an optional comment.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex justify-end pt-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
