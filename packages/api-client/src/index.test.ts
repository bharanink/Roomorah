import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, createApiClient } from './index.js';

describe('@roomorah/api-client', () => {
  it('fetches health status cleanly', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            status: 'ok',
            service: 'roomorah-api',
            environment: 'test',
            uptimeSeconds: 12,
          },
          meta: {
            requestId: 'req-1',
            timestamp: '2026-12-11T00:00:00.000Z',
            version: '0.1.0',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:4000/',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const res = await client.getHealth();
    expect(res.success).toBe(true);
    expect(res.data.status).toBe('ok');
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:4000/api/v1/health',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );
  });

  it('attaches Bearer token and clientType header for mobile requests', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: { organizations: [] },
          meta: { requestId: 'req-m', timestamp: '2026-12-11T00:00:00.000Z', version: '0.1.0' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      clientType: 'mobile',
      getAccessToken: () => 'token-abc',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await client.listOrganizations();
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:4000/api/v1/organizations',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer token-abc',
          'X-Client-Type': 'mobile',
        }),
      }),
    );
  });

  it('attaches X-CSRF-Token on cookie-based state-changing requests', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: { loggedOut: true },
          meta: { requestId: 'req-c', timestamp: '2026-12-11T00:00:00.000Z', version: '0.1.0' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      credentials: 'include',
      getCsrfToken: () => 'csrf-xyz',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await client.logout();
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:4000/api/v1/auth/logout',
      expect.objectContaining({
        credentials: 'include',
        headers: expect.objectContaining({ 'X-CSRF-Token': 'csrf-xyz' }),
      }),
    );
  });

  it('classifies HTTP 503 readiness failures as ApiClientError kind=http', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Database connectivity check failed',
          },
          meta: {
            requestId: 'req-2',
            timestamp: '2026-12-11T00:00:00.000Z',
            version: '0.1.0',
          },
        }),
        { status: 503, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await expect(client.getReady()).rejects.toMatchObject({
      name: 'ApiClientError',
      kind: 'http',
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      requestId: 'req-2',
    });
  });

  it('classifies offline/network failures as ApiClientError kind=network', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await expect(client.getVersion()).rejects.toBeInstanceOf(ApiClientError);
    await expect(client.getVersion()).rejects.toMatchObject({ kind: 'network' });
  });

  it('classifies aborted requests as ApiClientError kind=timeout', async () => {
    const abortError = new Error('The operation was aborted');
    abortError.name = 'AbortError';
    const fetchMock = vi.fn().mockRejectedValue(abortError);
    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      timeoutMs: 100,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await expect(client.getHealth()).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('builds dashboard query strings and hits Phase 4 overview & read endpoints cleanly', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { unreadCount: 0 },
            meta: { requestId: 'req-d', timestamp: '2026-12-11T00:00:00.000Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );
    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await client.getDashboardOverview({
      propertyId: '550e8400-e29b-41d4-a716-446655440000',
      period: '3m',
      search: 'Sunrise',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:4000/api/v1/dashboard/overview?propertyId=550e8400-e29b-41d4-a716-446655440000&period=3m&search=Sunrise',
      expect.objectContaining({
        headers: expect.objectContaining({ Accept: 'application/json' }),
      }),
    );

    await client.markNotificationRead('00000000-0000-0000-0000-000000000111');
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/dashboard/notifications/00000000-0000-0000-0000-000000000111/read',
      expect.objectContaining({ method: 'PATCH' }),
    );
  });

  it('calls Phase 5 buildings, rooms, beds, occupancy, and pricing endpoints cleanly', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {},
            meta: { requestId: 'req-5', timestamp: '2026-12-12T00:00:00.000Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );
    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await client.listRooms({
      propertyId: '550e8400-e29b-41d4-a716-446655440000',
      availability: 'has_available',
      sortBy: 'monthlyRent',
      sortOrder: 'asc',
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/rooms?propertyId=550e8400-e29b-41d4-a716-446655440000&availability=has_available&sortBy=monthlyRent&sortOrder=asc',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );

    await client.updateBedStatus('00000000-0000-0000-0000-000000000222', {
      status: 'reserved',
      reason: 'Advance paid',
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/beds/00000000-0000-0000-0000-000000000222/status',
      expect.objectContaining({ method: 'PATCH' }),
    );

    await client.getOccupancySummary({ propertyId: '550e8400-e29b-41d4-a716-446655440000' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/occupancy/summary?propertyId=550e8400-e29b-41d4-a716-446655440000',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );

    expect(client.getRoomImageUrl('room-1', 'img-1')).toBe(
      'http://localhost:4000/api/v1/rooms/room-1/images/img-1',
    );
  });

  it('calls Phase 6 tenant directory, status, documents signed URL, notes & export endpoints cleanly', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {},
            meta: { requestId: 'req-6', timestamp: '2026-12-12T00:00:00.000Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );
    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await client.listTenants({ status: 'active', search: 'Karthik', page: 1, limit: 20 });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/tenants?status=active&search=Karthik&page=1&limit=20',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );

    await client.getTenantDocumentSignedUrl('ten-1', 'doc-1');
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/tenants/ten-1/documents/doc-1/signed-url',
      expect.objectContaining({ method: 'POST' }),
    );

    expect(client.getTenantExportUrl({ format: 'pdf', status: 'active' })).toBe(
      'http://localhost:4000/api/v1/tenants/export?format=pdf&status=active',
    );
  });

  it('calls Phase 7 allocation, reservation, check-in, check-out, transfer & availability calendar endpoints cleanly', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {},
            meta: { requestId: 'req-7', timestamp: '2026-12-12T00:00:00.000Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );
    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await client.listAllocations({ status: 'checked_in', page: 1, limit: 20 });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/allocations?status=checked_in&page=1&limit=20',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );

    await client.checkInAllocation('alloc-1', {
      identityConfirmed: true,
      documentsVerified: true,
      bedAvailabilityConfirmed: true,
      roomConditionConfirmed: true,
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/allocations/alloc-1/check-in',
      expect.objectContaining({ method: 'POST' }),
    );

    await client.getAvailabilityCalendar({ view: 'weekly', anchorDate: '2026-12-15' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/availability/calendar?view=weekly&anchorDate=2026-12-15',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );
  });

  it('calls Phase 8 rent settings, billing generation, utilities, ledger & PDF URL endpoints cleanly', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {},
            meta: { requestId: 'req-8', timestamp: '2026-12-12T00:00:00.000Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );
    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await client.getRentSettings({ scopeType: 'organization' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/rent/settings?scopeType=organization',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );

    await client.bulkGenerateInvoices({
      billingPeriodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      issueImmediately: true,
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/billing/generate/bulk',
      expect.objectContaining({ method: 'POST' }),
    );

    await client.getTenantBillingLedger('ten-1');
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/tenants/ten-1/ledger',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );

    expect(client.getInvoicePdfUrl('inv-1')).toBe(
      'http://localhost:4000/api/v1/billing/invoices/inv-1/pdf',
    );
  });

  it('calls Phase 9 payments, Razorpay, receipts, refunds, reconciliation & reminders endpoints cleanly', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {},
            meta: { requestId: 'req-9', timestamp: '2026-12-12T00:00:00.000Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );
    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await client.collectPayment({
      invoiceId: 'inv-1',
      amount: '3000.00',
      paymentMethod: 'upi',
      transactionReference: 'UTR999111',
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/payments',
      expect.objectContaining({ method: 'POST' }),
    );

    await client.createRazorpayOrder({ invoiceId: 'inv-1' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/payments/razorpay/order',
      expect.objectContaining({ method: 'POST' }),
    );

    await client.getTenantPaymentLedger('ten-1');
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/tenants/ten-1/payment-ledger',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );

    expect(client.getPaymentReceiptPdfUrl('rcpt-1')).toBe(
      'http://localhost:4000/api/v1/receipts/rcpt-1/pdf',
    );
  });

  it('calls Phase 10 expenses, categories, vendors, recurring, maintenance, salaries & reports endpoints cleanly', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {},
            meta: { requestId: 'req-10', timestamp: '2026-12-12T00:00:00.000Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );
    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await client.listExpenses({ status: 'approved', page: 1, limit: 20 });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/expenses?status=approved&page=1&limit=20',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );

    await client.createVendor({ vendorName: 'Kaveri Electricals', phoneNumber: '+919840011223' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/vendors',
      expect.objectContaining({ method: 'POST' }),
    );

    await client.getProfitLossReport({ fromDate: '2026-12-01', toDate: '2026-12-31' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/accounting/reports/profit-loss?fromDate=2026-12-01&toDate=2026-12-31',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );

    expect(client.getExpenseAttachmentUrl('exp-1', 'att-1')).toBe(
      'http://localhost:4000/api/v1/expenses/exp-1/attachments/att-1',
    );
  });

  it('supports Phase 11 staff, attendance, shifts, leave, payroll, and document routes', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ success: true, data: {}, meta: { requestId: 'r-p11' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await client.listStaff({ employmentStatus: 'active', page: 1, limit: 15 });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/staff?employmentStatus=active&page=1&limit=15',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );

    await client.generateStaffPayroll({ payrollPeriodKey: '2026-12' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/staff/payroll/generate',
      expect.objectContaining({ method: 'POST' }),
    );

    expect(client.getStaffPayrollSlipPdfUrl('pay-11')).toBe(
      'http://localhost:4000/api/v1/staff/payroll/pay-11/slip',
    );
    expect(client.getStaffDocumentUrl('stf-1', 'doc-1')).toBe(
      'http://localhost:4000/api/v1/staff/stf-1/documents/doc-1',
    );
  });

  it('supports Phase 12 BI reporting, analytics, and multi-format export routes', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ success: true, data: {}, meta: { requestId: 'r-p12' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await client.getBiBusinessOverview({ preset: 'this_month' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/reports/overview?preset=this_month',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );

    await client.getBiRevenueAnalytics({ preset: 'this_year', granularity: 'monthly' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:4000/api/v1/reports/revenue?preset=this_year&granularity=monthly',
      expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/json' }) }),
    );

    expect(
      client.getBiReportExportUrl({
        reportType: 'financial',
        format: 'xlsx',
        preset: 'this_month',
      }),
    ).toBe(
      'http://localhost:4000/api/v1/reports/export?reportType=financial&format=xlsx&preset=this_month',
    );
  });
});
