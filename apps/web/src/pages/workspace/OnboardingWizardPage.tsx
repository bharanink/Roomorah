import { ApiClientError } from '@roomorah/api-client';
import type { OnboardingStatePayload } from '@roomorah/shared-types';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  CircleCheck,
  IndianRupee,
  Settings2,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  LoadingState,
  useToast,
} from '../../components/ui';
import { BusinessProfileFormCard } from '../../components/workspace/BusinessProfileFormCard';
import { FinancialPreferencesFormCard } from '../../components/workspace/FinancialPreferencesFormCard';
import { PropertyFormCard } from '../../components/workspace/PropertyFormCard';
import { PropertySettingsFormCard } from '../../components/workspace/PropertySettingsFormCard';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

const TOTAL_STEPS = 6;

function mergeCompleted(existing: readonly number[], additions: readonly number[]): number[] {
  return Array.from(new Set([...existing, ...additions])).sort((a, b) => a - b);
}

export function OnboardingWizardPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency } = useLocale();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [state, setState] = useState<OnboardingStatePayload | null>(null);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savingStep, setSavingStep] = useState(false);
  const [completing, setCompleting] = useState(false);

  const canManageOnboarding = hasPermission('onboarding.manage');
  const canEditProfile = hasPermission('business_profile.manage');
  const canCreateProperty = hasPermission('properties.create');
  const canEditProperty = hasPermission('properties.update');
  const canEditSettings = hasPermission('property_settings.manage');
  const canEditPrefs = hasPermission('organization_preferences.manage');

  const loadOnboarding = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getOnboarding();
      setState(res.data);
      setStep(Math.min(TOTAL_STEPS, Math.max(1, res.data.progress.currentStep)));
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadOnboarding();
  }, [loadOnboarding, activeWorkspace?.organization.id]);

  const persistStep = async (nextStep: number, markSteps: readonly number[] = []) => {
    if (!state) return;
    const clamped = Math.min(TOTAL_STEPS, Math.max(1, nextStep));
    const completedSteps = mergeCompleted(state.progress.completedSteps, markSteps);
    setStep(clamped);
    setState((prev) =>
      prev
        ? {
            ...prev,
            progress: { ...prev.progress, currentStep: clamped, completedSteps },
          }
        : prev,
    );

    if (!canManageOnboarding) return;
    setSavingStep(true);
    try {
      const res = await apiClient.updateOnboardingProgress({
        currentStep: clamped,
        completedSteps,
      });
      setState((prev) => (prev ? { ...prev, progress: res.data.progress } : prev));
    } catch {
      // Allow UI navigation even if background progress sync encounters a transient error
    } finally {
      setSavingStep(false);
    }
  };

  const handleComplete = async () => {
    setErrorMsg(null);
    setCompleting(true);
    try {
      await apiClient.completeOnboarding();
      pushToast({ type: 'success', title: t('onboarding.completedToast') });
      navigate(localizedPath('/app'), { replace: true });
    } catch (error) {
      setErrorMsg(
        error instanceof ApiClientError ? error.message : t('onboarding.missingRequirements'),
      );
    } finally {
      setCompleting(false);
    }
  };

  const stepLabels = [
    t('onboarding.step1.title'),
    t('onboarding.step2.title'),
    t('onboarding.step3.title'),
    t('onboarding.step4.title'),
    t('onboarding.step5.title'),
    t('onboarding.step6.title'),
  ];

  const firstProperty = state?.properties[0] ?? null;
  const readyToComplete = Boolean(
    state?.businessProfile && state.properties.length > 0 && state.organizationPreferences,
  );

  return (
    <>
      <SeoHead
        title={t('seo.workspace.title')}
        description={t('seo.workspace.description')}
        basePath="/app/onboarding"
        noindex
      />

      <div className="space-y-6">
        <div className="rounded-2xl border border-line-subtle bg-surface-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Badge variant="brand">
                {t('onboarding.stepOf', { current: step, total: TOTAL_STEPS })}
              </Badge>
              <h1 className="mt-2 text-2xl font-bold text-ink-primary">{t('onboarding.title')}</h1>
            </div>
            {state?.progress.isCompleted && (
              <Badge variant="success">{t('workspace.dashboard.onboardingDone')}</Badge>
            )}
          </div>

          <ol
            aria-label={t('onboarding.title')}
            className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
          >
            {stepLabels.map((label, index) => {
              const stepNumber = index + 1;
              const isCurrent = step === stepNumber;
              const isDone = state?.progress.completedSteps.includes(stepNumber) ?? false;
              return (
                <li key={stepNumber}>
                  <button
                    type="button"
                    onClick={() => void persistStep(stepNumber)}
                    className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      isCurrent
                        ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200'
                        : isDone
                          ? 'border-emerald-500/40 bg-emerald-50/70 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
                          : 'border-line-subtle bg-surface-subtle/40 text-ink-secondary hover:bg-surface-subtle'
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                    ) : (
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-surface-card text-[10px] font-bold">
                        {stepNumber}
                      </span>
                    )}
                    <span className="truncate">{label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        {loading && <LoadingState label={t('common.loading')} />}

        {!loading && errorMsg && (
          <ErrorState
            title={t('onboarding.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadOnboarding()}
          />
        )}

        {!loading && state && (
          <>
            {step === 1 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles
                      className="h-5 w-5 text-brand-600 dark:text-brand-400"
                      aria-hidden="true"
                    />
                    <span>{t('onboarding.step1.title')}</span>
                  </CardTitle>
                  <CardDescription>{t('onboarding.step1.desc')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-4">
                      <Building2
                        className="h-5 w-5 text-brand-600 dark:text-brand-400"
                        aria-hidden="true"
                      />
                      <p className="mt-2 text-sm font-semibold text-ink-primary">
                        {t('onboarding.step2.title')}
                      </p>
                    </div>
                    <div className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-4">
                      <Building2 className="h-5 w-5 text-tealAccent-600" aria-hidden="true" />
                      <p className="mt-2 text-sm font-semibold text-ink-primary">
                        {t('onboarding.step3.title')}
                      </p>
                    </div>
                    <div className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-4">
                      <Settings2 className="h-5 w-5 text-amber-600" aria-hidden="true" />
                      <p className="mt-2 text-sm font-semibold text-ink-primary">
                        {t('onboarding.step4.title')}
                      </p>
                    </div>
                    <div className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-4">
                      <IndianRupee className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                      <p className="mt-2 text-sm font-semibold text-ink-primary">
                        {t('onboarding.step5.title')}
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      loading={savingStep}
                      onClick={() => void persistStep(2, [1])}
                    >
                      <span>{t('onboarding.next')}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <BusinessProfileFormCard
                  initialData={state.businessProfile}
                  canEdit={canEditProfile}
                  submitLabel={t('onboarding.next')}
                  onSaved={(profile) => {
                    setState((prev) => (prev ? { ...prev, businessProfile: profile } : prev));
                    void persistStep(3, [1, 2]);
                  }}
                />
                <div className="flex items-center justify-between">
                  <Button type="button" variant="outline" onClick={() => void persistStep(1)}>
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>{t('onboarding.prev')}</span>
                  </Button>
                  {state.businessProfile && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => void persistStep(3, [1, 2])}
                    >
                      <span>{t('onboarding.skipOptional')}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <PropertyFormCard
                  initialData={firstProperty}
                  canEdit={firstProperty ? canEditProperty : canCreateProperty}
                  submitLabel={t('onboarding.next')}
                  onSaved={(savedProp) => {
                    setState((prev) => {
                      if (!prev) return prev;
                      const rest = prev.properties.filter((p) => p.id !== savedProp.id);
                      return { ...prev, properties: [savedProp, ...rest] };
                    });
                    void persistStep(4, [1, 3]);
                  }}
                />
                <div className="flex items-center justify-between">
                  <Button type="button" variant="outline" onClick={() => void persistStep(2)}>
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>{t('onboarding.prev')}</span>
                  </Button>
                  {firstProperty && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => void persistStep(4, [1, 3])}
                    >
                      <span>{t('onboarding.skipOptional')}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                {firstProperty ? (
                  <PropertySettingsFormCard
                    propertyId={firstProperty.id}
                    initialData={state.firstPropertySettings}
                    canEdit={canEditSettings}
                    submitLabel={t('onboarding.next')}
                    onSaved={(settings) => {
                      setState((prev) =>
                        prev ? { ...prev, firstPropertySettings: settings } : prev,
                      );
                      void persistStep(5, [1, 4]);
                    }}
                  />
                ) : (
                  <ErrorState
                    title={t('properties.emptyTitle')}
                    description={t('properties.emptyDesc')}
                    retryLabel={t('onboarding.prev')}
                    onRetry={() => void persistStep(3)}
                  />
                )}
                <div className="flex items-center justify-between">
                  <Button type="button" variant="outline" onClick={() => void persistStep(3)}>
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>{t('onboarding.prev')}</span>
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => void persistStep(5, [1, 4])}>
                    <span>{t('onboarding.skipOptional')}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-4">
                <FinancialPreferencesFormCard
                  initialData={state.organizationPreferences}
                  defaultReceiptName={
                    state.businessProfile?.displayName ?? activeWorkspace?.organization.name ?? ''
                  }
                  canEdit={canEditPrefs}
                  submitLabel={t('onboarding.next')}
                  onSaved={(preferences) => {
                    setState((prev) =>
                      prev ? { ...prev, organizationPreferences: preferences } : prev,
                    );
                    void persistStep(6, [1, 5]);
                  }}
                />
                <div className="flex items-center justify-between">
                  <Button type="button" variant="outline" onClick={() => void persistStep(4)}>
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>{t('onboarding.prev')}</span>
                  </Button>
                  {state.organizationPreferences && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => void persistStep(6, [1, 5])}
                    >
                      <span>{t('onboarding.skipOptional')}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            )}

            {step === 6 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <CircleCheck className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                    <span>{t('onboarding.step6.title')}</span>
                  </CardTitle>
                  <CardDescription>{t('onboarding.step6.desc')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  {!readyToComplete && (
                    <ErrorState
                      title={t('onboarding.step6.title')}
                      description={t('onboarding.missingRequirements')}
                    />
                  )}

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-4">
                      <p className="text-xs font-medium text-ink-muted">
                        {t('onboarding.step2.title')}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-ink-primary">
                        {state.businessProfile?.displayName ?? '—'}
                      </p>
                      <p className="mt-1 text-xs text-ink-secondary">
                        {state.businessProfile
                          ? `${state.businessProfile.city}, ${state.businessProfile.state}`
                          : ''}
                      </p>
                    </div>
                    <div className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-4">
                      <p className="text-xs font-medium text-ink-muted">
                        {t('onboarding.step3.title')}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-ink-primary">
                        {firstProperty?.propertyName ?? '—'}
                      </p>
                      <p className="mt-1 text-xs text-ink-secondary">
                        {firstProperty
                          ? `${firstProperty.propertyCode} · ${firstProperty.city}`
                          : ''}
                      </p>
                    </div>
                    <div className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-4">
                      <p className="text-xs font-medium text-ink-muted">
                        {t('onboarding.step5.title')}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-ink-primary">
                        {state.organizationPreferences
                          ? formatCurrency(
                              Number(state.organizationPreferences.defaultSecurityDeposit),
                            )
                          : '—'}
                      </p>
                      <p className="mt-1 text-xs text-ink-secondary">
                        {state.organizationPreferences
                          ? `${state.organizationPreferences.receiptDisplayName}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Button type="button" variant="outline" onClick={() => void persistStep(5)}>
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      <span>{t('onboarding.prev')}</span>
                    </Button>
                    <Button
                      type="button"
                      disabled={!readyToComplete || !canManageOnboarding}
                      loading={completing}
                      onClick={handleComplete}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>{t('onboarding.completeBtn')}</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    </>
  );
}
