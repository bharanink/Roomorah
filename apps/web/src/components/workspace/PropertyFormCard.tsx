import { zodResolver } from '@hookform/resolvers/zod';
import { ApiClientError } from '@roomorah/api-client';
import type {
  AccommodationGenderType,
  BusinessPropertyType,
  PropertyData,
} from '@roomorah/shared-types';
import { propertySchema } from '@roomorah/validation';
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

type PropertyFormValues = z.infer<typeof propertySchema>;

const PROPERTY_TYPES: readonly BusinessPropertyType[] = [
  'pg_accommodation',
  'hostel',
  'coliving',
  'rental_property',
  'service_apartment',
];

const ACCOMMODATION_CATEGORIES: readonly AccommodationGenderType[] = [
  'male',
  'female',
  'co_ed',
  'not_specified',
];

export interface PropertyFormCardProps {
  initialData?: PropertyData | null;
  canEdit: boolean;
  onSaved: (property: PropertyData) => void;
  submitLabel?: string;
}

export function PropertyFormCard({
  initialData,
  canEdit,
  onSaved,
  submitLabel,
}: PropertyFormCardProps) {
  const { t } = useLocale();
  const { pushToast } = useToast();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PropertyFormValues>({
    resolver: zodResolver(propertySchema) as Resolver<PropertyFormValues>,
    defaultValues: {
      propertyName: initialData?.propertyName ?? '',
      propertyCode: initialData?.propertyCode ?? '',
      propertyType: initialData?.propertyType ?? 'pg_accommodation',
      description: initialData?.description ?? '',
      contactPerson: initialData?.contactPerson ?? '',
      contactPhone: initialData?.contactPhone ?? '',
      email: initialData?.email ?? '',
      addressLine1: initialData?.addressLine1 ?? '',
      addressLine2: initialData?.addressLine2 ?? '',
      city: initialData?.city ?? '',
      district: initialData?.district ?? '',
      state: initialData?.state ?? '',
      postalCode: initialData?.postalCode ?? '',
      country: initialData?.country ?? 'India',
      accommodationType: initialData?.accommodationType ?? 'not_specified',
    },
  });

  useEffect(() => {
    if (initialData) {
      reset({
        propertyName: initialData.propertyName,
        propertyCode: initialData.propertyCode,
        propertyType: initialData.propertyType,
        description: initialData.description ?? '',
        contactPerson: initialData.contactPerson,
        contactPhone: initialData.contactPhone,
        email: initialData.email ?? '',
        addressLine1: initialData.addressLine1,
        addressLine2: initialData.addressLine2 ?? '',
        city: initialData.city,
        district: initialData.district,
        state: initialData.state,
        postalCode: initialData.postalCode,
        country: initialData.country,
        accommodationType: initialData.accommodationType,
      });
    }
  }, [initialData, reset]);

  const translateValidation = (code?: string) => {
    if (!code) return undefined;
    return code.startsWith('validation.') ? t(code as Parameters<typeof t>[0]) : code;
  };

  const onSubmit = async (rawValues: PropertyFormValues) => {
    setSubmitError(null);
    try {
      const parsed = propertySchema.parse(rawValues);
      const res = initialData
        ? await apiClient.updateProperty(initialData.id, parsed)
        : await apiClient.createProperty(parsed);
      pushToast({
        type: 'success',
        title: initialData ? t('properties.updatedToast') : t('properties.createdToast'),
      });
      onSaved(res.data.property);
    } catch (error) {
      setSubmitError(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    }
  };

  const propertyTypeOptions = PROPERTY_TYPES.map((type) => ({
    value: type,
    label: t(`business.type.${type}` as Parameters<typeof t>[0]),
  }));

  const accommodationOptions = ACCOMMODATION_CATEGORIES.map((category) => ({
    value: category,
    label: t(`properties.accommodation.${category}` as Parameters<typeof t>[0]),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{initialData ? t('properties.edit') : t('properties.add')}</CardTitle>
        <CardDescription>{t('properties.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        {submitError && (
          <div className="mb-5">
            <ErrorState title={t('properties.title')} description={submitError} />
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t('properties.name')}
              disabled={!canEdit}
              error={translateValidation(errors.propertyName?.message)}
              {...register('propertyName')}
            />
            <Input
              label={t('properties.code')}
              helperText={t('properties.codeHint')}
              disabled={!canEdit}
              error={translateValidation(errors.propertyCode?.message)}
              {...register('propertyCode')}
            />
            <Select
              label={t('properties.type')}
              disabled={!canEdit}
              options={propertyTypeOptions}
              error={translateValidation(errors.propertyType?.message)}
              {...register('propertyType')}
            />
            <Select
              label={t('properties.accommodationType')}
              disabled={!canEdit}
              options={accommodationOptions}
              error={translateValidation(errors.accommodationType?.message)}
              {...register('accommodationType')}
            />
            <Input
              label={t('properties.contactPerson')}
              disabled={!canEdit}
              error={translateValidation(errors.contactPerson?.message)}
              {...register('contactPerson')}
            />
            <Input
              label={t('properties.contactPhone')}
              type="tel"
              disabled={!canEdit}
              error={translateValidation(errors.contactPhone?.message)}
              {...register('contactPhone')}
            />
            <Input
              label={t('properties.email')}
              type="email"
              disabled={!canEdit}
              error={translateValidation(errors.email?.message)}
              {...register('email')}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t('business.address1')}
              disabled={!canEdit}
              error={translateValidation(errors.addressLine1?.message)}
              {...register('addressLine1')}
            />
            <Input
              label={t('business.address2')}
              disabled={!canEdit}
              error={translateValidation(errors.addressLine2?.message)}
              {...register('addressLine2')}
            />
            <Input
              label={t('business.city')}
              disabled={!canEdit}
              error={translateValidation(errors.city?.message)}
              {...register('city')}
            />
            <Input
              label={t('business.district')}
              disabled={!canEdit}
              error={translateValidation(errors.district?.message)}
              {...register('district')}
            />
            <Input
              label={t('business.state')}
              disabled={!canEdit}
              error={translateValidation(errors.state?.message)}
              {...register('state')}
            />
            <Input
              label={t('business.postalCode')}
              disabled={!canEdit}
              error={translateValidation(errors.postalCode?.message)}
              {...register('postalCode')}
            />
            <Input
              label={t('business.country')}
              disabled={!canEdit}
              error={translateValidation(errors.country?.message)}
              {...register('country')}
            />
          </div>

          <Textarea
            label={t('business.description')}
            disabled={!canEdit}
            rows={3}
            error={translateValidation(errors.description?.message)}
            {...register('description')}
          />

          {canEdit && (
            <div className="flex justify-end">
              <Button type="submit" loading={isSubmitting}>
                {submitLabel ?? t('properties.save')}
              </Button>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
