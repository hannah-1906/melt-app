import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Clock, Check } from 'lucide-react';

export type TimeFilterOption = '24h' | '3d' | '1w' | '2w' | null;

interface QuickTimeFilterProps {
  selected: TimeFilterOption;
  onSelect: (option: TimeFilterOption) => void;
}

const TIME_FILTER_OPTIONS = [
  { value: '24h' as const, label: 'Last 24 hours' },
  { value: '3d' as const, label: 'Last 3 days' },
  { value: '1w' as const, label: 'Last week' },
  { value: '2w' as const, label: 'Last 2 weeks' },
] as const;

const getTimeFilterLabel = (option: TimeFilterOption): string => {
  if (!option) return 'All time';
  return TIME_FILTER_OPTIONS.find(o => o.value === option)?.label || 'All time';
};

export default function QuickTimeFilter({ selected, onSelect }: QuickTimeFilterProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="relative gap-2">
          <Clock className="h-4 w-4" />
          <span className="font-medium">{getTimeFilterLabel(selected)}</span>
          {selected && (
            <Badge variant="secondary" className="h-5 w-5 p-0 flex items-center justify-center">
              <Check className="h-3 w-3" />
            </Badge>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56 z-[1000]">
        <DropdownMenuItem
          onClick={() => onSelect(null)}
          className="flex items-center justify-between cursor-pointer"
        >
          <span>All time</span>
          {!selected && <Check className="h-4 w-4 text-primary" />}
        </DropdownMenuItem>
        {TIME_FILTER_OPTIONS.map((option) => (
          <DropdownMenuItem
            key={option.value}
            onClick={() => onSelect(option.value)}
            className="flex items-center justify-between cursor-pointer"
          >
            <span>{option.label}</span>
            {selected === option.value && <Check className="h-4 w-4 text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
