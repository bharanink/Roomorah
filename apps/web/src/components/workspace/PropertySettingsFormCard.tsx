import { zodResolver } from '@hookform/resolvers/zod';
import { ApiClientError } from '@roomorah/api-client';
import type { FoodAvailability, PropertySettingsData } from '@roomorah/shared-types';
import { propertySettingsSchema } from '@roomorah/validation';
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
  Textarea,
  useToast,
} from '../ui';

type PropertySettingsFormValues = z.infer<typeof propertySettingsSchema>;

const FOOD_OPTIONS: readonly FoodAvailability[] = ['available', 'not_available', 'optional'];

export interface PropertySettingsFormCardProps {
  propertyId: string;
  initialData?: PropertySettingsData | null;
  canEdit: boolean;
  onSaved: (settings: PropertySettingsData) => void;
  submitLabel?: string;
}

export function PropertySettingsFormCard({
  propertyId,
  initialData,
  canEdit,
  onSaved,
  submitLabel,
}: PropertySettingsFormCardProps) {
  const { t } = useLocale();
  const { pushToast } = useToast();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PropertySettingsFormValues>({
    resolver: zodResolver(propertySettingsSchema) as Resolver<PropertySettingsFormValues>,
    defaultValues: {
      checkInPolicy: initialData?.checkInPolicy ?? '12:00 PM',
      checkOutPolicy: initialData?.checkOutPolicy ?? '11:00 AM',
      receptionPhone: initialData?.receptionPhone ?? '',
      emergencyContact: initialData?.emergencyContact ?? '',
      visitorPolicy: initialData?.visitorPolicy ?? '',
      foodAvailable: initialData?.foodAvailable ?? 'optional',
      wifiAvailable: initialData?.wifiAvailable ?? true,
      laundryAvailable: initialData?.laundryAvailable ?? false,
      parkingAvailable: initialData?.parkingAvailable ?? false,
      houseRules: initialData?.houseRules ?? '',
    },
  });

  useEffect(() => {
    if (initialData) {
      reset({
        checkInPolicy: initialData.checkInPolicy,
        checkOutPolicy: initialData.checkOutPolicy,
        receptionPhone: initialData.receptionPhone ?? '',
        emergencyContact: initialData.emergencyContact ?? '',
        visitorPolicy: initialData.visitorPolicy ?? '',
        foodAvailable: initialData.foodAvailable,
        wifiAvailable: initialData.wifiAvailable,
        laundryAvailable: initialData.laundryAvailable,
        parkingAvailable: initialData.parkingAvailable,
        houseRules: initialData.houseRules ?? '',
      });
    }
  }, [initialData, reset]);

  const translateValidation = (code?: string) => {
    if (!code) return undefined;
    return code.startsWith('validation.') ? t(code as Parameters<typeof t>[0]) : code;
  };

  const onSubmit = async (rawValues: PropertySettingsFormValues) => {
    setSubmitError(null);
    try {
      const parsed = propertySettingsSchema.parse(rawValues);
      const res = await apiClient.upsertPropertySettings(propertyId, parsed);
      pushToast({ type: 'success', title: t('propSettings.savedToast') });
      onSaved(res.data.settings);
    } catch (error) {
      setSubmitError(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    }
  };

  const foodOptions = FOOD_OPTIONS.map((food) => ({
    value: food,
    label: t(`propSettings.food.${food}` as Parameters<typeof t>[0]),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('propSettings.title')}</CardTitle>
        <CardDescription>{t('propSettings.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        {submitError && (
          <div className="mb-5">
            <ErrorState title={t('propSettings.title')} description={submitError} />
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t('propSettings.checkIn')}
              disabled={!canEdit}
              error={translateValidation(errors.checkInPolicy?.message)}
              {...register('checkInPolicy')}
            />
            <Input
              label={t('propSettings.checkOut')}
              disabled={!canEdit}
              error={translateValidation(errors.checkOutPolicy?.message)}
              {...register('checkOutPolicy')}
            />
            <Input
              label={t('propSettings.receptionPhone')}
              type="tel"
              disabled={!canEdit}
              error={translateValidation(errors.receptionPhone?.message)}
              {...register('receptionPhone')}
            />
            <Input
              label={t('propSettings.emergencyContact')}
              disabled={!canEdit}
              error={translateValidation(errors.emergencyContact?.message)}
              {...register('emergencyContact')}
            />
            <Select
              label={t('propSettings.foodAvailability')}
              disabled={!canEdit}
              options={foodOptions}
              error={translateValidation(errors.foodAvailable?.message)}
              {...register('foodAvailable')}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex items-center gap-3 rounded-xl border border-line-subtle bg-surface-subtle/50 px-3.5 py-3 text-sm text-ink-primary cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                className="h-4 w-4 rounded border-line-strong text-brand-600 focus:ring-brand-500"
                {...register('wifiAvailable')}
              />
              <span>{t('propSettings.wifi')}</span>
            </label>
            <label className="flex items-center gap-3 rounded-xl border border-line-subtle bg-surface-subtle/50 px-3.5 py-3 text-sm text-ink-primary cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                className="h-4 w-4 rounded border-line-strong text-brand-600 focus:ring-brand-500"
                {...register('laundryAvailable')}
              />
              <span>{t('propSettings.laundry')}</span>
            </label>
            <label className="flex items-center gap-3 rounded-xl border border-line-subtle bg-surface-subtle/50 px-3.5 py-3 text-sm text-ink-primary cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                className="h-4 w-4 rounded border-line-strong text-brand-600 focus:ring-brand-500"
                {...register('parkingAvailable')}
              />
              <span>{t('propSettings.parking')}</span>
            </label>
          </div>

          <Textarea
            label={t('propSettings.visitorPolicy')}
            disabled={!canEdit}
            rows={2}
            error={translateValidation(errors.visitorPolicy?.message)}
            {...register('visitorPolicy')}
          />

          <Textarea
            label={t('propSettings.houseRules')}
            disabled={!canEdit}
            rows={3}
            error={translateValidation(errors.houseRules?.message)}
            {...register('houseRules')}
          />

          {canEdit && (
            <div className="flex justify-end">
              <Button type="submit" loading={isSubmitting}>
                {submitLabel ?? t('propSettings.save')}
              </Button>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
