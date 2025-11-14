import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePWAInstall } from './usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'default' | 'outline' | 'ghost' | 'link' | 'secondary' | 'destructive';
  size?: 'default' | 'sm' | 'lg' | 'icon';
  className?: string;
  showIcon?: boolean;
}

export default function PWAInstallButton({ 
  variant = 'outline', 
  size = 'sm',
  className = '',
  showIcon = true 
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, promptInstall } = usePWAInstall();

  if (!isInstallable || isInstalled) {
    return null;
  }

  return (
    <Button
      variant={variant}
      size={size}
      onClick={promptInstall}
      className={className}
    >
      {showIcon && <Download className="mr-2 h-4 w-4" />}
      Install App
    </Button>
  );
}
