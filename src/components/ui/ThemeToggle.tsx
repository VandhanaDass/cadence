import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemeMode } from '@/context/ThemeContext';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './DropdownMenu';
import { cn } from '@/lib/cn';

const MODE_OPTIONS: { value: ThemeMode; label: string; icon: typeof Moon }[] = [
  { value: 'dark', label: 'Dark (Obsidian)', icon: Moon },
  { value: 'light', label: 'Light (Ivory)', icon: Sun },
  { value: 'system', label: 'System Preference', icon: Monitor },
];

/**
 * Accessible dropdown theme switcher supporting Dark, Light, and System themes.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { themeMode, resolvedTheme, setThemeMode } = useTheme();

  const ActiveIcon =
    themeMode === 'system' ? Monitor : resolvedTheme === 'light' ? Sun : Moon;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Change color theme (current: ${themeMode})`}
          title={`Theme: ${themeMode}`}
          className={cn(
            'inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-2.5 text-xs font-medium text-[var(--cadence-text)] transition hover:bg-[var(--cadence-surface-hover)] cursor-pointer',
            className
          )}
        >
          <ActiveIcon className="h-4 w-4 text-[var(--cadence-accent-primary)]" aria-hidden="true" />
          <span className="hidden xl:inline capitalize">{themeMode}</span>
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Theme Mode</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {MODE_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = themeMode === opt.value;
          return (
            <DropdownMenuItem
              key={opt.value}
              onClick={() => setThemeMode(opt.value)}
              className={cn(active && 'bg-[var(--cadence-accent-soft)] font-semibold')}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="flex-1">{opt.label}</span>
              {active && <span className="text-[10px] uppercase">Active</span>}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
