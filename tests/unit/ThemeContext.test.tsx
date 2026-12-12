import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_STORAGE_KEY, ThemeProvider, useTheme } from '@/context/ThemeContext';

function ThemeProbe() {
  const { themeMode, resolvedTheme, setThemeMode, cycleTheme } = useTheme();
  return (
    <div>
      <span data-testid="mode">{themeMode}</span>
      <span data-testid="resolved">{resolvedTheme}</span>
      <button type="button" onClick={() => setThemeMode('light')}>
        Light
      </button>
      <button type="button" onClick={() => setThemeMode('system')}>
        System
      </button>
      <button type="button" onClick={cycleTheme}>
        Cycle
      </button>
    </div>
  );
}

describe('ThemeProvider', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('light', 'dark');
  });

  it('defaults to dark and persists manual light/system changes to localStorage', () => {
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    expect(screen.getByTestId('mode')).toHaveTextContent('dark');
    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    act(() => {
      screen.getByText('Light').click();
    });

    expect(screen.getByTestId('mode')).toHaveTextContent('light');
    expect(screen.getByTestId('resolved')).toHaveTextContent('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.classList.contains('light')).toBe(true);

    act(() => {
      screen.getByText('Cycle').click();
    });
    expect(screen.getByTestId('mode')).toHaveTextContent('system');
  });

  it('responds dynamically to OS prefers-color-scheme changes in system mode', () => {
    let listener: ((event: MediaQueryListEvent) => void) | null = null;
    let prefersDark = false;

    const matchMediaSpy = vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query.includes('dark') ? prefersDark : !prefersDark,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: (_type: string, cb: EventListenerOrEventListenerObject) => {
        if (typeof cb === 'function') {
          listener = cb as (event: MediaQueryListEvent) => void;
        }
      },
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));

    window.localStorage.setItem(THEME_STORAGE_KEY, 'system');

    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    expect(screen.getByTestId('resolved')).toHaveTextContent('light');

    act(() => {
      prefersDark = true;
      listener?.({ matches: true } as MediaQueryListEvent);
    });

    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
    matchMediaSpy.mockRestore();
  });
});
