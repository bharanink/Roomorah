import type { PermissionKey } from '@roomorah/shared-types';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { UnauthorizedPage } from '../../pages/UnauthorizedPage';
import { LoadingState } from '../ui';

export function ProtectedRoute({
  children,
  requiredPermission,
}: {
  children: ReactNode;
  requiredPermission?: PermissionKey;
}) {
  const { status, hasPermission } = useAuth();
  const { t, localizedPath } = useLocale();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <LoadingState label={t('common.loading')} />
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return <Navigate to={localizedPath('/login')} state={{ from: location.pathname }} replace />;
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return <UnauthorizedPage />;
  }

  return <>{children}</>;
}
