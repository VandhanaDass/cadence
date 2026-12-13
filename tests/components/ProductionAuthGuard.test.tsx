import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/context/AuthContext';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { ThemeProvider } from '@/context/ThemeContext';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { SettingsPage } from '@/pages/app/SettingsPage';
import { ProtectedRoute } from '@/App';

vi.mock('@/lib/env', async () => {
  const actual = await vi.importActual<typeof import('@/lib/env')>('@/lib/env');
  return {
    ...actual,
    isSupabaseConfigured: false,
    isProductionMissingSupabase: true,
    supabaseConfigError:
      'Supabase authentication is not configured for this production deployment.',
  };
});

describe('Production missing Supabase configuration guard & Demo fallback', () => {
  it('blocks ProtectedRoute when production Supabase env vars are missing', () => {
    render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter initialEntries={['/home']}>
                <Routes>
                  <Route
                    path="/home"
                    element={
                      <ProtectedRoute>
                        <h1>Secret Dashboard</h1>
                      </ProtectedRoute>
                    }
                  />
                </Routes>
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    expect(screen.queryByText('Secret Dashboard')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Authentication Configuration Required');
    expect(screen.getByRole('alert')).toHaveTextContent(/not configured for this production/i);
  });

  it('refuses local fallback saves on SettingsPage when production Supabase credentials are missing', async () => {
    render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter initialEntries={['/settings']}>
                <SettingsPage />
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/not configured for this production/i)
    );
  });
});
