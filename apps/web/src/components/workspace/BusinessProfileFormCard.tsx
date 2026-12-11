import { zodResolver } from '@hookform/resolvers/zod';
import { ApiClientError } from '@roomorah/api-client';
import type { BusinessProfileData, BusinessPropertyType } from '@roomorah/shared-types';
import {
  ALLOWED_LOGO_MIME_TYPES,
  MAX_LOGO_SIZE_BYTES,
  businessProfileSchema,
} from '@roomorah/validation';
import { Building2, ImagePlus, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import type { z } from 'zod';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  Modal,
  Select,
  Textarea,
  useToast,
} from '../ui';

type BusinessProfileFormValues = z.infer<typeof businessProfileSchema>;

const BUSINESS_TYPES: readonly BusinessPropertyType[] = [
  'pg_accommodation',
  'hostel',
  'coliving',
  'rental_property',
  'service_apartment',
];

function usePrivateLogoPreview(hasLogo: boolean, updatedAt?: string) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!hasLogo) {
      setPreviewUrl(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    const loadLogo = async () => {
      try {
        const res = await fetch(apiClient.getBusinessLogoUrl(updatedAt), {
          credentials: 'include',
        });
        if (!res.ok) return;
        const contentType = res.headers.get('content-type') ?? '';
        if (!contentType.startsWith('image/')) return;
        const blob = await res.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(objectUrl);
      } catch {
        // Ignore preview fetch errors in restricted environments
      }
    };

    void loadLogo();

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [hasLogo, updatedAt]);

  return previewUrl;
}

export interface BusinessProfileFormCardProps {
  initialData: BusinessProfileData | null;
  canEdit: boolean;
  onSaved: (profile: BusinessProfileData) => void;
  submitLabel?: string;
}

export function BusinessProfileFormCard({
  initialData,
  canEdit,
  onSaved,
  submitLabel,
}: BusinessProfileFormCardProps) {
  const { t } = useLocale();
  const { pushToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [removingLogo, setRemovingLogo] = useState(false);

  const previewUrl = usePrivateLogoPreview(Boolean(initialData?.hasLogo), initialData?.updatedAt);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BusinessProfileFormValues>({
    resolver: zodResolver(businessProfileSchema) as Resolver<BusinessProfileFormValues>,
    defaultValues: {
      businessName: initialData?.businessName ?? '',
      displayName: initialData?.displayName ?? '',
      businessType: initialData?.businessType ?? 'pg_accommodation',
      primaryContactName: initialData?.primaryContactName ?? '',
      contactEmail: initialData?.contactEmail ?? '',
      contactPhone: initialData?.contactPhone ?? '',
      alternatePhone: initialData?.alternatePhone ?? '',
      website: initialData?.website ?? '',
      addressLine1: initialData?.addressLine1 ?? '',
      addressLine2: initialData?.addressLine2 ?? '',
      city: initialData?.city ?? '',
      district: initialData?.district ?? '',
      state: initialData?.state ?? '',
      postalCode: initialData?.postalCode ?? '',
      country: initialData?.country ?? 'India',
      description: initialData?.description ?? '',
    },
  });

  useEffect(() => {
    if (initialData) {
      reset({
        businessName: initialData.businessName,
        displayName: initialData.displayName,
        businessType: initialData.businessType,
        primaryContactName: initialData.primaryContactName,
        contactEmail: initialData.contactEmail,
        contactPhone: initialData.contactPhone,
        alternatePhone: initialData.alternatePhone ?? '',
        website: initialData.website ?? '',
        addressLine1: initialData.addressLine1,
        addressLine2: initialData.addressLine2 ?? '',
        city: initialData.city,
        district: initialData.district,
        state: initialData.state,
        postalCode: initialData.postalCode,
        country: initialData.country,
        description: initialData.description ?? '',
      });
    }
  }, [initialData, reset]);

  const translateValidation = (code?: string) => {
    if (!code) return undefined;
    return code.startsWith('validation.') ? t(code as Parameters<typeof t>[0]) : code;
  };

  const onSubmit = async (rawValues: BusinessProfileFormValues) => {
    setSubmitError(null);
    try {
      const parsed = businessProfileSchema.parse(rawValues);
      const res = initialData
        ? await apiClient.updateBusinessProfile(parsed)
        : await apiClient.createBusinessProfile(parsed);
      pushToast({ type: 'success', title: t('business.savedToast') });
      onSaved(res.data.businessProfile);
    } catch (error) {
      setSubmitError(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    }
  };

  const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setLogoError(null);
    if (
      !ALLOWED_LOGO_MIME_TYPES.includes(file.type as (typeof ALLOWED_LOGO_MIME_TYPES)[number]) ||
      file.size <= 0 ||
      file.size > MAX_LOGO_SIZE_BYTES
    ) {
      setLogoError(t('business.logoInvalidError'));
      return;
    }

    const formData = new FormData();
    formData.append('file', file);

    setUploadingLogo(true);
    try {
      const res = await apiClient.uploadBusinessLogo(formData);
      pushToast({ type: 'success', title: t('business.logoUploadedToast') });
      onSaved(res.data.businessProfile);
    } catch (error) {
      setLogoError(
        error instanceof ApiClientError ? error.message : t('business.logoInvalidError'),
      );
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleDeleteLogo = async () => {
    setRemovingLogo(true);
    setLogoError(null);
    try {
      const res = await apiClient.deleteBusinessLogo();
      setConfirmRemoveOpen(false);
      pushToast({ type: 'success', title: t('business.logoRemovedToast') });
      onSaved(res.data.businessProfile);
    } catch (error) {
      setLogoError(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setRemovingLogo(false);
    }
  };

  const businessTypeOptions = BUSINESS_TYPES.map((type) => ({
    value: type,
    label: t(`business.type.${type}` as Parameters<typeof t>[0]),
  }));

  return (
    <div className="space-y-6">
      {initialData && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ImagePlus
                className="h-5 w-5 text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              <span>{t('business.logoTitle')}</span>
            </CardTitle>
            <CardDescription>{t('business.logoHint')}</CardDescription>
          </CardHeader>
          <CardContent>
            {logoError && (
              <div className="mb-4">
                <ErrorState title={t('business.logoTitle')} description={logoError} />
              </div>
            )}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-line-subtle bg-surface-subtle">
                {initialData.hasLogo && previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={initialData.displayName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Building2 className="h-8 w-8 text-ink-muted" aria-hidden="true" />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  aria-label={t('business.logoUpload')}
                  className="sr-only"
                  onChange={handleFileSelected}
                  disabled={!canEdit || uploadingLogo}
                />
                {canEdit && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      loading={uploadingLogo}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {initialData.hasLogo ? t('business.logoReplace') : t('business.logoUpload')}
                      </span>
                    </Button>
                    {initialData.hasLogo && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmRemoveOpen(true)}
                        className="text-red-600 hover:text-red-700 dark:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        <span>{t('business.logoRemove')}</span>
                      </Button>
                    )}
                  </>
                )}
                {initialData.hasLogo && (
                  <Badge variant="success">{initialData.logoMimeType ?? 'IMAGE'}</Badge>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t('business.title')}</CardTitle>
          <CardDescription>{t('business.subtitle')}</CardDescription>
        </CardHeader>
        <CardContent>
          {submitError && (
            <div className="mb-5">
              <ErrorState title={t('business.title')} description={submitError} />
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label={t('business.name')}
                disabled={!canEdit}
                error={translateValidation(errors.businessName?.message)}
                {...register('businessName')}
              />
              <Input
                label={t('business.displayName')}
                disabled={!canEdit}
                error={translateValidation(errors.displayName?.message)}
                {...register('displayName')}
              />
              <Select
                label={t('business.type')}
                disabled={!canEdit}
                options={businessTypeOptions}
                error={translateValidation(errors.businessType?.message)}
                {...register('businessType')}
              />
              <Input
                label={t('business.primaryContact')}
                disabled={!canEdit}
                error={translateValidation(errors.primaryContactName?.message)}
                {...register('primaryContactName')}
              />
              <Input
                label={t('business.contactEmail')}
                type="email"
                disabled={!canEdit}
                error={translateValidation(errors.contactEmail?.message)}
                {...register('contactEmail')}
              />
              <Input
                label={t('business.contactPhone')}
                type="tel"
                disabled={!canEdit}
                error={translateValidation(errors.contactPhone?.message)}
                {...register('contactPhone')}
              />
              <Input
                label={t('business.alternatePhone')}
                type="tel"
                disabled={!canEdit}
                error={translateValidation(errors.alternatePhone?.message)}
                {...register('alternatePhone')}
              />
              <Input
                label={t('business.website')}
                type="url"
                placeholder="https://example.in"
                disabled={!canEdit}
                error={translateValidation(errors.website?.message)}
                {...register('website')}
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
                  {submitLabel ?? t('business.save')}
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      <Modal
        open={confirmRemoveOpen}
        onClose={() => setConfirmRemoveOpen(false)}
        title={t('business.logoRemoveConfirmTitle')}
        description={t('business.logoRemoveConfirmDesc')}
        closeLabel={t('common.close')}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmRemoveOpen(false)}
            >
              {t('common.close')}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={removingLogo}
              onClick={handleDeleteLogo}
              className="bg-red-600 hover:bg-red-700"
            >
              {t('business.logoRemove')}
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-secondary">{t('business.logoRemoveConfirmDesc')}</p>
      </Modal>
    </div>
  );
}
