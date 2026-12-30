import {
  ACCESS_TOKEN_KEY,
  AUTH_FRONTEND_ORIGIN,
  capturePasswordResetToken,
  createOnboardedUser,
  expirePasswordReset,
  expect,
  fillSignupForm,
  getMeViaApi,
  loginThroughUi,
  loginViaApi,
  makeUniqueUser,
  makeUniqueUsername,
  readStoredTokens,
  refreshViaApi,
  requestPasswordResetViaApi,
  seedSession,
  signUpViaApi,
  submitLogin,
  submitSignup,
  test,
} from './fixtures';

test.describe('Registration & validation', () => {
  test('shows client-side validation errors for empty and invalid signup input', async ({ page }) => {
    const signupRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/auth/signup')) signupRequests.push(request.url());
    });

    await page.goto('/signup');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Get started for free');

    await page.getByRole('button', { name: 'Create Account' }).click();

    for (const message of [
      'Full name is required.',
      'Username is required.',
      'Email address is required.',
      'Password is required.',
      'Please confirm your password.',
      'Please accept the Terms of Service and Privacy Policy.',
    ]) {
      await expect(page.getByText(message, { exact: true })).toBeVisible();
    }
    await expect(page).toHaveURL(/\/signup$/);

    await page.getByLabel('Full name').fill('A');
    await page.getByLabel('Username').fill('ab');
    await page.getByLabel('Email address').fill('not-an-email');
    await page.getByLabel('Password', { exact: true }).fill('short');
    await page.getByLabel('Confirm password', { exact: true }).fill('different');
    await page.getByRole('button', { name: 'Create Account' }).click();

    for (const message of [
      'Full name must be at least 2 characters.',
      'Username must be 3-24 lowercase letters, numbers, or underscores.',
      'Enter a valid email address.',
      'Password must be at least 8 characters long.',
      'Passwords do not match.',
      'Please accept the Terms of Service and Privacy Policy.',
    ]) {
      await expect(page.getByText(message, { exact: true })).toBeVisible();
    }
    expect(signupRequests).toEqual([]);
    const stored = await readStoredTokens(page);
    expect(stored.local.accessToken).toBeNull();
    expect(stored.session.accessToken).toBeNull();

    // Username input is normalized to the backend-compatible charset and length.
    await page.getByLabel('Username').fill('Bad.Name-1');
    await expect(page.getByLabel('Username')).toHaveValue('badname1');
    await page.getByLabel('Username').fill('a'.repeat(30));
    await expect(page.getByLabel('Username')).toHaveValue('a'.repeat(24));
  });

  test('registers a new account and redirects to onboarding', async ({ page }) => {
    const user = makeUniqueUser({ fullName: 'New Registrant' });

    await page.goto('/signup');
    await fillSignupForm(page, user, { acceptTerms: true });
    await submitSignup(page, 201);

    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByText('Step 1 of 5')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Your music. Your people. Your moments.'
    );

    const stored = await readStoredTokens(page);
    expect(stored.local.accessToken).toBeTruthy();
    expect(stored.local.refreshToken).toBeTruthy();
    expect(stored.session.accessToken).toBeNull();
    expect(stored.session.refreshToken).toBeNull();

    const me = await getMeViaApi(stored.local.accessToken!);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(user.email);
    expect(me.body.user.profile.onboardingCompleted).toBe(false);
    expect(me.body.user.profile.username).toBe(user.username);
  });

  test('rejects duplicate email and duplicate username registration', async ({ page }) => {
    const existing = makeUniqueUser({ fullName: 'Existing Listener' });
    await signUpViaApi(existing);

    await page.goto('/signup');

    const duplicateEmail = makeUniqueUser({ email: existing.email });
    await fillSignupForm(page, duplicateEmail, { acceptTerms: true });
    await submitSignup(page, 409);
    await expect(page.getByRole('alert')).toHaveText('An account with this email already exists.');
    await expect(page).toHaveURL(/\/signup$/);
    let stored = await readStoredTokens(page);
    expect(stored.local.accessToken).toBeNull();
    expect(stored.session.accessToken).toBeNull();

    const duplicateUsername = makeUniqueUser({ username: existing.username });
    await page.getByLabel('Email address').fill(duplicateUsername.email);
    await page.getByLabel('Username').fill(existing.username);
    await submitSignup(page, 409);
    await expect(page.getByRole('alert')).toHaveText('That username is already taken.');
    await expect(page).toHaveURL(/\/signup$/);
    stored = await readStoredTokens(page);
    expect(stored.local.accessToken).toBeNull();
    expect(stored.session.accessToken).toBeNull();
  });
});

test.describe('Login, logout & session', () => {
  test('rejects invalid credentials and signs in with valid credentials', async ({ page }) => {
    const { user } = await createOnboardedUser({ fullName: 'Login Tester' });

    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Log in to your account');

    await loginThroughUi(page, `missing_${user.email}`, 'WrongPassword123!', 401);
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password.');
    await expect(page).toHaveURL(/\/login$/);
    let stored = await readStoredTokens(page);
    expect(stored.local.accessToken).toBeNull();

    await loginThroughUi(page, user.email, 'WrongPassword123!', 401);
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password.');
    await expect(page).toHaveURL(/\/login$/);
    stored = await readStoredTokens(page);
    expect(stored.local.accessToken).toBeNull();

    await loginThroughUi(page, user.email, user.password, 200);
    // GuestOnlyRoute redirects an authenticated, onboarded user to /dashboard.
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Login Tester'
    );
    stored = await readStoredTokens(page);
    expect(stored.local.accessToken).toBeTruthy();
    expect(stored.local.refreshToken).toBeTruthy();
  });

  test('logs out, clears tokens, and revokes the refresh token', async ({ page }) => {
    const { session } = await createOnboardedUser({ fullName: 'Logout Tester' });
    await seedSession(page, session);
    await page.goto('/home');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Logout Tester'
    );

    const before = await readStoredTokens(page);
    expect(before.local.refreshToken).toBeTruthy();
    const refreshToken = before.local.refreshToken!;

    const [logoutResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().endsWith('/api/auth/logout') && res.request().method() === 'POST'
      ),
      page.getByRole('button', { name: 'Sign out' }).click(),
    ]);
    expect(logoutResponse.status()).toBe(200);

    await expect(page).toHaveURL(/\/login$/);
    expect(new URL(page.url()).search).toBe('');
    const after = await readStoredTokens(page);
    expect(after.local).toEqual({ accessToken: null, refreshToken: null, persistence: null });
    expect(after.session).toEqual({ accessToken: null, refreshToken: null, persistence: null });

    const refresh = await refreshViaApi(refreshToken);
    expect(refresh.status).toBe(401);
    expect(refresh.body.error).toBe('refresh_token_revoked');

    await page.goto('/home');
    await expect(page).toHaveURL(/\/login\?redirect=%2Fhome$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Log in to your account');
  });

  test('persists remembered sessions across reload and rotates tokens on refresh', async ({ page }) => {
    const { user } = await createOnboardedUser({ fullName: 'Session Tester' });

    await page.goto('/login');
    await loginThroughUi(page, user.email, user.password, 200);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Session Tester'
    );

    const initial = await readStoredTokens(page);
    expect(initial.local.accessToken).toBeTruthy();
    expect(initial.local.refreshToken).toBeTruthy();
    expect(initial.local.persistence).toBeNull();
    expect(initial.session.accessToken).toBeNull();
    expect(initial.session.refreshToken).toBeNull();

    // A regular reload with a valid access token keeps the same token pair.
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Session Tester'
    );
    const afterReload = await readStoredTokens(page);
    expect(afterReload.local.accessToken).toBe(initial.local.accessToken);
    expect(afterReload.local.refreshToken).toBe(initial.local.refreshToken);

    // Simulate an expired/corrupted access token while keeping a valid refresh token.
    await page.evaluate(
      ({ key }) => window.localStorage.setItem(key, 'invalid.expired.access-token'),
      { key: ACCESS_TOKEN_KEY }
    );

    const [refreshResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().endsWith('/api/auth/refresh') && res.request().method() === 'POST'
      ),
      page.reload(),
    ]);
    expect(refreshResponse.status()).toBe(200);

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Session Tester'
    );

    const refreshed = await readStoredTokens(page);
    expect(refreshed.local.accessToken).toBeTruthy();
    expect(refreshed.local.accessToken).not.toBe(initial.local.accessToken);
    expect(refreshed.local.accessToken).not.toBe('invalid.expired.access-token');
    expect(refreshed.local.refreshToken).toBeTruthy();
    expect(refreshed.local.refreshToken).not.toBe(initial.local.refreshToken);
    expect(refreshed.session.accessToken).toBeNull();
    expect(refreshed.session.refreshToken).toBeNull();

    const me = await getMeViaApi(refreshed.local.accessToken!);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(user.email);

    // A subsequent reload uses the rotated valid access token without refreshing again.
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Session Tester'
    );
    const afterSecondReload = await readStoredTokens(page);
    expect(afterSecondReload.local.accessToken).toBe(refreshed.local.accessToken);
    expect(afterSecondReload.local.refreshToken).toBe(refreshed.local.refreshToken);
  });

  test('keeps unremembered sessions in session storage only', async ({ page, context }) => {
    const { user } = await createOnboardedUser({ fullName: 'Tab Session Tester' });

    await page.goto('/login');
    await page.getByRole('checkbox').uncheck();
    await loginThroughUi(page, user.email, user.password, 200);

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Tab Session Tester'
    );

    const stored = await readStoredTokens(page);
    expect(stored.local.accessToken).toBeNull();
    expect(stored.local.refreshToken).toBeNull();
    expect(stored.session.accessToken).toBeTruthy();
    expect(stored.session.refreshToken).toBeTruthy();
    expect(stored.session.persistence).toBe('session');

    // Reloading the same tab keeps the session alive.
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Tab Session Tester'
    );

    // A new tab has its own sessionStorage and no localStorage tokens.
    const newTab = await context.newPage();
    await newTab.goto('/home');
    await expect(newTab).toHaveURL(/\/login\?redirect=%2Fhome$/);
    await newTab.close();
  });
});

test.describe('Protected routes & redirects', () => {
  test('redirects protected routes to login with a return URL and preserves query and hash after login', async ({
    page,
  }) => {
    const { user } = await createOnboardedUser({ fullName: 'Redirect Tester' });

    await page.goto('/onboarding');
    await expect(page).toHaveURL(/\/login\?redirect=%2Fonboarding$/);

    await page.goto('/dashboard?from=e2e#queue');
    await expect(page).toHaveURL(/\/login\?redirect=%2Fdashboard%3Ffrom%3De2e%23queue$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Log in to your account');

    await loginThroughUi(page, user.email, user.password, 200);
    await expect(page).toHaveURL(/\/dashboard\?from=e2e#queue$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Redirect Tester'
    );
  });

  test('ignores unsafe redirect targets after login', async ({ page }) => {
    const { user } = await createOnboardedUser({ fullName: 'Safe Redirect Tester' });

    await page.goto('/login?redirect=//evil.example/phish');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Log in to your account');

    await loginThroughUi(page, user.email, user.password, 200);
    await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:4182\/dashboard$/);
    expect(new URL(page.url()).origin).toBe(AUTH_FRONTEND_ORIGIN);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Safe Redirect Tester'
    );
  });
});

test.describe('Onboarding & dashboard access', () => {
  test('completes onboarding from signup and unlocks the dashboard', async ({ page }) => {
    const takenUser = makeUniqueUser({ fullName: 'Taken Handle' });
    await signUpViaApi(takenUser);

    const user = makeUniqueUser({ fullName: 'Ava E2E' });
    await page.goto('/signup');
    await fillSignupForm(page, user, { acceptTerms: true });
    await submitSignup(page, 201);
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByText('Step 1 of 5')).toBeVisible();

    // An authenticated user who has not finished onboarding is sent back to onboarding.
    await page.goto('/login');
    await expect(page).toHaveURL(/\/onboarding$/);

    await page.getByRole('button', { name: 'Set Up My Profile' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Claim your username & profile'
    );
    await expect(page.getByLabel('Display name')).toHaveValue(user.fullName);
    await expect(page.getByLabel('Username')).toHaveValue(user.username);

    await page.getByLabel('Display name').fill('Ava E2E');
    await page.getByLabel('Username').fill(takenUser.username);

    const [takenCheck] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/auth/username-available')),
      page.getByRole('button', { name: 'Continue' }).click(),
    ]);
    expect(takenCheck.status()).toBe(200);
    expect((await takenCheck.json()) as { available: boolean }).toMatchObject({ available: false });
    await expect(page.getByRole('alert')).toContainText(
      'That username is already taken. Please pick another handle.'
    );

    const onboardingUsername = makeUniqueUsername();
    await page.getByLabel('Username').fill(onboardingUsername);
    const [availableCheck] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/auth/username-available')),
      page.getByRole('button', { name: 'Continue' }).click(),
    ]);
    expect(availableCheck.status()).toBe(200);
    expect((await availableCheck.json()) as { available: boolean }).toMatchObject({
      available: true,
    });
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Pick your music interests'
    );

    for (const genre of ['Electronic', 'Indie']) {
      const button = page.getByRole('button', { name: genre, exact: true });
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
    }
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Choose your social privacy defaults'
    );

    const listeningSwitch = page.getByRole('switch', { name: 'Show listening activity' });
    await expect(listeningSwitch).toHaveAttribute('aria-checked', 'true');
    await listeningSwitch.click();
    await expect(listeningSwitch).toHaveAttribute('aria-checked', 'false');

    await page.getByRole('button', { name: 'Review & Finish' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'You are ready to tune in, Ava E2E!'
    );
    await expect(page.getByText(`@${onboardingUsername}`)).toBeVisible();
    await expect(page.getByText(/2 genres selected/)).toBeVisible();
    await expect(page.getByText(/Listening activity:\s*Private/)).toBeVisible();

    const [onboardingResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().endsWith('/api/onboarding') && res.request().method() === 'POST'
      ),
      page.getByRole('button', { name: 'Enter Cadence Dashboard' }).click(),
    ]);
    expect(onboardingResponse.status()).toBe(200);

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Ava E2E'
    );

    const stored = await readStoredTokens(page);
    expect(stored.local.accessToken).toBeTruthy();
    const me = await getMeViaApi(stored.local.accessToken!);
    expect(me.status).toBe(200);
    expect(me.body.user.profile).toMatchObject({
      displayName: 'Ava E2E',
      username: onboardingUsername,
      onboardingCompleted: true,
    });
    expect(me.body.user.profile.favoriteGenres).toEqual(
      expect.arrayContaining(['Electronic', 'Indie'])
    );
    expect(me.body.user.settings.showListeningActivity).toBe(false);

    // Persisted onboarding state survives a reload and redirects guest-only routes to the dashboard.
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Ava E2E'
    );
    await page.goto('/login');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Ava E2E'
    );
  });
});

test.describe('Password recovery', () => {
  test('validates forgot-password input and returns the same response for unknown emails', async ({
    page,
  }) => {
    const { user } = await createOnboardedUser({ fullName: 'Recovery Tester' });

    await page.goto('/forgot-password');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Forgot your password?'
    );

    await page.getByRole('button', { name: 'Send Reset Link' }).click();
    await expect(page.getByText('Email address is required.', { exact: true })).toBeVisible();

    await page.getByLabel('Email address').fill('not-an-email');
    await page.getByRole('button', { name: 'Send Reset Link' }).click();
    await expect(page.getByText('Enter a valid email address.', { exact: true })).toBeVisible();

    await page.getByLabel('Email address').fill(user.email);
    const [knownResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().endsWith('/api/auth/forgot-password') && res.request().method() === 'POST'
      ),
      page.getByRole('button', { name: 'Send Reset Link' }).click(),
    ]);
    expect(knownResponse.status()).toBe(200);
    await expect(
      page.getByText(/If an account matches that email, password reset instructions have been sent/)
    ).toBeVisible();

    const unknownEmail = `unknown_${user.email}`;
    await page.getByLabel('Email address').fill(unknownEmail);
    const [unknownResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().endsWith('/api/auth/forgot-password') && res.request().method() === 'POST'
      ),
      page.getByRole('button', { name: 'Send Reset Link' }).click(),
    ]);
    expect(unknownResponse.status()).toBe(200);
    await expect(
      page.getByText(/If an account matches that email, password reset instructions have been sent/)
    ).toBeVisible();

    const knownToken = await capturePasswordResetToken(user.email);
    expect(knownToken.status).toBe(200);
    expect(knownToken.body.token).toMatch(/^[A-Za-z0-9_-]{32,}$/);

    const unknownToken = await capturePasswordResetToken(unknownEmail);
    expect(unknownToken.status).toBe(404);
    expect(unknownToken.body.error).toBe('user_not_found');
  });

  test('resets the password through the recovery test double and signs in with the new password', async ({
    page,
  }) => {
    const { user } = await createOnboardedUser({ fullName: 'Reset Tester' });
    const newPassword = 'NewE2ePassword456!';

    await page.goto('/forgot-password');
    await page.getByLabel('Email address').fill(user.email);
    const [forgotResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().endsWith('/api/auth/forgot-password') && res.request().method() === 'POST'
      ),
      page.getByRole('button', { name: 'Send Reset Link' }).click(),
    ]);
    expect(forgotResponse.status()).toBe(200);
    await expect(
      page.getByText(/If an account matches that email, password reset instructions have been sent/)
    ).toBeVisible();

    const captured = await capturePasswordResetToken(user.email);
    expect(captured.status).toBe(200);
    const resetToken = captured.body.token!;
    expect(resetToken.length).toBeGreaterThanOrEqual(32);

    // Reset links must work for signed-out visitors in backend mode.
    await page.goto(`/reset-password?token=${encodeURIComponent(resetToken)}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Choose a new password');
    await expect(page.getByLabel('New password', { exact: true })).toBeVisible();

    const resetRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/api/auth/reset-password')) resetRequests.push(request.url());
    });

    // Client-side validation prevents invalid reset submissions.
    await page.getByRole('button', { name: 'Update Password' }).click();
    await expect(page.getByText('Password is required.', { exact: true })).toBeVisible();
    await expect(page.getByText('Please confirm your password.', { exact: true })).toBeVisible();

    await page.getByLabel('New password', { exact: true }).fill('short');
    await page.getByLabel('Confirm new password', { exact: true }).fill('short');
    await page.getByRole('button', { name: 'Update Password' }).click();
    await expect(
      page.getByText('Password must be at least 8 characters long.', { exact: true })
    ).toBeVisible();

    await page.getByLabel('New password', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirm new password', { exact: true }).fill('DifferentPass789!');
    await page.getByRole('button', { name: 'Update Password' }).click();
    await expect(page.getByText('Passwords do not match.', { exact: true })).toBeVisible();
    expect(resetRequests).toEqual([]);

    await page.getByLabel('Confirm new password', { exact: true }).fill(newPassword);
    const [resetResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().endsWith('/api/auth/reset-password') && res.request().method() === 'POST'
      ),
      page.getByRole('button', { name: 'Update Password' }).click(),
    ]);
    expect(resetResponse.status()).toBe(200);
    expect(resetRequests.length).toBe(1);

    await expect(
      page.getByText(/Password updated! Redirecting you to the login screen/)
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login$/, { timeout: 5_000 });

    const afterReset = await readStoredTokens(page);
    expect(afterReset.local.accessToken).toBeNull();
    expect(afterReset.local.refreshToken).toBeNull();
    expect(afterReset.session.accessToken).toBeNull();
    expect(afterReset.session.refreshToken).toBeNull();

    await loginThroughUi(page, user.email, user.password, 401);
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password.');

    await page.getByLabel('Password', { exact: true }).fill(newPassword);
    await submitLogin(page, 200);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Welcome back, Reset Tester'
    );
  });

  test('shows a safe error for invalid or expired reset tokens', async ({ page }) => {
    const { user } = await createOnboardedUser({ fullName: 'Expired Token Tester' });

    const requested = await requestPasswordResetViaApi(user.email);
    expect(requested.status).toBe(200);
    const captured = await capturePasswordResetToken(user.email);
    expect(captured.status).toBe(200);
    const resetToken = captured.body.token!;

    const expired = await expirePasswordReset(user.email);
    expect(expired.status).toBe(200);

    await page.goto(`/reset-password?token=${encodeURIComponent(resetToken)}`);
    await expect(page.getByLabel('New password', { exact: true })).toBeVisible();
    await page.getByLabel('New password', { exact: true }).fill('NewE2ePassword789!');
    await page.getByLabel('Confirm new password', { exact: true }).fill('NewE2ePassword789!');

    const [expiredResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().endsWith('/api/auth/reset-password') && res.request().method() === 'POST'
      ),
      page.getByRole('button', { name: 'Update Password' }).click(),
    ]);
    expect(expiredResponse.status()).toBe(400);
    expect((await expiredResponse.json()) as { error: string }).toMatchObject({
      error: 'invalid_reset_token',
    });
    await expect(page.getByRole('alert')).toHaveText(
      'Password reset token is invalid or expired.'
    );
    await expect(page).toHaveURL(/\/reset-password\?token=/);

    const invalidToken = 'a'.repeat(48);
    await page.goto(`/reset-password?token=${invalidToken}`);
    await expect(page.getByLabel('New password', { exact: true })).toBeVisible();
    await page.getByLabel('New password', { exact: true }).fill('NewE2ePassword789!');
    await page.getByLabel('Confirm new password', { exact: true }).fill('NewE2ePassword789!');

    const [invalidResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().endsWith('/api/auth/reset-password') && res.request().method() === 'POST'
      ),
      page.getByRole('button', { name: 'Update Password' }).click(),
    ]);
    expect(invalidResponse.status()).toBe(400);
    expect((await invalidResponse.json()) as { error: string }).toMatchObject({
      error: 'invalid_reset_token',
    });
    await expect(page.getByRole('alert')).toHaveText(
      'Password reset token is invalid or expired.'
    );

    // Failed resets did not change the account password.
    const stillOldPassword = await loginViaApi(user.email, user.password);
    expect(stillOldPassword.user.email).toBe(user.email);
  });

  test('shows safe guidance without a reset token and allows backend token links while signed out', async ({
    page,
  }) => {
    await page.goto(
      '/reset-password?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
    );
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Choose a new password');
    await expect(page.getByRole('alert')).toHaveText(
      'This verification or password reset link has expired. Please request a fresh link.'
    );

    await page.goto('/reset-password');
    await expect(page.getByRole('alert')).toHaveText(
      'Open this page from a valid Supabase password recovery link sent to your email, or request a fresh reset email below.'
    );
    await expect(page.getByRole('link', { name: 'Request Password Reset Link' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Update Password' })).toHaveCount(0);
    await expect(page.getByLabel('New password', { exact: true })).toHaveCount(0);

    await page.goto('/reset-password?token=example-token-1234567890');
    await expect(page.getByLabel('New password', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Update Password' })).toBeVisible();
  });
});
