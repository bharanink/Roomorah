import { ApiClientError } from '@roomorah/api-client';
import type { OrganizationMemberItem, RoleSummary } from '@roomorah/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Card,
  ErrorState,
  LoadingState,
  Select,
  Table,
  type TableColumn,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export function TeamPage() {
  const { activeWorkspace, hasPermission, user } = useAuth();
  const { t } = useLocale();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const orgId = activeWorkspace?.organization.id;
  const canManageUsers = hasPermission('users.manage');

  const membersQuery = useQuery({
    queryKey: ['org-members', orgId],
    enabled: Boolean(orgId),
    queryFn: async () => (await apiClient.listMembers(orgId!)).data.members,
  });

  const rolesQuery = useQuery({
    queryKey: ['org-roles', orgId],
    enabled: Boolean(orgId),
    queryFn: async () => (await apiClient.listRoles(orgId!)).data.roles,
  });

  const roleMutation = useMutation({
    mutationFn: async ({ membershipId, roleId }: { membershipId: string; roleId: string }) => {
      return apiClient.updateMemberRole(orgId!, membershipId, { roleId });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['org-members', orgId] });
      pushToast({ type: 'success', title: t('workspace.team.roleUpdated') });
    },
    onError: (err) => {
      pushToast({
        type: 'error',
        title: err instanceof ApiClientError ? err.message : t('contact.form.errorDesc'),
      });
    },
  });

  const roles: readonly RoleSummary[] = rolesQuery.data ?? [];
  const members: readonly OrganizationMemberItem[] = membersQuery.data ?? [];

  const columns: readonly TableColumn<OrganizationMemberItem>[] = [
    {
      key: 'name',
      header: 'Member',
      render: (row) => (
        <div>
          <p className="font-semibold text-ink-primary">{row.fullName}</p>
          <p className="text-xs text-ink-muted">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.membershipStatus === 'active' ? 'success' : 'warning'}>
          {row.membershipStatus}
        </Badge>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => {
        const isSelfOrOwner =
          row.userId === user?.id || row.userId === activeWorkspace?.organization.ownerId;
        if (!canManageUsers || isSelfOrOwner || roles.length === 0) {
          return <Badge variant="brand">{row.role.displayName}</Badge>;
        }
        return (
          <Select
            aria-label={`Role for ${row.fullName}`}
            value={row.role.id}
            options={roles.map((r) => ({ value: r.id, label: r.displayName }))}
            onChange={(e) => {
              roleMutation.mutate({ membershipId: row.membershipId, roleId: e.target.value });
            }}
          />
        );
      },
    },
  ];

  return (
    <>
      <SeoHead
        title={t('seo.workspace.title')}
        description={t('seo.workspace.description')}
        basePath="/app/team"
        noindex
      />

      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-ink-primary">{t('workspace.team.title')}</h1>
          <p className="mt-1 text-sm text-ink-secondary">{t('workspace.team.subtitle')}</p>
        </div>

        {membersQuery.isLoading ? (
          <LoadingState label={t('common.loading')} />
        ) : membersQuery.isError ? (
          <ErrorState
            title={t('workspace.team.title')}
            description={
              membersQuery.error instanceof ApiClientError
                ? membersQuery.error.message
                : t('contact.form.errorDesc')
            }
            retryLabel={t('common.retry')}
            onRetry={() => void membersQuery.refetch()}
          />
        ) : (
          <Card className="p-2">
            <Table columns={columns} rows={members} rowKey={(r) => r.membershipId} />
          </Card>
        )}
      </div>
    </>
  );
}
