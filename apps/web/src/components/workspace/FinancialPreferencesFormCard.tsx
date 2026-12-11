import { zodResolver } from '@hookform/resolvers/zod';
import { ApiClientError } from '@roomorah/api-client';
import type { LateFeeType, OrganizationPreferencesData } from '@roomorah/shared-types';
import { organizationPreferencesSchema } from '@roomorah/validation';
import { useEffect, useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import type { z } from 'zod';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  Select,
  useToast,
} from '../ui';

type PreferencesFormValues = z.infer<typeof organizationPreferencesSchema>;

const LATE_FEE_TYPES: readonly LateFeeType[] = ['none', 'fixed', 'percentage'];

export interface FinancialPreferencesFormCardProps {
  initialData?: OrganizationPreferencesData | null;
  defaultReceiptName?: string;
  canEdit: boolean;
  onSaved: (preferences: OrganizationPreferencesData) => void;
  submitLabel?: string;
}

export function FinancialPreferencesFormCard({
  initialData,
  defaultReceiptName = '',
  canEdit,
  onSaved,
  submitLabel,
}: FinancialPreferencesFormCardProps) {
  const { t } = useLocale();
  const { pushToast } = useToast();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<PreferencesFormValues>({
    resolver: zodResolver(organizationPreferencesSchema) as Resolver<PreferencesFormValues>,
    defaultValues: {
      defaultCurrency: 'INR',
      billingFrequency: 'monthly',
      rentDueDay: initialData?.rentDueDay ?? 5,
      gracePeriodDays: initialData?.gracePeriodDays ?? 3,
      lateFeeType: initialData?.lateFeeType ?? 'none',
      lateFeeValue: initialData?.lateFeeValue ?? '0.00',
      defaultSecurityDeposit: initialData?.defaultSecurityDeposit ?? '5000.00',
      paymentRemindersEnabled: initialData?.paymentRemindersEnabled ?? true,
      receiptDisplayName: initialData?.receiptDisplayName ?? defaultReceiptName,
    },
  });

  useEffect(() => {
    if (initialData) {
      reset({
        defaultCurrency: initialData.defaultCurrency,
        billingFrequency: initialData.billingFrequency,
        rentDueDay: initialData.rentDueDay,
        gracePeriodDays: initialData.gracePeriodDays,
        lateFeeType: initialData.lateFeeType,
        lateFeeValue: initialData.lateFeeValue,
        defaultSecurityDeposit: initialData.defaultSecurityDeposit,
        paymentRemindersEnabled: initialData.paymentRemindersEnabled,
        receiptDisplayName: initialData.receiptDisplayName,
      });
    }
  }, [initialData, reset]);

  const lateFeeType = watch('lateFeeType');

  const translateValidation = (code?: string) => {
    if (!code) return undefined;
    return code.startsWith('validation.') ? t(code as Parameters<typeof t>[0]) : code;
  };

  const onSubmit = async (rawValues: PreferencesFormValues) => {
    setSubmitError(null);
    try {
      const parsed = organizationPreferencesSchema.parse(rawValues);
      const res = await apiClient.upsertOrganizationPreferences(parsed);
      pushToast({ type: 'success', title: t('prefs.savedToast') });
      onSaved(res.data.preferences);
    } catch (error) {
      setSubmitError(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    }
  };

  const lateFeeOptions = LATE_FEE_TYPES.map((type) => ({
    value: type,
    label: t(`prefs.lateFee.${type}` as Parameters<typeof t>[0]),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('prefs.title')}</CardTitle>
        <CardDescription>{t('prefs.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        {submitError && (
          <div className="mb-5">
            <ErrorState title={t('prefs.title')} description={submitError} />
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label={t('prefs.currency')}
              disabled
              options={[{ value: 'INR', label: 'INR (₹)' }]}
              {...register('defaultCurrency')}
            />
            <Select
              label={t('prefs.billingFrequency')}
              disabled
              options={[{ value: 'monthly', label: t('prefs.billingMonthly') }]}
              {...register('billingFrequency')}
            />
            <Input
              label={t('prefs.rentDueDay')}
              type="number"
              min={1}
              max={28}
              disabled={!canEdit}
              error={translateValidation(errors.rentDueDay?.message)}
              {...register('rentDueDay')}
            />
            <Input
              label={t('prefs.gracePeriod')}
              type="number"
              min={0}
              max={30}
              disabled={!canEdit}
              error={translateValidation(errors.gracePeriodDays?.message)}
              {...register('gracePeriodDays')}
            />
            <Select
              label={t('prefs.lateFeeType')}
              disabled={!canEdit}
              options={lateFeeOptions}
              error={translateValidation(errors.lateFeeType?.message)}
              {...register('lateFeeType')}
            />
            <Input
              label={t('prefs.lateFeeValue')}
              disabled={!canEdit || lateFeeType === 'none'}
              placeholder="0.00"
              error={translateValidation(errors.lateFeeValue?.message)}
              {...register('lateFeeValue')}
            />
            <Input
              label={t('prefs.securityDeposit')}
              disabled={!canEdit}
              placeholder="5000.00"
              error={translateValidation(errors.defaultSecurityDeposit?.message)}
              {...register('defaultSecurityDeposit')}
            />
            <Input
              label={t('prefs.receiptDisplayName')}
              disabled={!canEdit}
              error={translateValidation(errors.receiptDisplayName?.message)}
              {...register('receiptDisplayName')}
            />
          </div>

          <label className="flex items-center gap-3 rounded-xl border border-line-subtle bg-surface-subtle/50 px-3.5 py-3 text-sm text-ink-primary cursor-pointer">
            <input
              type="checkbox"
              disabled={!canEdit}
              className="h-4 w-4 rounded border-line-strong text-brand-600 focus:ring-brand-500"
              {...register('paymentRemindersEnabled')}
            />
            <span>{t('prefs.remindersEnabled')}</span>
          </label>

          {canEdit && (
            <div className="flex justify-end">
              <Button type="submit" loading={isSubmitting}>
                {submitLabel ?? t('prefs.save')}
              </Button>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
