import { SUPPORTED_LOCALES, getLocaleMetadata } from '@roomorah/i18n';
import type { SupportedLocale } from '@roomorah/shared-types';
import { Globe } from 'lucide-react';
import { useLocale } from '../../contexts/LocaleContext';
import { Dropdown } from '../ui';

export interface LanguageSwitcherProps {
  onSelectLocale?: (next: SupportedLocale) => void;
  testId?: string;
}

export function LanguageSwitcher({ onSelectLocale, testId }: LanguageSwitcherProps) {
  const { locale, t, switchLocale } = useLocale();
  const activeLocaleMeta = getLocaleMetadata(locale);
  const localeOptions = SUPPORTED_LOCALES.map((item) => ({
    value: item.code,
    label: item.nativeLabel,
    description: `${item.englishLabel} (${item.code.toUpperCase()})`,
  }));

  return (
    <div data-testid={testId}>
      <Dropdown
        label={activeLocaleMeta.nativeLabel}
        ariaLabel={t('common.selectLanguage')}
        value={locale}
        options={localeOptions}
        onSelect={(val) => {
          const next = val as SupportedLocale;
          if (onSelectLocale) {
            onSelectLocale(next);
          } else {
            switchLocale(next);
          }
        }}
        icon={<Globe className="h-4 w-4 text-ink-muted" aria-hidden="true" />}
      />
    </div>
  );
}
