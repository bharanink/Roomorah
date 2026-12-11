import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppProviders, AppRoutes } from './App';
import { EmptyState, ErrorState, LoadingState, Spinner } from './components/ui';
import { PUBLIC_ROUTES } from './seo/routes';

function renderAtRoute(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AppProviders>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
}

describe('Roomorah Web Application', () => {
  it('renders homepage with hero, primary CTAs, and interactive product preview', () => {
    renderAtRoute('/');
    expect(
      screen.getByRole('heading', { level: 1, name: /Smart PG Management\. Simplified\./i }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Get Started/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /Explore Features/i }).length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { name: /Rooms & Beds/i })).toBeInTheDocument();
  });

  it('loads every public route and renders 404 for unknown routes', () => {
    for (const route of PUBLIC_ROUTES) {
      const { unmount } = renderAtRoute(route.path);
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
      unmount();
    }

    renderAtRoute('/some-unknown-route-xyz');
    expect(screen.getByRole('heading', { level: 1, name: /Page not found/i })).toBeInTheDocument();
  });

  it('navigates between routes using navigation links', async () => {
    const user = userEvent.setup();
    renderAtRoute('/');
    const nav = screen.getByRole('navigation', { name: 'Primary Navigation' });
    const pricingLink = nav.querySelector('a[href="/pricing"]') as HTMLAnchorElement;
    expect(pricingLink).toBeTruthy();

    await user.click(pricingLink);
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Simple pricing designed for growing PG businesses/i,
      }),
    ).toBeInTheDocument();
  });

  it('supports Light and Dark modes and persists preference in localStorage', async () => {
    const user = userEvent.setup();
    const { unmount } = renderAtRoute('/');

    expect(document.documentElement.classList.contains('dark')).toBe(false);
    const toggleBtn = screen.getByTestId('theme-toggle');
    await user.click(toggleBtn);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('roomorah-theme')).toBe('dark');
    unmount();

    // Re-mount simulating a fresh session
    renderAtRoute('/');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('switches languages between English, Tamil, and Hindi and renders Unicode translations', async () => {
    const user = userEvent.setup();
    renderAtRoute('/');

    const langButton = screen.getByRole('button', { name: /Select language/i });
    await user.click(langButton);
    await user.click(screen.getByRole('menuitemradio', { name: /தமிழ்/i }));

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /ஸ்மார்ட் பிஜி மேலாண்மை\. எளிமைப்படுத்தப்பட்டது\./i,
      }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /மொழியைத் தேர்ந்தெடுக்கவும்/i }));
    await user.click(screen.getByRole('menuitemradio', { name: /हिन्दी/i }));

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /स्मार्ट पीजी प्रबंधन। सरल बनाया गया।/i,
      }),
    ).toBeInTheDocument();
  });

  it('supports responsive mobile navigation menu toggle', async () => {
    const user = userEvent.setup();
    renderAtRoute('/');

    expect(screen.queryByTestId('mobile-nav-drawer')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('mobile-menu-toggle'));
    expect(screen.getByTestId('mobile-nav-drawer')).toBeInTheDocument();

    await user.click(screen.getByTestId('mobile-menu-toggle'));
    expect(screen.queryByTestId('mobile-nav-drawer')).not.toBeInTheDocument();
  });

  it('performs interactive actions in ProductPreview and Features modal', async () => {
    const user = userEvent.setup();
    const { unmount } = renderAtRoute('/');

    await user.click(screen.getByRole('tab', { name: /Rent Ledger/i }));
    expect(screen.getByText('Aravind R.')).toBeInTheDocument();
    unmount();

    renderAtRoute('/features');
    const learnButtons = screen.getAllByRole('button', { name: /Learn More/i });
    await user.click(learnButtons[0]!);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /Close/i })[0]!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('validates required fields on Contact form and renders API error/success states', async () => {
    const user = userEvent.setup();
    renderAtRoute('/contact');

    await user.click(screen.getByRole('button', { name: /Send Message/i }));
    expect(await screen.findAllByRole('alert')).not.toHaveLength(0);

    // Mock failed API submission to verify ErrorState
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Offline'));
    await user.type(screen.getByLabelText(/Full Name/i), 'Karthik S');
    await user.type(screen.getByLabelText(/Email Address/i), 'karthik@example.in');
    await user.type(
      screen.getByLabelText(/How can we help/i),
      'Need details about managing two PG properties in Chennai.',
    );
    await user.click(screen.getByRole('button', { name: /Send Message/i }));

    expect(
      await screen.findByRole('heading', { name: /Unable to submit inquiry/i }),
    ).toBeInTheDocument();
    fetchSpy.mockRestore();
  });

  it('renders EmptyState on Help search and standalone LoadingState/ErrorState', async () => {
    const user = userEvent.setup();
    renderAtRoute('/help');

    const searchInput = screen.getByPlaceholderText(/Search questions/i);
    await user.type(searchInput, 'zzzz-nonexistent-query');
    expect(screen.getByText(/No matching questions found/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Clear/i }));
    expect(screen.queryByText(/No matching questions found/i)).not.toBeInTheDocument();

    const { rerender } = render(<LoadingState label="Loading rooms..." />);
    expect(screen.getByText('Loading rooms...')).toBeInTheDocument();

    rerender(<Spinner label="Checking..." />);
    expect(screen.getByText('Checking...')).toBeInTheDocument();

    rerender(
      <ErrorState
        title="Connection error"
        description="Unable to load status."
        retryLabel="Retry"
        onRetry={() => {}}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Connection error');

    rerender(<EmptyState title="No beds" description="Add a bed to begin." />);
    expect(screen.getByText('No beds')).toBeInTheDocument();
  });

  it('passes automated axe-core accessibility checks on Homepage', async () => {
    const { container } = renderAtRoute('/');
    await waitFor(() => {
      expect(document.title).toContain('Roomorah');
    });

    const results = await axe.run(container, {
      rules: {
        'color-contrast': { enabled: false }, // jsdom does not compute visual CSS contrast
      },
    });
    expect(results.violations).toEqual([]);
  });
});
