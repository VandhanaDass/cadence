import { expect, test } from '@playwright/test';

test.describe('Cadence E2E Critical Flows', () => {
  test('landing page and auth pages render without console or page errors', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('real-time sync');

    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Log in');

    await page.goto('/signup');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Get started');

    expect(pageErrors).toEqual([]);
  });

  test('home dashboard, discovery playback, and cross-route audio persistence', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Welcome back');
    await expect(page.getByText('Recently Played')).toBeVisible();
    await expect(page.getByText('Recommended Music')).toBeVisible();
    await expect(page.getByText('Popular Playlists')).toBeVisible();
    await expect(page.getByText('Active Listening Rooms')).toBeVisible();
    await expect(page.getByText('Friends Activity')).toBeVisible();

    await page.goto('/discover');
    await page.getByRole('button', { name: 'Play Moonlit Cassette' }).click();
    const miniPlayer = page.getByTestId('mini-player');
    await expect(miniPlayer.getByRole('button', { name: 'Pause' })).toBeVisible();

    // Navigate while playing and verify mini-player remains active
    await page.getByRole('link', { name: 'Player', exact: true }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Music Player');
    await expect(miniPlayer.getByRole('button', { name: 'Pause' })).toBeVisible();
  });

  test('playlist CRUD and favourites persist across page reload', async ({ page }) => {
    await page.goto('/playlists');
    await page.getByRole('button', { name: 'Create Playlist' }).click();
    await page.getByLabel('Playlist name').fill('Playwright Mix');
    await page.getByRole('button', { name: 'Save Playlist' }).click();

    await expect(page.getByRole('heading', { level: 1 })).toContainText('Playwright Mix');
    await page.getByRole('button', { name: 'Add Moonlit Cassette to Playwright Mix' }).click();
    await expect(page.getByText('1 track')).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Playwright Mix');
    await expect(page.getByRole('main').getByText('Moonlit Cassette')).toBeVisible();

    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm Delete' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('My Playlists');
  });

  test('two tabs synchronize listening room playback and chat messages', async ({ context }) => {
    const hostPage = await context.newPage();
    const memberPage = await context.newPage();

    await hostPage.goto('/rooms/demo-midnight-lofi?name=HostA');
    await memberPage.goto('/rooms/demo-midnight-lofi?role=member&name=MemberB');

    // Member controls are read-only (demo-midnight-lofi starts playing)
    await expect(memberPage.getByRole('button', { name: /Room (play|pause)/ })).toBeDisabled();

    // Host pauses playback -> member syncs to Room play; host resumes -> member syncs to Room pause
    await hostPage.getByRole('button', { name: 'Room pause' }).click();
    await expect(memberPage.getByRole('button', { name: 'Room play' })).toBeVisible();
    await hostPage.getByRole('button', { name: 'Room play' }).click();
    await expect(memberPage.getByRole('button', { name: 'Room pause' })).toBeVisible();

    // Host sends chat message -> member sees it
    await hostPage.getByLabel('Room chat message').fill('Playwright live sync test!');
    await hostPage.getByRole('button', { name: 'Send message' }).click();
    await expect(memberPage.getByText('Playwright live sync test!')).toBeVisible();
  });

  test('watch party validates URLs and syncs between tabs on mobile & desktop', async ({ context }) => {
    const hostPage = await context.newPage();
    const viewerPage = await context.newPage();

    await hostPage.goto('/watch/demo-party?name=HostA');
    await viewerPage.goto('/watch/demo-party?role=member&name=ViewerB');

    await hostPage.getByLabel('YouTube video URL').fill('https://invalid-site.example/video');
    await hostPage.getByRole('button', { name: 'Load Video' }).click();
    await expect(
      hostPage.getByRole('alert').filter({ hasText: 'Unsupported or invalid URL' })
    ).toBeVisible();

    await hostPage.getByLabel('YouTube video URL').fill('https://youtu.be/dQw4w9WgXcQ');
    await hostPage.getByRole('button', { name: 'Load Video' }).click();
    await expect(viewerPage.getByText('dQw4w9WgXcQ', { exact: true }).first()).toBeVisible();

    // Mobile overflow check
    await hostPage.setViewportSize({ width: 390, height: 844 });
    const overflow = await hostPage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);
  });

  test('theme modes persist across reload and layouts have no horizontal overflow across viewports', async ({
    page,
  }) => {
    await page.goto('/home');

    // Switch Dark -> Light and verify persistence across refresh
    await page.getByRole('button', { name: /Change color theme/i }).click();
    await page.getByRole('menuitem', { name: /Light \(Ivory\)/i }).click();
    await expect(page.locator('html')).toHaveClass(/light/);

    await page.reload();
    await expect(page.locator('html')).toHaveClass(/light/);

    // Switch to System mode using keyboard Escape / interaction check
    await page.getByRole('button', { name: /Change color theme/i }).click();
    await page.getByRole('menuitem', { name: /System Preference/i }).click();
    const persistedMode = await page.evaluate(() =>
      window.localStorage.getItem('cadence.theme.mode')
    );
    expect(persistedMode).toBe('system');

    // Keyboard Tab navigation moves focus visibly to an interactive element
    await page.keyboard.press('Tab');
    const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? '');
    expect(['A', 'BUTTON', 'INPUT']).toContain(activeTag);

    // Check responsive breakpoints: small mobile, large mobile, tablet, laptop, wide desktop
    const viewports = [
      { width: 360, height: 740 },
      { width: 430, height: 932 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
      { width: 1536, height: 900 },
    ];
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);
    }
  });

  test('auth recovery routes and 5-step onboarding wizard work cleanly across viewports', async ({
    page,
  }) => {
    await page.goto('/forgot-password');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Forgot your password');

    await page.goto('/reset-password');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Choose a new password');

    await page.goto('/onboarding');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Your music. Your people. Your moments.'
    );
    await page.getByRole('button', { name: 'Set Up My Profile' }).click();

    await page.getByLabel('Display name').fill('Cadence Tester');
    await page.getByLabel('Username').fill('cadence_e2e');
    await page.getByRole('button', { name: 'Continue' }).click();

    await page.getByRole('button', { name: 'Electronic' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();

    await page.getByRole('button', { name: /Review & Finish/i }).click();
    await page.getByRole('button', { name: 'Enter Cadence Dashboard' }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Welcome back');

    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);
  });

  test('home dashboard and discover multi-entity debounced search across viewports', async ({
    page,
  }) => {
    await page.goto('/home');
    await expect(page.getByText('Popular Genres')).toBeVisible();
    await expect(page.getByText('Popular Artists')).toBeVisible();
    await expect(page.getByText('Discover Together')).toBeVisible();

    await page.goto('/discover');
    await page.getByLabel('Filter discovery tracks').fill('Nora Halcyon');
    await expect(page.getByText(/Matching Tracks \(1\)/)).toBeVisible();
    await expect(page.getByText('Glass Horizon')).toBeVisible();

    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(page.getByLabel('Filter discovery tracks')).toHaveValue('');

    await page.getByRole('button', { name: 'Synthwave', exact: true }).first().click();
    await expect(page.getByText('Orbital Drift')).toBeVisible();

    const viewports = [
      { width: 360, height: 740 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
      { width: 1536, height: 900 },
    ];
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);
    }
  });

  test('expanded player controls, visualizer, queue reorder/clear/restore across viewports', async ({
    page,
  }) => {
    await page.goto('/player');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Music Player');

    await page.getByRole('button', { name: 'Play', exact: true }).first().click();
    await expect(page.getByTestId('mini-player').getByRole('button', { name: 'Pause' })).toBeVisible();

    await page.getByRole('button', { name: 'Next track' }).first().click();
    await expect(page.getByRole('heading', { level: 2 }).first()).toContainText('Orbital Drift');

    await page.getByRole('button', { name: 'Enable shuffle' }).click();
    await expect(page.getByText('Shuffle On')).toBeVisible();

    await page.getByRole('button', { name: 'Repeat All' }).click();
    await expect(page.getByRole('button', { name: 'Repeat One' })).toBeVisible();

    await page.getByRole('button', { name: 'Move Moonlit Cassette down' }).click();
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByText('No track loaded in player')).toBeVisible();

    await page.getByRole('button', { name: 'Load Sample Tracks' }).click();
    await expect(page.getByRole('heading', { level: 2 }).first()).toContainText('Moonlit Cassette');

    await page.setViewportSize({ width: 360, height: 740 });
    const overflow360 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow360).toBe(false);
  });

  test('personal library, favourites, and playlist detail features work across desktop and mobile', async ({
    page,
  }) => {
    await page.goto('/library');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Your Music Library');
    await expect(page.getByRole('heading', { name: /Saved Tracks/ })).toBeVisible();

    // Play a track in Library so real listening history populates
    await page.getByRole('button', { name: 'Play Moonlit Cassette' }).first().click();
    await page.getByRole('tab', { name: /Recently Played/i }).click();
    await expect(page.getByRole('main').getByText('Moonlit Cassette')).toBeVisible();

    // Search filter within library
    await page.getByLabel('Search within your music library').fill('nonexistent-xyz-track');
    await expect(page.getByText('No matches in your library')).toBeVisible();
    await page.getByRole('button', { name: 'Clear Search' }).click();

    // Favourites page playback & shuffle controls
    await page.goto('/favorites');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Favourite Tracks');
    await expect(page.getByRole('button', { name: 'Play All Favourites' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Shuffle Favourites' })).toBeVisible();

    for (const vp of [
      { width: 360, height: 740 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);
    }
  });

  test('Living Rooms theme sync, Demo Room creation, two-tab invite join, and leave flow', async ({
    context,
  }) => {
    const hostPage = await context.newPage();

    await hostPage.goto('/rooms/create');
    await hostPage.getByLabel('Room name').fill('E2E Living Room');
    await hostPage.getByRole('button', { name: /Road Trip/i }).click();
    await hostPage.getByRole('button', { name: 'Create Listening Room' }).click();

    await expect(hostPage.getByRole('heading', { level: 1 })).toContainText('E2E Living Room');
    const inviteCode = await hostPage.getByRole('main').locator('header').innerText();
    const match = inviteCode.match(/DEMO-[A-Z0-9]+/);
    expect(match).not.toBeNull();
    const code = match![0];

    // Switch Living Room theme inside the stage
    await hostPage.getByRole('button', { name: 'Chill' }).click();
    await expect(hostPage.locator('[data-living-theme="chill"]')).toBeVisible();

    // Open a second tab, join via invite code, verify chat + reaction + leave
    const memberPage = await context.newPage();
    await memberPage.goto('/rooms/join');
    await memberPage.getByLabel('Invitation Code').fill(code);
    await memberPage.locator('form').getByRole('button', { name: 'Join Room' }).click();

    await expect(memberPage.getByRole('heading', { level: 1 })).toContainText('E2E Living Room');
    await hostPage.getByLabel('Room chat message').fill('Living Room Vibes!');
    await hostPage.getByRole('button', { name: 'Send message' }).click();
    await expect(memberPage.getByText('Living Room Vibes!')).toBeVisible();

    await memberPage.getByRole('button', { name: 'Leave Room' }).click();
    await expect(memberPage).toHaveURL(/\/rooms$/);
  });

  test('Discover & Search pages load in light theme with YouTube Music Search panel and responsive controls', async ({
    page,
  }) => {
    await page.goto('/discover');
    await expect(page.locator('html')).toHaveClass(/light/);
    await expect(page.getByTestId('youtube-search-panel')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tamil', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hindi', exact: true })).toBeVisible();

    await page.goto('/search?q=Vaseegara');
    await expect(page.getByTestId('youtube-search-panel')).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);
  });
});
