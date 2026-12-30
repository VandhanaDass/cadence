import type { BrowserContext } from '@playwright/test';
import {
  AUTH_FRONTEND_ORIGIN,
  backendFetch,
  createOnboardedUser,
  expect,
  seedSession,
  test,
} from './fixtures';

const TRANSPARENT_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const YOUTUBE_IFRAME_API_STUB = `
window.YT = window.YT || {
  PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
  Player: function MockYTPlayer(el, opts) {
    var time = 0;
    var state = 2;
    var videoId = (opts && opts.videoId) || '';
    setTimeout(function () {
      if (opts && opts.events && opts.events.onReady) {
        opts.events.onReady({ target: api });
      }
    }, 10);
    var api = {
      loadVideoById: function (id, start) { videoId = id; time = start || 0; state = 1; },
      cueVideoById: function (id, start) { videoId = id; time = start || 0; state = 2; },
      playVideo: function () { state = 1; },
      pauseVideo: function () { state = 2; },
      seekTo: function (sec) { time = sec || 0; },
      getCurrentTime: function () { return time; },
      getDuration: function () { return 240; },
      getPlayerState: function () { return state; },
      getVideoData: function () { return { title: 'Stubbed Video ' + videoId }; },
      destroy: function () {},
    };
    return api;
  },
};
if (typeof window.onYouTubeIframeAPIReady === 'function') {
  window.onYouTubeIframeAPIReady();
}
`;

async function installYouTubeStubRoutes(context: BrowserContext): Promise<void> {
  await context.route('https://www.youtube.com/iframe_api', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: YOUTUBE_IFRAME_API_STUB,
    });
  });
  await context.route('https://i.ytimg.com/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: Buffer.from(TRANSPARENT_PNG_BASE64, 'base64'),
    });
  });
}

test.describe('Watch Party E2E (isolated Express + Socket.IO backend)', () => {
  test('supports create, invite-code join, member playback/video sync, non-member rejection, host-only admin, leave, and end', async ({
    browser,
    page: hostPage,
  }) => {
    test.setTimeout(120_000);
    await installYouTubeStubRoutes(hostPage.context());
    const { session: hostSession } = await createOnboardedUser({ fullName: 'Party Host' });
    const { session: memberSession } = await createOnboardedUser({ fullName: 'Party Member' });
    const { session: outsiderSession } = await createOnboardedUser({ fullName: 'Outsider User' });

    await seedSession(hostPage, hostSession);
    await hostPage.goto('/watch');

    await expect(
      hostPage.getByRole('heading', { level: 1, name: 'YouTube Watch Parties' })
    ).toBeVisible();

    // 1. Host creates a Watch Party via UI
    await hostPage.getByLabel('Watch Party Title').fill('Isolated E2E Watch Party');
    await hostPage.getByLabel('Supported YouTube Video URL').fill('https://youtu.be/jfKfPfyJRdk');
    await hostPage.getByRole('button', { name: 'Start Watch Party' }).click();

    await expect(hostPage).toHaveURL(/\/watch\/[a-zA-Z0-9-]+$/);
    const partyUrl = new URL(hostPage.url());
    const partyId = partyUrl.pathname.split('/').pop()!;
    await expect(
      hostPage.getByRole('heading', { level: 1, name: 'Isolated E2E Watch Party' })
    ).toBeVisible();
    await expect(hostPage.getByRole('button', { name: /End Party/i })).toBeVisible();

    const inviteMatch = (
      await hostPage
        .locator('header')
        .filter({ hasText: 'Isolated E2E Watch Party' })
        .innerText()
    ).match(/Invite\s+([A-Z0-9-]+)/);
    expect(inviteMatch?.[1]).toBeTruthy();
    const inviteCode = inviteMatch![1];

    // 2. Member joins using ?code= invite link pre-fill
    const memberContext = await browser.newContext({ baseURL: AUTH_FRONTEND_ORIGIN });
    const outsiderContext = await browser.newContext({ baseURL: AUTH_FRONTEND_ORIGIN });
    await installYouTubeStubRoutes(memberContext);
    await installYouTubeStubRoutes(outsiderContext);

    try {
      const memberPage = await memberContext.newPage();
      await seedSession(memberPage, memberSession);
      await memberPage.goto(`/watch?code=${encodeURIComponent(inviteCode)}`);

      await expect(memberPage.getByLabel('Invitation Code')).toHaveValue(inviteCode);
      await memberPage.getByRole('button', { name: 'Join Watch Party' }).click();

      await expect(memberPage).toHaveURL(new RegExp(`/watch/${partyId}$`));
      await expect(
        memberPage.getByRole('heading', { level: 1, name: 'Isolated E2E Watch Party' })
      ).toBeVisible();

      // Host-only End Party is hidden for members; Leave Party is shown instead.
      await expect(memberPage.getByRole('button', { name: /End Party/i })).toHaveCount(0);
      await expect(memberPage.getByRole('button', { name: /Leave Party/i })).toBeVisible();

      // 3. Member controls playback & video change, synchronized to Host via Socket.IO
      const playButton = memberPage.getByRole('button', { name: 'Video play' });
      await expect(playButton).toBeEnabled();
      await playButton.click();
      await expect(hostPage.getByRole('button', { name: 'Video pause' })).toBeVisible();

      await memberPage.getByLabel('YouTube video URL').fill('https://youtu.be/dQw4w9WgXcQ');
      await memberPage.getByRole('button', { name: 'Load Video' }).click();
      await expect(hostPage.getByText('dQw4w9WgXcQ', { exact: true }).first()).toBeVisible();

      await memberPage.getByRole('button', { name: 'Video pause' }).click();
      await expect(hostPage.getByRole('button', { name: 'Video play' })).toBeVisible();

      // 4. Non-member access rejection (UI disabled + API 403)
      const outsiderPage = await outsiderContext.newPage();
      await seedSession(outsiderPage, outsiderSession);
      await outsiderPage.goto(`/watch/${partyId}`);

      await expect(
        outsiderPage.getByText('Only Watch Party members can control playback.')
      ).toBeVisible();
      await expect(outsiderPage.getByRole('button', { name: 'Video play' })).toBeDisabled();
      await expect(outsiderPage.getByLabel('Watch party video progress')).toBeDisabled();
      await expect(outsiderPage.getByLabel('YouTube video URL')).toBeDisabled();
      await expect(outsiderPage.getByRole('button', { name: 'Load Video' })).toBeDisabled();

      const outsiderControlRes = await backendFetch<{ error?: string }>(
        `/api/watch-parties/${encodeURIComponent(partyId)}/playback`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${outsiderSession.accessToken}` },
          body: JSON.stringify({
            youtubeVideoId: 'dQw4w9WgXcQ',
            playbackStatus: 'playing',
            playbackPosition: 5,
          }),
        }
      );
      expect(outsiderControlRes.status).toBe(403);

      // Host-only administrative endpoint rejects non-host members with 403
      const memberEndRes = await backendFetch<{ error?: string }>(
        `/api/watch-parties/${encodeURIComponent(partyId)}/end`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${memberSession.accessToken}` },
        }
      );
      expect(memberEndRes.status).toBe(403);

      // 5. Member leaves party, then Host ends party
      await memberPage.getByRole('button', { name: /Leave Party/i }).click();
      await expect(memberPage).toHaveURL(/\/watch$/);

      await hostPage.getByRole('button', { name: /End Party/i }).click();
      await expect(hostPage).toHaveURL(/\/watch$/);
    } finally {
      await memberContext.close();
      await outsiderContext.close();
    }
  });
});
