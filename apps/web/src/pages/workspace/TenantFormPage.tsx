import { ApiClientError } from '@roomorah/api-client';
import type { PropertyData, TenantGender } from '@roomorah/shared-types';
import { ArrowLeft, ArrowRight, Check, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export function TenantFormPage() {
  const { tenantId } = useParams();
  const isEdit = Boolean(tenantId);
  const { activeWorkspace } = useAuth();
  const { t, localizedPath } = useLocale();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [properties, setProperties] = useState<readonly PropertyData[]>([]);

  // Step 1: Personal & Work
  const [propertyId, setPropertyId] = useState('');
  const [fullName, setFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<TenantGender | ''>('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [alternatePhone, setAlternatePhone] = useState('');
  const [email, setEmail] = useState('');
  const [currentAddress, setCurrentAddress] = useState('');
  const [permanentAddress, setPermanentAddress] = useState('');
  const [occupation, setOccupation] = useState('');
  const [organizationOrCollege, setOrganizationOrCollege] = useState('');
  const [designationOrCourse, setDesignationOrCourse] = useState('');

  // Step 2: Emergency Contact & Guardian
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyRelationship, setEmergencyRelationship] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [emergencyAlternatePhone, setEmergencyAlternatePhone] = useState('');
  const [emergencyAddress, setEmergencyAddress] = useState('');

  const [guardianName, setGuardianName] = useState('');
  const [guardianRelationship, setGuardianRelationship] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [guardianAddress, setGuardianAddress] = useState('');
  const [customReference, setCustomReference] = useState('');

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const init = async () => {
      setLoading(true);
      try {
        const propsRes = await apiClient.listProperties();
        if (!active) return;
        setProperties(propsRes.data.properties);

        if (isEdit && tenantId) {
          const res = await apiClient.getTenant(tenantId);
          if (!active) return;
          const ten = res.data.tenant;
          setPropertyId(ten.propertyId ?? '');
          setFullName(ten.fullName);
          setDateOfBirth(ten.dateOfBirth ?? '');
          setGender(ten.gender ?? '');
          setPhoneNumber(ten.phoneNumber);
          setAlternatePhone(ten.alternatePhone ?? '');
          setEmail(ten.email ?? '');
          setCurrentAddress(ten.currentAddress ?? '');
          setPermanentAddress(ten.permanentAddress ?? '');
          setOccupation(ten.occupation ?? '');
          setOrganizationOrCollege(ten.organizationOrCollege ?? '');
          setDesignationOrCourse(ten.designationOrCourse ?? '');
          setCustomReference(String(ten.customFields.referenceNote ?? ''));

          const ec = ten.emergencyContacts[0];
          if (ec) {
            setEmergencyName(ec.contactName);
            setEmergencyRelationship(ec.relationship);
            setEmergencyPhone(ec.phoneNumber);
            setEmergencyAlternatePhone(ec.alternatePhone ?? '');
            setEmergencyAddress(ec.address ?? '');
          }
          const g = ten.guardians[0];
          if (g) {
            setGuardianName(g.guardianName);
            setGuardianRelationship(g.relationship);
            setGuardianPhone(g.phoneNumber);
            setGuardianAddress(g.address ?? '');
          }
        }
      } catch (error) {
        if (active) {
          pushToast({
            type: 'error',
            title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [isEdit, tenantId, activeWorkspace?.organization.id, pushToast, t]);

  const validateStep1 = (): boolean => {
    if (fullName.trim().length < 2) {
      pushToast({ type: 'error', title: t('validation.fullNameMin') });
      return false;
    }
    if (!/^(\+91[-\s]?)?[6-9]\d{9}$/.test(phoneNumber.trim())) {
      pushToast({ type: 'error', title: t('validation.phoneInvalid') });
      return false;
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep1()) return;
    setSubmitting(true);

    const emergencyContacts =
      emergencyName.trim() && emergencyPhone.trim()
        ? [
            {
              contactName: emergencyName.trim(),
              relationship: emergencyRelationship.trim() || 'Family',
              phoneNumber: emergencyPhone.trim(),
              alternatePhone: emergencyAlternatePhone.trim() || null,
              address: emergencyAddress.trim() || null,
              isPrimary: true,
            },
          ]
        : [];

    const guardians =
      guardianName.trim() && guardianPhone.trim()
        ? [
            {
              guardianName: guardianName.trim(),
              relationship: guardianRelationship.trim() || 'Parent',
              phoneNumber: guardianPhone.trim(),
              address: guardianAddress.trim() || null,
              isPrimary: true,
            },
          ]
        : [];

    const customFields: Record<string, string | number | boolean | null> = customReference.trim()
      ? { referenceNote: customReference.trim() }
      : {};

    try {
      if (isEdit && tenantId) {
        await apiClient.updateTenant(tenantId, {
          propertyId: propertyId || null,
          fullName,
          dateOfBirth: dateOfBirth || null,
          gender: gender || null,
          phoneNumber,
          alternatePhone: alternatePhone || null,
          email: email || null,
          currentAddress: currentAddress || null,
          permanentAddress: permanentAddress || null,
          occupation: occupation || null,
          organizationOrCollege: organizationOrCollege || null,
          designationOrCourse: designationOrCourse || null,
          customFields,
          emergencyContacts,
          guardians,
        });
        pushToast({ type: 'success', title: t('tenants.savedToast') });
        navigate(localizedPath(`/app/tenants/${tenantId}`));
      } else {
        const res = await apiClient.createTenant({
          propertyId: propertyId || null,
          fullName,
          dateOfBirth: dateOfBirth || null,
          gender: gender || null,
          phoneNumber,
          alternatePhone: alternatePhone || null,
          email: email || null,
          currentAddress: currentAddress || null,
          permanentAddress: permanentAddress || null,
          occupation: occupation || null,
          organizationOrCollege: organizationOrCollege || null,
          designationOrCourse: designationOrCourse || null,
          customFields,
          emergencyContacts,
          guardians,
        });
        pushToast({ type: 'success', title: t('tenants.savedToast') });
        navigate(localizedPath(`/app/tenants/${res.data.tenant.id}`));
      }
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <SeoHead
        title={`${isEdit ? t('tenants.form.editTitle', { name: fullName }) : t('tenants.form.createTitle')} — Roomorah`}
        description={t('tenants.subtitle')}
        basePath="/app/tenants"
        noindex
      />

      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <Link
            to={localizedPath(isEdit && tenantId ? `/app/tenants/${tenantId}` : '/app/tenants')}
            className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('tenants.title')}</span>
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-ink-primary">
            {isEdit
              ? t('tenants.form.editTitle', { name: fullName })
              : t('tenants.form.createTitle')}
          </h1>
        </div>

        {/* 3-Step Registration Indicator */}
        <div className="grid grid-cols-3 gap-2">
          {([1, 2, 3] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                if (s === 1 || validateStep1()) setStep(s);
              }}
              className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                step === s
                  ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300'
                  : step > s
                    ? 'border-emerald-500/40 bg-emerald-50/40 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-300'
                    : 'border-line-subtle bg-surface-card text-ink-muted'
              }`}
            >
              {t(`tenants.wizard.step${s}` as Parameters<typeof t>[0])}
            </button>
          ))}
        </div>

        {loading ? (
          <Skeleton className="h-96 w-full" />
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)}>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  {t(`tenants.wizard.step${step}` as Parameters<typeof t>[0])}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {step === 1 && (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input
                        label={t('tenants.form.fullName')}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                      />
                      <Select
                        label={t('tenants.form.property')}
                        value={propertyId}
                        onChange={(e) => setPropertyId(e.target.value)}
                        options={[
                          { value: '', label: t('dashboard.topNav.allProperties') },
                          ...properties.map((p) => ({ value: p.id, label: p.propertyName })),
                        ]}
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <Input
                        label={t('tenants.form.phoneNumber')}
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        placeholder="+919876543210"
                        required
                      />
                      <Input
                        label={t('tenants.form.alternatePhone')}
                        value={alternatePhone}
                        onChange={(e) => setAlternatePhone(e.target.value)}
                      />
                      <Input
                        type="email"
                        label={t('tenants.form.email')}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input
                        type="date"
                        label={t('tenants.form.dateOfBirth')}
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                      />
                      <Select
                        label={t('tenants.form.gender')}
                        value={gender}
                        onChange={(e) => setGender(e.target.value as TenantGender | '')}
                        options={[
                          { value: '', label: '—' },
                          { value: 'male', label: t('tenants.gender.male') },
                          { value: 'female', label: t('tenants.gender.female') },
                          { value: 'other', label: t('tenants.gender.other') },
                          {
                            value: 'prefer_not_to_say',
                            label: t('tenants.gender.prefer_not_to_say'),
                          },
                        ]}
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <Input
                        label={t('tenants.form.occupation')}
                        value={occupation}
                        onChange={(e) => setOccupation(e.target.value)}
                      />
                      <Input
                        label={t('tenants.form.orgOrCollege')}
                        value={organizationOrCollege}
                        onChange={(e) => setOrganizationOrCollege(e.target.value)}
                      />
                      <Input
                        label={t('tenants.form.designationOrCourse')}
                        value={designationOrCourse}
                        onChange={(e) => setDesignationOrCourse(e.target.value)}
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Textarea
                        label={t('tenants.form.currentAddress')}
                        value={currentAddress}
                        onChange={(e) => setCurrentAddress(e.target.value)}
                      />
                      <Textarea
                        label={t('tenants.form.permanentAddress')}
                        value={permanentAddress}
                        onChange={(e) => setPermanentAddress(e.target.value)}
                      />
                    </div>

                    <div className="flex justify-end">
                      <Button
                        type="button"
                        onClick={() => {
                          if (validateStep1()) setStep(2);
                        }}
                      >
                        <span>{t('common.next')}</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </>
                )}

                {step === 2 && (
                  <>
                    <div className="space-y-3 rounded-xl border border-line-subtle p-4">
                      <p className="text-sm font-semibold text-ink-primary">
                        {t('tenants.form.emergencyTitle')}
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Input
                          label={t('tenants.form.emergencyName')}
                          value={emergencyName}
                          onChange={(e) => setEmergencyName(e.target.value)}
                        />
                        <Input
                          label={t('tenants.form.relationship')}
                          value={emergencyRelationship}
                          onChange={(e) => setEmergencyRelationship(e.target.value)}
                        />
                        <Input
                          label={t('tenants.form.phoneNumber')}
                          value={emergencyPhone}
                          onChange={(e) => setEmergencyPhone(e.target.value)}
                        />
                        <Input
                          label={t('tenants.form.alternatePhone')}
                          value={emergencyAlternatePhone}
                          onChange={(e) => setEmergencyAlternatePhone(e.target.value)}
                        />
                      </div>
                      <Textarea
                        label={t('tenants.form.currentAddress')}
                        value={emergencyAddress}
                        onChange={(e) => setEmergencyAddress(e.target.value)}
                      />
                    </div>

                    <div className="space-y-3 rounded-xl border border-line-subtle p-4">
                      <p className="text-sm font-semibold text-ink-primary">
                        {t('tenants.form.guardianTitle')}
                      </p>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Input
                          label={t('tenants.form.guardianName')}
                          value={guardianName}
                          onChange={(e) => setGuardianName(e.target.value)}
                        />
                        <Input
                          label={t('tenants.form.relationship')}
                          value={guardianRelationship}
                          onChange={(e) => setGuardianRelationship(e.target.value)}
                        />
                        <Input
                          label={t('tenants.form.phoneNumber')}
                          value={guardianPhone}
                          onChange={(e) => setGuardianPhone(e.target.value)}
                        />
                      </div>
                      <Textarea
                        label={t('tenants.form.currentAddress')}
                        value={guardianAddress}
                        onChange={(e) => setGuardianAddress(e.target.value)}
                      />
                    </div>

                    <Input
                      label={t('tenants.form.customNoteLabel')}
                      value={customReference}
                      onChange={(e) => setCustomReference(e.target.value)}
                    />

                    <div className="flex justify-between">
                      <Button type="button" variant="outline" onClick={() => setStep(1)}>
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        <span>{t('common.previous')}</span>
                      </Button>
                      <Button type="button" onClick={() => setStep(3)}>
                        <span>{t('common.next')}</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </>
                )}

                {step === 3 && (
                  <>
                    <div className="space-y-3 rounded-xl bg-surface-subtle/60 p-4 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-ink-primary">{fullName}</span>
                        <Badge variant="warning">{t('tenants.status.pending')}</Badge>
                      </div>
                      <p className="text-ink-secondary">
                        {phoneNumber} {email ? `· ${email}` : ''}
                      </p>
                      <p className="text-ink-secondary">
                        {occupation || '—'}{' '}
                        {organizationOrCollege ? `· ${organizationOrCollege}` : ''}
                      </p>
                      {emergencyName && (
                        <p className="text-xs text-ink-muted">
                          {t('tenants.form.emergencyTitle')}: {emergencyName} (
                          {emergencyRelationship}) — {emergencyPhone}
                        </p>
                      )}
                      {guardianName && (
                        <p className="text-xs text-ink-muted">
                          {t('tenants.form.guardianTitle')}: {guardianName} — {guardianPhone}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-ink-muted">
                      <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                      <span>{t('tenants.profile.noAllocation')}</span>
                    </div>

                    <div className="flex justify-between">
                      <Button type="button" variant="outline" onClick={() => setStep(2)}>
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        <span>{t('common.previous')}</span>
                      </Button>
                      <Button type="submit" loading={submitting}>
                        <Save className="h-4 w-4" aria-hidden="true" />
                        <span>{t('common.save')}</span>
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </form>
        )}
      </div>
    </>
  );
}
