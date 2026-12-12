import { ApiClientError } from '@roomorah/api-client';
import type {
  AvailabilityBedSlot,
  BedAllocationDetailData,
  CheckoutRoomCondition,
} from '@roomorah/shared-types';
import { ArrowLeft, ArrowRightLeft, CheckCircle2, DoorOpen, History, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { SeoHead } from '../../seo/SeoHead';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';

function getTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function AllocationDetailPage() {
  const { allocationId = '' } = useParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const { t, formatCurrency, formatDate, localizedPath } = useLocale();
  const { pushToast } = useToast();

  const [allocation, setAllocation] = useState<BedAllocationDetailData | null>(null);
  const [availableBeds, setAvailableBeds] = useState<readonly AvailabilityBedSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Check-in Modal
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [identityConfirmed, setIdentityConfirmed] = useState(true);
  const [documentsVerified, setDocumentsVerified] = useState(true);
  const [bedAvailabilityConfirmed, setBedAvailabilityConfirmed] = useState(true);
  const [roomConditionConfirmed, setRoomConditionConfirmed] = useState(true);
  const [roomConditionNotes, setRoomConditionNotes] = useState('');
  const [inventoryText, setInventoryText] = useState('Room Key, Wardrobe Key');
  const [submittingCheckin, setSubmittingCheckin] = useState(false);

  // Check-out Modal
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutReason, setCheckoutReason] = useState('Notice period completed');
  const [roomCondition, setRoomCondition] = useState<CheckoutRoomCondition>('good');
  const [damageNotes, setDamageNotes] = useState('');
  const [outstandingRef, setOutstandingRef] = useState('');
  const [checkoutNotes, setCheckoutNotes] = useState('');
  const [submittingCheckout, setSubmittingCheckout] = useState(false);

  // Transfer Modal
  const [transferOpen, setTransferOpen] = useState(false);
  const [toBedId, setToBedId] = useState('');
  const [transferDate, setTransferDate] = useState(getTodayIso());
  const [transferReason, setTransferReason] = useState('');
  const [transferRent, setTransferRent] = useState('');
  const [submittingTransfer, setSubmittingTransfer] = useState(false);

  // Cancel Modal
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [submittingCancel, setSubmittingCancel] = useState(false);

  const canCheckIn = hasPermission('allocations.checkin');
  const canCheckOut = hasPermission('allocations.checkout');
  const canTransfer = hasPermission('allocations.transfer');
  const canCancel = hasPermission('allocations.cancel');

  const loadAllocation = useCallback(async () => {
    if (!allocationId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [detailRes, availRes] = await Promise.all([
        apiClient.getAllocation(allocationId),
        apiClient.getAvailabilityOverview({ status: 'available' }),
      ]);
      const data = detailRes.data.allocation;
      setAllocation(data);
      const candidates = availRes.data.beds.filter((b) => b.bedId !== data.bedId);
      setAvailableBeds(candidates);
      if (candidates[0]) {
        setToBedId(candidates[0].bedId);
        setTransferRent(candidates[0].monthlyRent);
      }
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('common.offlineDescription'));
    } finally {
      setLoading(false);
    }
  }, [allocationId, t]);

  useEffect(() => {
    void loadAllocation();
  }, [loadAllocation]);

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocation) return;
    setSubmittingCheckin(true);
    try {
      const inventoryChecklist = inventoryText
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
        .map((itemName) => ({ itemName, condition: 'good', returned: false }));

      await apiClient.checkInAllocation(allocation.id, {
        identityConfirmed,
        documentsVerified,
        bedAvailabilityConfirmed,
        roomConditionConfirmed,
        roomConditionNotes: roomConditionNotes || null,
        inventoryChecklist,
      });
      pushToast({ type: 'success', title: t('allocations.checkin.successToast') });
      setCheckinOpen(false);
      await loadAllocation();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSubmittingCheckin(false);
    }
  };

  const handleCheckOut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocation) return;
    setSubmittingCheckout(true);
    try {
      await apiClient.checkOutAllocation(allocation.id, {
        checkoutReason,
        roomCondition,
        damageNotes: damageNotes || null,
        outstandingBalanceReference: outstandingRef || null,
        additionalNotes: checkoutNotes || null,
      });
      pushToast({ type: 'success', title: t('allocations.checkout.successToast') });
      setCheckoutOpen(false);
      await loadAllocation();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSubmittingCheckout(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocation || !toBedId) return;
    setSubmittingTransfer(true);
    try {
      const res = await apiClient.transferAllocation(allocation.id, {
        toBedId,
        effectiveDate: transferDate,
        transferReason,
        agreedMonthlyRent: transferRent || undefined,
      });
      pushToast({ type: 'success', title: t('allocations.transfer.successToast') });
      setTransferOpen(false);
      navigate(localizedPath(`/app/allocations/${res.data.newAllocation.id}`));
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocation) return;
    setSubmittingCancel(true);
    try {
      await apiClient.cancelAllocation(allocation.id, cancelReason);
      pushToast({ type: 'success', title: t('allocations.cancelledToast') });
      setCancelOpen(false);
      await loadAllocation();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSubmittingCancel(false);
    }
  };

  return (
    <>
      <SeoHead
        title={`${allocation?.allocationCode ?? t('allocations.title')} | Roomorah`}
        description={t('allocations.subtitle')}
        basePath={`/app/allocations/${allocationId}`}
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={localizedPath('/app/allocations')}
            className={buttonClassName({ variant: 'ghost', size: 'sm' })}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('allocations.title')}</span>
          </Link>

          {allocation && (
            <div className="flex flex-wrap gap-2">
              {(allocation.status === 'reserved' || allocation.status === 'confirmed') &&
                canCheckIn && (
                  <Button type="button" size="sm" onClick={() => setCheckinOpen(true)}>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>{t('allocations.actions.checkIn')}</span>
                  </Button>
                )}
              {allocation.status === 'checked_in' && canTransfer && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setTransferOpen(true)}
                >
                  <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{t('allocations.actions.transfer')}</span>
                </Button>
              )}
              {allocation.status === 'checked_in' && canCheckOut && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setCheckoutOpen(true)}
                >
                  <DoorOpen className="h-4 w-4" aria-hidden="true" />
                  <span>{t('allocations.actions.checkOut')}</span>
                </Button>
              )}
              {(allocation.status === 'reserved' || allocation.status === 'confirmed') &&
                canCancel && (
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    onClick={() => setCancelOpen(true)}
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    <span>{t('allocations.actions.cancel')}</span>
                  </Button>
                )}
            </div>
          )}
        </div>

        {loading && <Skeleton className="h-64 w-full" />}
        {errorMsg && (
          <ErrorState
            title={t('allocations.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadAllocation()}
          />
        )}

        {!loading && allocation && (
          <>
            <Card>
              <CardContent className="flex flex-col gap-4 p-6 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-brand-600 dark:text-brand-400">
                      {allocation.allocationCode}
                    </span>
                    <Badge
                      variant={
                        allocation.status === 'checked_in'
                          ? 'success'
                          : allocation.status === 'confirmed'
                            ? 'brand'
                            : allocation.status === 'cancelled'
                              ? 'error'
                              : 'neutral'
                      }
                    >
                      {t(`allocations.status.${allocation.status}` as const)}
                    </Badge>
                  </div>
                  <h1 className="mt-2 text-2xl font-extrabold text-ink-primary">
                    {allocation.tenantFullName}
                  </h1>
                  <p className="mt-1 text-sm text-ink-secondary">
                    {allocation.propertyName} · {allocation.buildingName} · {allocation.floorName} ·{' '}
                    {allocation.roomNumber} · {allocation.bedLabel}
                  </p>
                </div>
                <div className="text-left md:text-right">
                  <p className="text-xs text-ink-muted">
                    {t('allocations.wizard.agreedMonthlyRent')}
                  </p>
                  <p className="text-xl font-extrabold text-ink-primary">
                    {formatCurrency(Number(allocation.agreedMonthlyRent))}
                  </p>
                  <p className="text-xs text-ink-secondary">
                    Deposit: {formatCurrency(Number(allocation.securityDeposit))}
                  </p>
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t('allocations.checkin.title')}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {allocation.checkinRecord ? (
                    <>
                      <p>
                        <span className="text-ink-muted">
                          {t('allocations.checkin.checkinAt')}:{' '}
                        </span>
                        <span className="font-semibold text-ink-primary">
                          {formatDate(allocation.checkinRecord.checkinAt)}
                        </span>
                      </p>
                      <p className="text-xs text-ink-secondary">
                        Identity & Docs & Bed & Condition verified · Assigned staff:{' '}
                        {allocation.checkinRecord.assignedStaffName ?? '—'}
                      </p>
                      {allocation.checkinRecord.roomConditionNotes && (
                        <p className="text-xs text-ink-secondary">
                          {allocation.checkinRecord.roomConditionNotes}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-ink-muted">—</p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t('allocations.checkout.title')}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {allocation.checkoutRecord ? (
                    <>
                      <p>
                        <span className="text-ink-muted">
                          {t('allocations.checkout.checkoutAt')}:{' '}
                        </span>
                        <span className="font-semibold text-ink-primary">
                          {formatDate(allocation.checkoutRecord.checkoutAt)}
                        </span>
                      </p>
                      <p>
                        {allocation.checkoutRecord.checkoutReason} ·{' '}
                        {t(
                          `allocations.checkout.condition.${allocation.checkoutRecord.roomCondition}` as const,
                        )}
                      </p>
                      {allocation.checkoutRecord.damageNotes && (
                        <p className="text-xs text-danger-600 dark:text-danger-400">
                          {allocation.checkoutRecord.damageNotes}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-ink-muted">—</p>
                  )}
                </CardContent>
              </Card>
            </div>

            {allocation.transferHistory.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    {t('allocations.history.transfersTitle')}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {allocation.transferHistory.map((tr) => (
                    <div
                      key={tr.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line-subtle p-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-ink-primary">
                          {tr.fromPropertyName} · {tr.fromRoomNumber} ({tr.fromBedLabel}) →{' '}
                          {tr.toPropertyName} · {tr.toRoomNumber} ({tr.toBedLabel})
                        </p>
                        <p className="text-xs text-ink-secondary">{tr.transferReason}</p>
                      </div>
                      <div className="text-right text-xs text-ink-muted">
                        <p>{tr.effectiveDate}</p>
                        <p>
                          {formatCurrency(Number(tr.fromMonthlyRent))} →{' '}
                          {formatCurrency(Number(tr.toMonthlyRent))}
                        </p>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <History className="h-4 w-4 text-brand-600" aria-hidden="true" />
                  <span>{t('allocations.history.eventsTitle')}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {allocation.historyEvents.length === 0 ? (
                  <EmptyState title={t('allocations.history.empty')} description="" />
                ) : (
                  allocation.historyEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-subtle/60 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-ink-primary">{ev.eventType}</span>
                        <span className="text-ink-muted">
                          {' '}
                          ({ev.previousStatus ?? '—'} → {ev.newStatus})
                        </span>
                        {ev.reason && <p className="text-ink-secondary">{ev.reason}</p>}
                      </div>
                      <span className="text-ink-muted">{formatDate(ev.effectiveAt)}</span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>

      {/* Check-in Checklist Modal */}
      <Modal
        open={checkinOpen}
        onClose={() => setCheckinOpen(false)}
        title={t('allocations.checkin.title')}
      >
        <form onSubmit={(e) => void handleCheckIn(e)} className="space-y-3">
          <label className="flex items-center gap-2 text-sm text-ink-primary">
            <input
              type="checkbox"
              checked={identityConfirmed}
              onChange={(e) => setIdentityConfirmed(e.target.checked)}
            />
            <span>{t('allocations.checkin.identityConfirmed')}</span>
          </label>
          <label className="flex items-center gap-2 text-sm text-ink-primary">
            <input
              type="checkbox"
              checked={documentsVerified}
              onChange={(e) => setDocumentsVerified(e.target.checked)}
            />
            <span>{t('allocations.checkin.documentsVerified')}</span>
          </label>
          <label className="flex items-center gap-2 text-sm text-ink-primary">
            <input
              type="checkbox"
              checked={bedAvailabilityConfirmed}
              onChange={(e) => setBedAvailabilityConfirmed(e.target.checked)}
            />
            <span>{t('allocations.checkin.bedAvailabilityConfirmed')}</span>
          </label>
          <label className="flex items-center gap-2 text-sm text-ink-primary">
            <input
              type="checkbox"
              checked={roomConditionConfirmed}
              onChange={(e) => setRoomConditionConfirmed(e.target.checked)}
            />
            <span>{t('allocations.checkin.roomConditionConfirmed')}</span>
          </label>
          <Input
            label={t('allocations.checkin.inventoryItems')}
            value={inventoryText}
            onChange={(e) => setInventoryText(e.target.value)}
          />
          <Textarea
            label={t('allocations.checkin.roomConditionNotes')}
            value={roomConditionNotes}
            onChange={(e) => setRoomConditionNotes(e.target.value)}
            rows={2}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCheckinOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={submittingCheckin}>
              {t('allocations.checkin.submit')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Check-out Handover Modal */}
      <Modal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title={t('allocations.checkout.title')}
      >
        <form onSubmit={(e) => void handleCheckOut(e)} className="space-y-3">
          <Input
            label={t('allocations.checkout.reason')}
            value={checkoutReason}
            onChange={(e) => setCheckoutReason(e.target.value)}
            required
          />
          <Select
            label={t('allocations.checkout.roomCondition')}
            value={roomCondition}
            onChange={(e) => setRoomCondition(e.target.value as CheckoutRoomCondition)}
            options={[
              { value: 'good', label: t('allocations.checkout.condition.good') },
              {
                value: 'needs_cleaning',
                label: t('allocations.checkout.condition.needs_cleaning'),
              },
              { value: 'damaged', label: t('allocations.checkout.condition.damaged') },
              {
                value: 'maintenance_required',
                label: t('allocations.checkout.condition.maintenance_required'),
              },
            ]}
          />
          <Input
            label={t('allocations.checkout.outstandingRef')}
            value={outstandingRef}
            onChange={(e) => setOutstandingRef(e.target.value)}
          />
          <Textarea
            label={t('allocations.checkout.damageNotes')}
            value={damageNotes}
            onChange={(e) => setDamageNotes(e.target.value)}
            rows={2}
          />
          <Textarea
            label={t('allocations.checkout.additionalNotes')}
            value={checkoutNotes}
            onChange={(e) => setCheckoutNotes(e.target.value)}
            rows={2}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCheckoutOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={submittingCheckout}>
              {t('allocations.checkout.submit')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Transfer Modal */}
      <Modal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title={t('allocations.transfer.title')}
      >
        <form onSubmit={(e) => void handleTransfer(e)} className="space-y-3">
          <Select
            label={t('allocations.transfer.destinationBed')}
            value={toBedId}
            onChange={(e) => {
              setToBedId(e.target.value);
              const found = availableBeds.find((b) => b.bedId === e.target.value);
              if (found) setTransferRent(found.monthlyRent);
            }}
            options={availableBeds.map((b) => ({
              value: b.bedId,
              label: `${b.propertyName} · ${b.roomNumber} · ${b.bedLabel} (${formatCurrency(Number(b.monthlyRent))})`,
            }))}
          />
          <Input
            type="date"
            label={t('allocations.transfer.effectiveDate')}
            value={transferDate}
            onChange={(e) => setTransferDate(e.target.value)}
            required
          />
          <Input
            label={t('allocations.transfer.newRent')}
            value={transferRent}
            onChange={(e) => setTransferRent(e.target.value)}
          />
          <Textarea
            label={t('allocations.transfer.reason')}
            value={transferReason}
            onChange={(e) => setTransferReason(e.target.value)}
            rows={2}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setTransferOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={!toBedId} loading={submittingTransfer}>
              {t('allocations.transfer.submit')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Cancel Modal */}
      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={t('allocations.cancelModal.title', { code: allocation?.allocationCode ?? '' })}
      >
        <form onSubmit={(e) => void handleCancel(e)} className="space-y-3">
          <Textarea
            label={t('allocations.cancelModal.reason')}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            rows={3}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCancelOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="danger" loading={submittingCancel}>
              {t('allocations.actions.cancel')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
