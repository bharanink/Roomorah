import { expect, test } from '@playwright/test';

test.describe('Roomorah Public Website E2E', () => {
  test('homepage renders, theme toggles and persists, and language switching works', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Smart PG Management. Simplified.',
    );

    // Toggle dark mode and verify persistence across page reload
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);

    // Switch to Tamil and verify URL & heading update
    await page.getByRole('button', { name: /Select language/i }).click();
    await page.getByRole('menuitemradio', { name: /தமிழ்/i }).click();
    await expect(page).toHaveURL(/\/ta$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('ஸ்மார்ட் பிஜி மேலாண்மை');

    // Navigate to pricing and verify INR pricing
    await page.goto('/pricing');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('body')).toContainText('₹');
  });

  test('robots.txt and sitemap.xml are accessible over HTTP', async ({ request }) => {
    const robots = await request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain('Sitemap:');

    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).toContain('<urlset');
  });

  test('unknown routes render the 404 page', async ({ page }) => {
    await page.goto('/non-existent-page-check');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Page not found');
  });
});
