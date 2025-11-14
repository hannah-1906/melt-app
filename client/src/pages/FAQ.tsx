import { HelpCircle, Send, Lock, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { createGiftWrappedDM, publishToRelays, DEFAULT_RELAYS, getKeysFromStorage } from '@/lib/nostr';
import { APP_VERSION, APP_NAME } from '@/lib/constants';

const FEEDBACK_RECIPIENT = 'npub1aqaya4pqlzsz3ff9fduhnj95wjd4nutt7v7x7quacntcefee9cvqdq65ng';

export default function FAQ() {
  const [showFeedbackDialog, setShowFeedbackDialog] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [isSending, setIsSending] = useState(false);
  const { toast } = useToast();

  const handleSubmitFeedback = async () => {
    if (!feedback.trim()) {
      toast({
        title: 'Feedback required',
        description: 'Please enter your feedback before submitting.',
        variant: 'destructive',
      });
      return;
    }

    const userKeys = getKeysFromStorage();
    if (!userKeys) {
      toast({
        title: 'Identity required',
        description: 'Please set up your NOSTR identity in the Profile section first.',
        variant: 'destructive',
      });
      return;
    }

    setIsSending(true);

    try {
      // Create encrypted gift-wrapped DM
      const giftWrapEvent = await createGiftWrappedDM(
        userKeys.privateKey,
        FEEDBACK_RECIPIENT,
        feedback
      );

      // Publish to relays
      await publishToRelays(giftWrapEvent, DEFAULT_RELAYS);

      toast({
        title: 'Feedback sent ✉️',
        description: 'Your encrypted feedback has been delivered privately.',
      });

      setFeedback('');
      setShowFeedbackDialog(false);
    } catch (error) {
      console.error('[FAQ] Error sending feedback:', error);
      toast({
        title: 'Failed to send feedback',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsSending(false);
    }
  };
  return (
    <div className="h-full">
      {/* Twitter-style max-width container */}
      <div className="max-w-2xl mx-auto border-x min-h-screen">
        {/* Header - Sticky */}
        <div className="sticky top-0 bg-background/95 backdrop-blur z-10 border-b">
          <div className="p-4">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-5 w-5" />
              <h1 className="text-xl font-bold">FAQ</h1>
            </div>
          </div>
        </div>

        {/* FAQ Content */}
        <div className="p-6">
          <Accordion type="single" collapsible className="w-full">
            {/* Why Melt? */}
            <AccordionItem value="why-melt">
              <AccordionTrigger className="text-left">
                Why Melt?
              </AccordionTrigger>
              <AccordionContent>
                <div className="space-y-3 text-sm">
                  <p className="text-muted-foreground">
                    Melt is built to be <strong>resistant to censorship</strong>. In early October 2025, ICEBlock, an ICE-tracking app, was removed from the Apple App Store at the direction of the US Government.
                  </p>
                  
                  <div className="bg-primary/5 border-l-4 border-primary p-3 rounded">
                    <p className="text-foreground">
                      Unlike traditional applications, Melt is a <strong>web application</strong> that can also be installed on your device. Therefore, since it's not something you download from an App Store, <strong>you don't need anyone's permission to access it</strong>.
                    </p>
                  </div>
                  
                  <p className="text-muted-foreground">
                    Additionally, Melt is built using a modern decentralized data storage architecture called <strong>"NOSTR"</strong>. This means the data is not stored on a single centralized database. Instead, it's stored on databases all over the world. Read the FAQ to learn more.
                  </p>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* What is NOSTR? */}
            <AccordionItem value="what-is-nostr">
              <AccordionTrigger className="text-left">
                What is NOSTR?
              </AccordionTrigger>
              <AccordionContent>
                <div className="space-y-3 text-sm text-muted-foreground">
                  <p>
                    NOSTR stands for <strong>"Notes and Other Stuff Transmitted by Relays."</strong> While traditional apps rely on centralized databases, NOSTR uses a network of independent servers worldwide that store and transmit data for users.
                  </p>
                  <p>
                    NOSTR is based on cryptography: Each user has a public key for identity and a private key to sign messages, verifying authenticity to the network.
                  </p>
                  <p>
                    This setup enables building decentralized, censorship-resistant apps for free information exchange.
                  </p>
                  <p>
                    For more, check out this article:{' '}
                    <a 
                      href="https://www.forbes.com/sites/digital-assets/2024/07/17/your-guide-to-nostr-the-decentralized-network-for-everything/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      Your Guide To Nostr: The Decentralized Network For Everything
                    </a>
                  </p>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Is this app private? */}
            <AccordionItem value="privacy">
              <AccordionTrigger className="text-left">
                Is this app private?
              </AccordionTrigger>
              <AccordionContent>
                <div className="space-y-3 text-sm text-muted-foreground">
                  <p>
                    <strong>Melt does not collect any of your data.</strong> You can browse all the information without setting up a profile. If you choose to create one, you simply generate a cryptographic public and private key pair to create and sign messages.
                  </p>
                  <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-lg p-4 mt-3">
                    <p className="text-sm text-amber-900 dark:text-amber-300">
                      <strong>Note:</strong> If you're concerned about staying private, use a VPN. While Melt does not track any of your data, our hosting provider will be able to see your IP Address. Also, be mindful about what you post. For example, if you post content that describes your location or any personal details, it will be easier to identify who you are.
                    </p>
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>

          {/* Submit Feedback Button */}
          <div className="mt-8 pt-6 border-t">
            <Button 
              onClick={() => setShowFeedbackDialog(true)}
              className="w-full gap-2"
              size="lg"
            >
              <Send className="h-4 w-4" />
              Submit Feedback
            </Button>
            <p className="text-xs text-muted-foreground text-center mt-3">
              Send private, encrypted feedback to the developer
            </p>
          </div>

          {/* Version Number */}
          <div className="mt-8 pt-6 border-t">
            <p className="text-xs text-muted-foreground text-center">
              {APP_NAME} v{APP_VERSION}
            </p>
          </div>
        </div>
      </div>

      {/* Feedback Dialog */}
      <Dialog open={showFeedbackDialog} onOpenChange={setShowFeedbackDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="h-5 w-5" />
              Submit Feedback
            </DialogTitle>
            <DialogDescription>
              Share your thoughts, suggestions, or report issues
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* Privacy Notice */}
            <div className="bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-900 rounded-lg p-4 space-y-2">
              <div className="flex items-start gap-2">
                <Lock className="h-4 w-4 text-green-700 dark:text-green-400 flex-shrink-0 mt-0.5" />
                <div className="space-y-1 text-sm">
                  <p className="font-semibold text-green-900 dark:text-green-300">
                    Your feedback is private and encrypted
                  </p>
                  <p className="text-green-800 dark:text-green-400">
                    This message uses encryption. Only the recipient can read it, and no one else will know you sent feedback.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 mt-2 pt-2 border-t border-green-200 dark:border-green-900">
                <ShieldCheck className="h-4 w-4 text-green-700 dark:text-green-400" />
                <p className="text-xs text-green-700 dark:text-green-400">
                  End-to-end encrypted • Anonymous delivery • No metadata leaked
                </p>
              </div>
            </div>

            {/* Feedback Textarea */}
            <div className="space-y-2">
              <Textarea
                placeholder="Share your feedback, suggestions, bug reports, or feature requests..."
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                rows={6}
                className="resize-none"
              />
              <p className="text-xs text-muted-foreground">
                Be as detailed as you'd like. Your message will be encrypted before sending.
              </p>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-2 justify-end">
              <Button
                variant="outline"
                onClick={() => setShowFeedbackDialog(false)}
                disabled={isSending}
              >
                Cancel
              </Button>
              <Button
                onClick={handleSubmitFeedback}
                disabled={isSending || !feedback.trim()}
                className="gap-2"
              >
                {isSending ? (
                  <>
                    <div className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Send Feedback
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
