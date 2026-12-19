import { Eye, EyeOff } from 'lucide-react';
import { forwardRef, useContext, useId, useState, type InputHTMLAttributes } from 'react';
import { LocaleContext } from '../../contexts/LocaleContext';
import { cn } from './cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  enablePasswordToggle?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, helperText, error, id, type, className, enablePasswordToggle = true, ...rest },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const helperId = `${inputId}-helper`;
  const [showPassword, setShowPassword] = useState(false);

  const isPasswordField = type === 'password' && enablePasswordToggle;
  const effectiveType = isPasswordField ? (showPassword ? 'text' : 'password') : type;

  // Safe optional locale access in case Input is rendered in isolation outside LocaleProvider
  const localeCtx = useContext(LocaleContext);
  const showLabel = localeCtx ? localeCtx.t('common.showPassword') : 'Show password';
  const hideLabel = localeCtx ? localeCtx.t('common.hidePassword') : 'Hide password';

  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-ink-primary">
          {label}
        </label>
      )}
      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          type={effectiveType}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : helperText ? helperId : undefined}
          className={cn(
            'w-full h-11 rounded-xl border bg-surface-card px-3.5 text-sm text-ink-primary placeholder:text-ink-muted transition-colors',
            isPasswordField && 'pe-11',
            error
              ? 'border-red-500 focus:border-red-600'
              : 'border-line-strong hover:border-brand-500/60 focus:border-brand-600',
            className,
          )}
          {...rest}
        />
        {isPasswordField && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? hideLabel : showLabel}
            data-testid={`toggle-password-${inputId}`}
            className="absolute inset-y-0 end-0 flex items-center px-3 text-ink-muted hover:text-ink-primary"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : helperText ? (
        <p id={helperId} className="text-xs text-ink-muted">
          {helperText}
        </p>
      ) : null}
    </div>
  );
});
