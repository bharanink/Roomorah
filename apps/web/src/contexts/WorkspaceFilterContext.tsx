import type {
  DashboardNotificationsPayload,
  DashboardPeriod,
  PropertyStatus,
} from '@roomorah/shared-types';
import { createContext, useContext, useState, type ReactNode } from 'react';

export interface WorkspacePropertyOption {
  id: string;
  propertyName: string;
  propertyCode: string;
  status: PropertyStatus;
  city: string;
}

interface WorkspaceFilterContextValue {
  selectedPropertyId: string;
  setSelectedPropertyId: (propertyId: string) => void;
  period: DashboardPeriod;
  setPeriod: (period: DashboardPeriod) => void;
  globalSearch: string;
  setGlobalSearch: (search: string) => void;
  propertyOptions: readonly WorkspacePropertyOption[];
  setPropertyOptions: (options: readonly WorkspacePropertyOption[]) => void;
  notifications: DashboardNotificationsPayload | null;
  setNotifications: (payload: DashboardNotificationsPayload | null) => void;
}

const WorkspaceFilterContext = createContext<WorkspaceFilterContextValue | null>(null);

export function WorkspaceFilterProvider({ children }: { children: ReactNode }) {
  const [selectedPropertyId, setSelectedPropertyId] = useState('');
  const [period, setPeriod] = useState<DashboardPeriod>('30d');
  const [globalSearch, setGlobalSearch] = useState('');
  const [propertyOptions, setPropertyOptions] = useState<readonly WorkspacePropertyOption[]>([]);
  const [notifications, setNotifications] = useState<DashboardNotificationsPayload | null>(null);

  return (
    <WorkspaceFilterContext.Provider
      value={{
        selectedPropertyId,
        setSelectedPropertyId,
        period,
        setPeriod,
        globalSearch,
        setGlobalSearch,
        propertyOptions,
        setPropertyOptions,
        notifications,
        setNotifications,
      }}
    >
      {children}
    </WorkspaceFilterContext.Provider>
  );
}

export function useWorkspaceFilter() {
  const ctx = useContext(WorkspaceFilterContext);
  if (!ctx) {
    throw new Error('useWorkspaceFilter must be used within WorkspaceFilterProvider');
  }
  return ctx;
}
