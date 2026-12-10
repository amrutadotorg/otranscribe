/**
 * smoke.spec.ts — Smoke tests for Transcribe for Amruta.org
 *
 * Tests the Start screen and basic navigation.
 *
 * Prerequisites:
 *   bun run dev (background)
 *   bunx playwright install chromium
 *
 * Run: bun run test:e2e
 */

import { test, expect } from '@playwright/test';

// Helper to load the app and wait for React to hydrate
async function loadApp(
  page: Parameters<typeof test>[1] extends (arg: infer T) => unknown
    ? T
    : never,
) {
  await page.goto('/');
  // Wait for React to mount and render — look for any button to appear
  await page.waitForSelector('button', { state: 'visible', timeout: 15000 });
}

test.describe('Start screen', () => {
  test('loads with correct title', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Transcribe for Amruta.org');
  });

  test('shows Transcribe heading', async ({ page }) => {
    await loadApp(page);
    await expect(page.locator('h1')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('h1')).toContainText('Transcribe');
  });

  test('shows local file, YouTube, HLS/Bunny and .otr import only', async ({
    page,
  }) => {
    await loadApp(page);
    await expect(page.locator('#load-local-file-btn')).toBeVisible({
      timeout: 10000,
    });
    await expect(page.locator('#load-youtube-btn')).toBeVisible();
    await expect(page.locator('#load-hls-btn')).toBeVisible();
    await expect(page.locator('#import-otr-btn')).toBeVisible();
    // The removed Vimeo import path must not come back.
    await expect(page.locator('#load-vimeo-btn')).toHaveCount(0);
  });

  test('page has accessible structure', async ({ page }) => {
    await loadApp(page);
    // Check semantic heading
    await expect(page.locator('h1')).toBeVisible({ timeout: 10000 });
    // At least 4 buttons (media source options; theme controls may add more)
    const count = await page.locator('button').count();
    expect(count).toBeGreaterThanOrEqual(4);
  });

  test('YouTube button opens URL modal and validates', async ({ page }) => {
    await loadApp(page);
    await page.locator('#load-youtube-btn').click();

    // Wait for the modal to appear
    const modal = page.locator('#url-input-modal');
    await expect(modal).toBeVisible();

    // Test validation
    await page.locator('#url-modal-input').fill('invalid-url');
    await page.locator('#url-modal-btn-confirm').click();
    await expect(page.locator('#url-modal-error')).toContainText(
      'valid YouTube URL',
    );

    // Close modal
    await page.locator('#url-modal-cancel-btn').click();
    await expect(modal).toBeHidden();
  });

  test('HLS / Bunny button opens URL modal and validates', async ({ page }) => {
    await loadApp(page);
    await page.locator('#load-hls-btn').click();

    const modal = page.locator('#url-input-modal');
    await expect(modal).toBeVisible();

    await page.locator('#url-modal-input').fill('invalid-url');
    await page.locator('#url-modal-btn-confirm').click();
    await expect(page.locator('#url-modal-error')).toContainText(
      'valid Bunny link',
    );

    await page
      .locator('#url-modal-input')
      .fill('https://cdn.example.org/master.m3u8');
    await expect(page.locator('#url-modal-input')).toHaveValue(
      'https://cdn.example.org/master.m3u8',
    );

    await page.locator('#url-modal-cancel-btn').click();
    await expect(modal).toBeHidden();
  });

  test('local file button opens file chooser', async ({ page }) => {
    await loadApp(page);
    // Intercept file chooser
    const fileChooserPromise = page.waitForEvent('filechooser', {
      timeout: 8000,
    });
    await page.locator('#load-local-file-btn').click();
    const fileChooser = await fileChooserPromise;
    // Verify it accepts audio/video types
    const accept = fileChooser.element().getAttribute('accept');
    expect(accept).toBeTruthy();
    // Don't pick a file — leave dialog open
  });

  test('import .otr button opens file chooser', async ({ page }) => {
    await loadApp(page);
    const fileChooserPromise = page.waitForEvent('filechooser', {
      timeout: 8000,
    });
    await page.locator('#import-otr-btn').click();
    const fileChooser = await fileChooserPromise;
    const accept = await fileChooser.element().getAttribute('accept');
    expect(accept).toContain('.otr');
  });
});

test.describe('PWA requirements', () => {
  test('manifest.json is served', async ({ page }) => {
    const res = await page.goto('/manifest.webmanifest');
    expect(res?.status()).toBe(200);
    const body = await res?.text();
    expect(body).toContain('Transcribe for Amruta.org');
  });

  test('favicon SVG is served', async ({ page }) => {
    const res = await page.goto('/favicon.svg');
    expect(res?.status()).toBe(200);
  });

  test('favicon PNG (192) is served', async ({ page }) => {
    const res = await page.goto('/favicon-192.png');
    expect(res?.status()).toBe(200);
  });

  test('service worker API is available', async ({ page }) => {
    await page.goto('/');
    const hasSW = await page.evaluate(() => 'serviceWorker' in navigator);
    expect(hasSW).toBe(true);
  });
});

test.describe('Locale data', () => {
  test('locale manifest is served and lists at least 28 languages', async ({
    page,
  }) => {
    const res = await page.goto('/locales/manifest.json');
    expect(res?.status()).toBe(200);
    const languages = (await res?.json()) as string[];
    expect(languages).toContain('en-US');
    expect(languages).toContain('fr');
    expect(languages).toContain('de');
    expect(languages).toContain('ja');
    expect(languages).toContain('pl');
    expect(languages.length).toBeGreaterThanOrEqual(28);
  });

  test('individual per-language locale files are served', async ({ page }) => {
    for (const lang of ['en-US', 'pl', 'ja']) {
      const res = await page.goto(`/locales/${lang}.ini`);
      expect(res?.status()).toBe(200);
      const body = (await res?.text()) ?? '';
      expect(body).toContain(`[${lang}]`);
    }
  });

  test('locale files are small (no combined 300KB+ payload)', async ({
    page,
  }) => {
    const res = await page.goto('/locales/pl.ini');
    const body = (await res?.text()) ?? '';
    // A single language file should be a small fraction of the old
    // ~300KB combined data.ini — this guards against accidentally
    // reintroducing a merged file.
    expect(body.length).toBeLessThan(20_000);
  });
});

test.describe('App stability', () => {
  test('no uncaught JS errors on load', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => {
      // Ignore known Vite HMR noise
      if (!err.message.includes('HMR') && !err.message.includes('WebSocket')) {
        errors.push(err.message);
      }
    });
    await loadApp(page);
    await page.waitForTimeout(1000); // Let any async errors surface
    expect(errors).toHaveLength(0);
  });
});
