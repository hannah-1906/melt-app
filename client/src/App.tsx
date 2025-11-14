import { useState } from 'react';
import { Switch, Route, Link, useLocation } from 'wouter';
import { queryClient } from './lib/queryClient';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Map, List, User, Download, HelpCircle } from 'lucide-react';
import { NostrDataProvider } from '@/lib/NostrDataContext';
import { PWAInstallBanner, PWAInstallDialog, usePWAInstall } from '@/features/pwa';
import { Button } from '@/components/ui/button';
import { TransitionLink } from '@/components/TransitionLink';
import Home from '@/pages/Home';
import Feed from '@/pages/Feed';
import Profile from '@/pages/Profile';
import FAQ from '@/pages/FAQ';
import UserPosts from '@/pages/UserPosts';
import SetupIdentity from '@/pages/SetupIdentity';
import NotFound from '@/pages/not-found';

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/feed" component={Feed} />
      <Route path="/profile" component={Profile} />
      <Route path="/faq" component={FAQ} />
      <Route path="/setup-identity" component={SetupIdentity} />
      <Route path="/user/:pubkey" component={UserPosts} />
      <Route component={NotFound} />
    </Switch>
  );
}

function MobileTopNav() {
  const [showInstallDialog, setShowInstallDialog] = useState(false);
  const { isInstallable, isInstalled } = usePWAInstall();
  
  return (
    <>
      <nav className="md:hidden fixed top-0 left-0 right-0 z-[1000]" style={{ backgroundColor: '#2a2d3a' }}>
        <div className="h-12 px-2 relative flex items-center justify-center">
          {/* Install button - absolute positioned on left */}
          {isInstallable && !isInstalled && (
            <div className="absolute left-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowInstallDialog(true)}
                className="gap-1 text-white hover:bg-white/10 hover:text-white h-8 px-2"
              >
                <Download className="h-4 w-4" />
                <span className="text-xs">Install</span>
              </Button>
            </div>
          )}
          
          {/* Centered Melt logo - always centered */}
          <Link href="/">
            <div className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity">
              <img src="/melt-icon.png" alt="Melt" className="w-6 h-6" />
              <h1 className="text-lg font-bold text-white" style={{ fontFamily: 'Quicksand, sans-serif' }}>Melt</h1>
            </div>
          </Link>
        </div>
      </nav>
      <PWAInstallDialog open={showInstallDialog} onOpenChange={setShowInstallDialog} />
    </>
  );
}

function BottomNav() {
  const [location] = useLocation();
  
  const navItems = [
    { path: '/', label: 'Map', icon: Map },
    { path: '/feed', label: 'Feed', icon: List },
    { path: '/profile', label: 'Profile', icon: User },
    { path: '/faq', label: 'FAQ', icon: HelpCircle },
  ];

  // Get current index
  const currentIndex = navItems.findIndex(item => item.path === location);

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-card border-t border-card-border z-[1000] md:hidden pb-safe">
      <div className="flex items-center justify-around h-16 pt-2 pb-3">
        {navItems.map(({ path, label, icon: Icon }, index) => {
          const isActive = location === path;
          // Determine direction: forward if going right, back if going left
          const direction = index > currentIndex ? 'forward' : index < currentIndex ? 'back' : 'none';
          
          return (
            <TransitionLink 
              key={path} 
              href={path}
              direction={direction}
            >
              <div
                className={`flex flex-col items-center justify-center gap-1 px-4 py-2 rounded-lg transition-colors cursor-pointer ${
                  isActive
                    ? 'text-primary'
                    : 'text-muted-foreground hover-elevate'
                }`}
                data-testid={`nav-${label.toLowerCase()}`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-xs font-medium">{label}</span>
              </div>
            </TransitionLink>
          );
        })}
      </div>
    </nav>
  );
}

function DesktopNav() {
  const [location] = useLocation();
  const [showInstallDialog, setShowInstallDialog] = useState(false);
  const { isInstallable, isInstalled } = usePWAInstall();
  
  const navItems = [
    { path: '/', label: 'Map', icon: Map },
    { path: '/feed', label: 'Feed', icon: List },
    { path: '/profile', label: 'Profile', icon: User },
    { path: '/faq', label: 'FAQ', icon: HelpCircle },
  ];

  // Get current index
  const currentIndex = navItems.findIndex(item => item.path === location);

  return (
    <>
      <nav className="hidden md:block fixed top-0 left-0 right-0 z-[1000]" style={{ backgroundColor: '#2a2d3a' }}>
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex items-center justify-between h-16">
            <Link href="/">
              <div className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity">
                <img src="/melt-icon.png" alt="Melt" className="w-8 h-8" />
                <h1 className="text-xl font-bold text-white" style={{ fontFamily: 'Quicksand, sans-serif' }}>Melt</h1>
              </div>
            </Link>
            <div className="flex items-center gap-2">
              {navItems.map(({ path, label, icon: Icon }, index) => {
                const isActive = location === path;
                // Determine direction: forward if going right, back if going left
                const direction = index > currentIndex ? 'forward' : index < currentIndex ? 'back' : 'none';
                
                return (
                  <TransitionLink 
                    key={path} 
                    href={path}
                    direction={direction}
                  >
                    <div
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-primary text-primary-foreground'
                          : 'text-gray-300 hover:text-white hover:bg-white/10'
                      }`}
                      data-testid={`nav-${label.toLowerCase()}`}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="text-sm font-medium">{label}</span>
                    </div>
                  </TransitionLink>
                );
              })}
              {isInstallable && !isInstalled && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowInstallDialog(true)}
                  className="gap-2 border-white/20 text-white hover:bg-white/10 hover:text-white"
                >
                  <Download className="h-4 w-4" />
                  Install App
                </Button>
              )}
            </div>
          </div>
        </div>
      </nav>
      <PWAInstallDialog open={showInstallDialog} onOpenChange={setShowInstallDialog} />
    </>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <NostrDataProvider>
          <div className="flex flex-col h-screen bg-background overflow-x-hidden">
            <DesktopNav />
            <MobileTopNav />
            <main className="flex-1 overflow-y-auto overflow-x-hidden mt-12 md:mt-16 mb-20 md:mb-0">
              <Router />
            </main>
            <BottomNav />
          </div>
          <PWAInstallBanner />
          <Toaster />
        </NostrDataProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
