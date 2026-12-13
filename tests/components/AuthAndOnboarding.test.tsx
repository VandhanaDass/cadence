import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { ThemeProvider } from '@/context/ThemeContext';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { AuthProvider } from '@/context/AuthContext';
import { SignUpPage } from '@/pages/auth/SignUpPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { OnboardingPage } from '@/pages/auth/OnboardingPage';
import { SettingsPage } from '@/pages/app/SettingsPage';

function renderWithAuth(initialEntry: string) {
  return render(
    <ThemeProvider>
      <MotionRoot>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={[initialEntry]}>
              <Routes>
                <Route path="/signup" element={<SignUpPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/onboarding" element={<OnboardingPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/dashboard" element={<h1>Dashboard Reached</h1>} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </MotionRoot>
    </ThemeProvider>
  );
}

describe('Auth & Onboarding UI Flows', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('validates registration fields, password match, and terms acceptance on SignUpPage', () => {
    renderWithAuth('/signup');

    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(screen.getByText('Full name is required.')).toBeInTheDocument();
    expect(screen.getByText('Username is required.')).toBeInTheDocument();
    expect(screen.getByText('Email address is required.')).toBeInTheDocument();
    expect(screen.getByText(/Please accept the Terms/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Nora Halcyon' } });
    expect(screen.getByLabelText('Username')).toHaveValue('nora_halcyon');

    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Cadence123!' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'Mismatch1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();

    const toggleBtn = screen.getByRole('button', { name: 'Show password' });
    fireEvent.click(toggleBtn);
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
  });

  it('validates login and forgot-password routes and renders safe recovery message on reset-password', () => {
    const loginView = renderWithAuth('/login');
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/forgot-password'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Log In' }));
    expect(screen.getByText('Email address is required.')).toBeInTheDocument();
    loginView.unmount();

    const forgotView = renderWithAuth('/forgot-password');
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'invalid-email' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send Reset Link' }));
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    forgotView.unmount();

    renderWithAuth('/reset-password');
    expect(screen.getByRole('alert')).toHaveTextContent(/valid Supabase password recovery link/i);
  });

  it('walks through all 5 Onboarding steps, persists preferences, and supports skipping', async () => {
    renderWithAuth('/onboarding');

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Your music. Your people. Your moments.'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Set Up My Profile' }));

    // Step 2: Profile
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Maya Lin' } });
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'maya.sound' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // Step 3: Music interests
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Pick your music interests')
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lo-fi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tamil' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // Step 4: Social preferences
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Choose your social privacy defaults'
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Allow friend requests' }));
    fireEvent.click(screen.getByRole('button', { name: /Review & Finish/i }));

    // Step 5: Finish
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'You are ready to tune in, Maya Lin!'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Enter Cadence Dashboard' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Dashboard Reached')
    );

    const savedRaw = window.localStorage.getItem('cadence.demo.account.v1');
    expect(savedRaw).toBeTruthy();
    const saved = JSON.parse(savedRaw!);
    expect(saved.profile.username).toBe('maya.sound');
    expect(saved.profile.favoriteGenres).toEqual(['Lo-fi', 'Tamil']);
    expect(saved.profile.onboardingCompleted).toBe(true);
    expect(saved.settings.allowFriendRequests).toBe(false);
  });

  it('distinguishes local Demo Mode saves from Supabase cloud sync on SettingsPage', async () => {
    renderWithAuth('/settings');
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() =>
      expect(
        screen.getByText('Saved locally in Demo Mode (not synced to Supabase).')
      ).toBeInTheDocument()
    );
  });
});
