import type { ComplaintCategory, ComplaintPriority, ComplaintStatus } from '@roomorah/shared-types';
import type { BadgeVariant } from '../ui';

export const COMPLAINT_CATEGORIES: readonly ComplaintCategory[] = [
  'water_problems',
  'electricity_problems',
  'wifi_internet',
  'food_quality',
  'room_cleaning',
  'bathroom_plumbing',
  'maintenance',
  'security',
  'other',
];

export const COMPLAINT_PRIORITIES: readonly ComplaintPriority[] = [
  'low',
  'medium',
  'high',
  'urgent',
];

export const COMPLAINT_STATUSES: readonly ComplaintStatus[] = [
  'submitted',
  'acknowledged',
  'in_progress',
  'resolved',
  'reopened',
];

export function complaintStatusBadgeVariant(status: ComplaintStatus): BadgeVariant {
  switch (status) {
    case 'submitted':
      return 'brand';
    case 'acknowledged':
      return 'info';
    case 'in_progress':
      return 'warning';
    case 'resolved':
      return 'success';
    case 'reopened':
      return 'error';
  }
}

export function complaintPriorityBadgeVariant(priority: ComplaintPriority): BadgeVariant {
  switch (priority) {
    case 'low':
      return 'neutral';
    case 'medium':
      return 'info';
    case 'high':
      return 'warning';
    case 'urgent':
      return 'error';
  }
}
