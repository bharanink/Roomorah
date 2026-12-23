import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { syncMarketplaceListingAvailability } from '../lib/marketplace-sync.js';
import type {
  AllocationDashboardSummaryData,
  AllocationHistoryItem,
  AllocationListPayload,
  AllocationStatus,
  AvailabilityBedSlot,
  AvailabilityCalendarCell,
  AvailabilityCalendarPayload,
  AvailabilityCalendarRow,
  AvailabilityCalendarView,
  AvailabilityOverviewPayload,
  BedAllocationData,
  BedAllocationDetailData,
  BedReservationData,
  BedStatus,
  BedTransferHistoryItem,
  CheckinAllocationInput,
  ChecklistItemEntry,
  CheckoutAllocationInput,
  CheckoutRoomCondition,
  ConvertReservationInput,
  CreateBedAllocationInput,
  CreateBedReservationInput,
  PermissionKey,
  PropertyOccupancyPayload,
  ReservationListPayload,
  ReservationStatus,
  RoomType,
  TenantAllocationsPayload,
  TenantCheckinRecordData,
  TenantCheckoutRecordData,
  TenantStayRecord,
  TransferAllocationInput,
  UpdateBedAllocationInput,
  UpdateBedReservationInput,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { type DbClient, withTenantContext } from '../lib/prisma.js';
import { writeAuditLog } from './audit.service.js';
import type { RequestMetadata } from './auth.service.js';
import { mapProperty } from './property.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

export interface AllocationListFilterInput {
  propertyId?: string;
  roomId?: string;
  tenantId?: string;
  status?: AllocationStatus;
  search?: string;
  page: number;
  limit: number;
}

export interface ReservationListFilterInput {
  propertyId?: string;
  roomId?: string;
  tenantId?: string;
  status?: ReservationStatus;
  search?: string;
  page: number;
  limit: number;
}

export interface AvailabilityFilterInput {
  propertyId?: string;
  roomId?: string;
  status?: BedStatus;
}

export interface AvailabilityCalendarFilterInput extends AvailabilityFilterInput {
  view: AvailabilityCalendarView;
  anchorDate?: string;
}

function assertAnyPermission(
  permissions: readonly PermissionKey[],
  required: readonly PermissionKey[],
): void {
  if (!required.some((perm) => permissions.includes(perm))) {
    throw forbidden('You do not have permission to perform this action');
  }
}

/**
 * Normalizes the current business date to India Standard Time (Asia/Kolkata, UTC+05:30)
 * so calendar availability, expiry checks, and check-in/out day matching remain consistent.
 */
export function getTodayIstIsoDate(reference: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(reference);
}

function parseIsoDayToUtcDate(isoDay: string): Date {
  return new Date(`${isoDay}T00:00:00.000Z`);
}

function formatDateOnly(date: Date | null | undefined): string | null {
  if (!date) return null;
  return date.toISOString().slice(0, 10);
}

function addDaysIso(isoDay: string, offsetDays: number): string {
  const dt = parseIsoDayToUtcDate(isoDay);
  dt.setUTCDate(dt.getUTCDate() + offsetDays);
  return dt.toISOString().slice(0, 10);
}

function decimalToString(value: Prisma.Decimal | null | undefined): string {
  if (value === null || value === undefined) return '0.00';
  return value.toFixed(2);
}

function parseDateTimeOrDay(raw: string | undefined): Date {
  if (!raw) return new Date();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T12:00:00.000+05:30`);
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw badRequest('Invalid date/time format');
  }
  return parsed;
}

function parseChecklistEntries(raw: Prisma.JsonValue): ChecklistItemEntry[] {
  if (!Array.isArray(raw)) return [];
  const items: ChecklistItemEntry[] = [];
  for (const entry of raw) {
    if (
      entry &&
      typeof entry === 'object' &&
      'itemName' in entry &&
      typeof entry.itemName === 'string'
    ) {
      items.push({
        itemName: entry.itemName,
        condition:
          'condition' in entry && typeof entry.condition === 'string' ? entry.condition : null,
        returned:
          'returned' in entry && typeof entry.returned === 'boolean' ? entry.returned : undefined,
        notes: 'notes' in entry && typeof entry.notes === 'string' ? entry.notes : null,
      });
    }
  }
  return items;
}

function handleAllocationPgError(error: unknown): never {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes('idx_bed_allocations_one_open_per_bed')) {
    throw conflict(
      'BED_ALREADY_ALLOCATED',
      'This bed already has an active or confirmed allocation',
    );
  }
  if (msg.includes('idx_bed_allocations_one_open_per_tenant')) {
    throw conflict('TENANT_ALREADY_ALLOCATED', 'This tenant already has an open bed allocation');
  }
  if (
    msg.includes('allocation_bed_unavailable') ||
    msg.includes('bed_already_occupied_by_active_tenant')
  ) {
    throw conflict('BED_UNAVAILABLE', 'Selected bed is not available for allocation');
  }
  if (
    msg.includes('allocation_tenant_ineligible') ||
    msg.includes('reservation_tenant_ineligible')
  ) {
    throw conflict('TENANT_INELIGIBLE', 'Only eligible active tenants can hold a bed allocation');
  }
  if (
    msg.includes('cannot_allocate_bed_in_non_active_room') ||
    msg.includes('cannot_reserve_bed_in_non_active_room')
  ) {
    throw conflict(
      'ROOM_NOT_ACTIVE',
      'Cannot allocate or reserve a bed inside an inactive or maintenance room',
    );
  }
  if (
    msg.includes('cannot_assign_maintenance_or_inactive_bed') ||
    msg.includes('cannot_reserve_maintenance_or_inactive_bed')
  ) {
    throw conflict(
      'BED_UNDER_MAINTENANCE_OR_INACTIVE',
      'Cannot assign a maintenance or inactive bed',
    );
  }
  if (msg.includes('overlapping_bed_reservation')) {
    throw conflict(
      'OVERLAPPING_RESERVATION',
      'Bed already has an overlapping reservation for those dates',
    );
  }
  if (msg.includes('overlapping_active_allocation')) {
    throw conflict(
      'OVERLAPPING_ALLOCATION',
      'Bed has an active allocation overlapping the requested dates',
    );
  }
  if (
    msg.includes('invalid_allocation_status_transition') ||
    msg.includes('invalid_reservation_status_transition')
  ) {
    throw conflict('INVALID_STATUS_TRANSITION', 'Requested status transition is not allowed');
  }
  if (msg.includes('room_capacity_exceeded')) {
    throw conflict('ROOM_CAPACITY_EXCEEDED', 'Room maximum capacity has been reached');
  }
  throw error;
}

const ALLOCATION_INCLUDE = {
  tenant: { select: { id: true, tenantCode: true, fullName: true, phoneNumber: true } },
  assignedStaffUser: { select: { id: true, fullName: true } },
  bed: {
    select: {
      id: true,
      bedCode: true,
      bedLabel: true,
      room: {
        select: {
          id: true,
          roomNumber: true,
          roomType: true,
          floor: {
            select: {
              id: true,
              floorName: true,
              building: {
                select: {
                  id: true,
                  buildingName: true,
                  property: { select: { id: true, propertyName: true } },
                },
              },
            },
          },
        },
      },
    },
  },
} as const;

type AllocationRowWithRelations = Prisma.BedAllocationGetPayload<{
  include: typeof ALLOCATION_INCLUDE;
}>;

const RESERVATION_INCLUDE = {
  tenant: { select: { id: true, tenantCode: true, fullName: true, phoneNumber: true } },
  bed: {
    select: {
      id: true,
      bedCode: true,
      bedLabel: true,
      room: {
        select: {
          id: true,
          roomNumber: true,
          floor: {
            select: {
              id: true,
              floorName: true,
              building: {
                select: {
                  id: true,
                  buildingName: true,
                  property: { select: { id: true, propertyName: true } },
                },
              },
            },
          },
        },
      },
    },
  },
} as const;

type ReservationRowWithRelations = Prisma.BedReservationGetPayload<{
  include: typeof RESERVATION_INCLUDE;
}>;

function mapAllocation(row: AllocationRowWithRelations): BedAllocationData {
  const room = row.bed.room;
  const floor = room.floor;
  const building = floor.building;
  const property = building.property;

  return {
    id: row.id,
    organizationId: row.organizationId,
    allocationCode: row.allocationCode,
    tenantId: row.tenantId,
    tenantCode: row.tenant.tenantCode,
    tenantFullName: row.tenant.fullName,
    tenantPhone: row.tenant.phoneNumber,
    propertyId: property.id,
    propertyName: property.propertyName,
    buildingId: building.id,
    buildingName: building.buildingName,
    floorId: floor.id,
    floorName: floor.floorName,
    roomId: room.id,
    roomNumber: room.roomNumber,
    roomType: room.roomType as RoomType,
    bedId: row.bed.id,
    bedCode: row.bed.bedCode,
    bedLabel: row.bed.bedLabel,
    sourceReservationId: row.sourceReservationId,
    startDate: formatDateOnly(row.startDate) ?? '',
    expectedEndDate: formatDateOnly(row.expectedEndDate),
    actualCheckinAt: row.actualCheckinAt ? row.actualCheckinAt.toISOString() : null,
    actualCheckoutAt: row.actualCheckoutAt ? row.actualCheckoutAt.toISOString() : null,
    agreedMonthlyRent: decimalToString(row.agreedMonthlyRent),
    securityDeposit: decimalToString(row.securityDeposit),
    status: row.status as AllocationStatus,
    specialInstructions: row.specialInstructions,
    cancellationReason: row.cancellationReason,
    assignedStaffUserId: row.assignedStaffUserId,
    assignedStaffName: row.assignedStaffUser?.fullName ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapReservation(row: ReservationRowWithRelations): BedReservationData {
  const room = row.bed.room;
  const floor = room.floor;
  const building = floor.building;
  const property = building.property;

  return {
    id: row.id,
    organizationId: row.organizationId,
    reservationCode: row.reservationCode,
    tenantId: row.tenantId,
    tenantCode: row.tenant.tenantCode,
    tenantFullName: row.tenant.fullName,
    tenantPhone: row.tenant.phoneNumber,
    propertyId: property.id,
    propertyName: property.propertyName,
    buildingId: building.id,
    buildingName: building.buildingName,
    floorId: floor.id,
    floorName: floor.floorName,
    roomId: room.id,
    roomNumber: room.roomNumber,
    bedId: row.bed.id,
    bedCode: row.bed.bedCode,
    bedLabel: row.bed.bedLabel,
    reservationStartDate: formatDateOnly(row.reservationStartDate) ?? '',
    expectedMoveInDate: formatDateOnly(row.expectedMoveInDate) ?? '',
    expiryDate: formatDateOnly(row.expiryDate) ?? '',
    agreedMonthlyRent: decimalToString(row.agreedMonthlyRent),
    securityDeposit: decimalToString(row.securityDeposit),
    status: row.status as ReservationStatus,
    cancellationReason: row.cancellationReason,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    convertedAllocationId: row.convertedAllocationId,
    convertedAt: row.convertedAt ? row.convertedAt.toISOString() : null,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapCheckinRecord(
  row: Prisma.TenantCheckinRecordGetPayload<{
    include: {
      assignedStaffUser: { select: { fullName: true } };
      performedByUser: { select: { fullName: true } };
    };
  }>,
): TenantCheckinRecordData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    allocationId: row.allocationId,
    tenantId: row.tenantId,
    propertyId: row.propertyId,
    roomId: row.roomId,
    bedId: row.bedId,
    checkinAt: row.checkinAt.toISOString(),
    expectedCheckoutDate: formatDateOnly(row.expectedCheckoutDate),
    agreedMonthlyRent: decimalToString(row.agreedMonthlyRent),
    securityDeposit: decimalToString(row.securityDeposit),
    identityConfirmed: row.identityConfirmed,
    documentsVerified: row.documentsVerified,
    bedAvailabilityConfirmed: row.bedAvailabilityConfirmed,
    roomConditionConfirmed: row.roomConditionConfirmed,
    roomConditionNotes: row.roomConditionNotes,
    inventoryChecklist: parseChecklistEntries(row.inventoryChecklist),
    specialInstructions: row.specialInstructions,
    assignedStaffUserId: row.assignedStaffUserId,
    assignedStaffName: row.assignedStaffUser?.fullName ?? null,
    performedByUserId: row.performedByUserId,
    performedByName: row.performedByUser?.fullName ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapCheckoutRecord(
  row: Prisma.TenantCheckoutRecordGetPayload<{
    include: {
      staffUser: { select: { fullName: true } };
      performedByUser: { select: { fullName: true } };
    };
  }>,
): TenantCheckoutRecordData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    allocationId: row.allocationId,
    tenantId: row.tenantId,
    propertyId: row.propertyId,
    roomId: row.roomId,
    bedId: row.bedId,
    checkoutAt: row.checkoutAt.toISOString(),
    checkoutReason: row.checkoutReason,
    roomCondition: row.roomCondition as CheckoutRoomCondition,
    resultingBedStatus: row.resultingBedStatus as 'available' | 'maintenance',
    damageNotes: row.damageNotes,
    outstandingBalanceReference: row.outstandingBalanceReference,
    inventoryReturnChecklist: parseChecklistEntries(row.inventoryReturnChecklist),
    additionalNotes: row.additionalNotes,
    staffUserId: row.staffUserId,
    staffName: row.staffUser?.fullName ?? null,
    performedByUserId: row.performedByUserId,
    performedByName: row.performedByUser?.fullName ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapAllocationToStayRecord(row: AllocationRowWithRelations): TenantStayRecord {
  const mapped = mapAllocation(row);
  return {
    id: mapped.id,
    allocationCode: mapped.allocationCode,
    propertyId: mapped.propertyId,
    propertyName: mapped.propertyName,
    buildingName: mapped.buildingName,
    floorName: mapped.floorName,
    roomId: mapped.roomId,
    roomNumber: mapped.roomNumber,
    bedId: mapped.bedId,
    bedLabel: mapped.bedLabel,
    agreedMonthlyRent: mapped.agreedMonthlyRent,
    checkInDate: mapped.actualCheckinAt ? mapped.actualCheckinAt.slice(0, 10) : mapped.startDate,
    checkOutDate: mapped.actualCheckoutAt
      ? mapped.actualCheckoutAt.slice(0, 10)
      : mapped.expectedEndDate,
    status: mapped.status,
  };
}

/**
 * Automatically expires reservations whose expiry_date is strictly before today's IST date
 * and restores any bed held solely by that reservation to 'available'.
 */
export async function expireOverdueReservations(
  tx: DbClient,
  organizationId: string,
): Promise<number> {
  const todayUtc = parseIsoDayToUtcDate(getTodayIstIsoDate());

  const overdue = await tx.bedReservation.findMany({
    where: {
      organizationId,
      status: { in: ['pending', 'confirmed'] },
      expiryDate: { lt: todayUtc },
    },
  });

  if (overdue.length === 0) return 0;

  for (const res of overdue) {
    await tx.bedReservation.update({
      where: { id: res.id },
      data: { status: 'expired' },
    });

    // Release bed back to available ONLY if currently marked 'reserved' with no other active holds
    const bed = await tx.bed.findFirst({
      where: { id: res.bedId, organizationId },
    });
    if (bed && bed.status === 'reserved') {
      const [openAlloc, otherRes] = await Promise.all([
        tx.bedAllocation.findFirst({
          where: {
            organizationId,
            bedId: bed.id,
            status: { in: ['reserved', 'confirmed', 'checked_in'] },
          },
          select: { id: true },
        }),
        tx.bedReservation.findFirst({
          where: {
            organizationId,
            bedId: bed.id,
            id: { not: res.id },
            status: { in: ['pending', 'confirmed'] },
          },
          select: { id: true },
        }),
      ]);

      if (!openAlloc && !otherRes) {
        await tx.bed.update({
          where: { id: bed.id },
          data: { status: 'available', activeAssignmentId: null },
        });
      }
    }

    await tx.allocationHistory.create({
      data: {
        organizationId,
        reservationId: res.id,
        tenantId: res.tenantId,
        propertyId: res.propertyId,
        roomId: res.roomId,
        bedId: res.bedId,
        eventType: 'reservation_expired',
        previousStatus: res.status,
        newStatus: 'expired',
        monthlyRent: res.agreedMonthlyRent,
        reason: 'Reservation expiry date elapsed automatically',
      },
    });
  }

  return overdue.length;
}

async function generateReadableCode(
  tx: DbClient,
  prefix: 'ALC' | 'RSV',
  organizationId: string,
): Promise<string> {
  const year = new Date().getUTCFullYear();
  const count =
    prefix === 'ALC'
      ? await tx.bedAllocation.count({ where: { organizationId } })
      : await tx.bedReservation.count({ where: { organizationId } });
  const seq = String(count + 1).padStart(4, '0');
  const suffix = randomUUID().replace(/-/g, '').slice(0, 4).toUpperCase();
  return `${prefix}-${year}-${seq}-${suffix}`;
}

async function loadTransfersMapped(
  tx: DbClient,
  organizationId: string,
  filter?: { tenantId?: string; allocationId?: string; propertyId?: string },
  take = 20,
): Promise<BedTransferHistoryItem[]> {
  const rows = await tx.bedTransferHistory.findMany({
    where: {
      organizationId,
      ...(filter?.tenantId ? { tenantId: filter.tenantId } : {}),
      ...(filter?.allocationId
        ? {
            OR: [
              { fromAllocationId: filter.allocationId },
              { toAllocationId: filter.allocationId },
            ],
          }
        : {}),
      ...(filter?.propertyId
        ? { OR: [{ fromPropertyId: filter.propertyId }, { toPropertyId: filter.propertyId }] }
        : {}),
    },
    include: {
      tenant: { select: { tenantCode: true, fullName: true } },
      fromBed: {
        select: {
          bedLabel: true,
          room: {
            select: {
              roomNumber: true,
              floor: {
                select: { building: { select: { property: { select: { propertyName: true } } } } },
              },
            },
          },
        },
      },
      toBed: {
        select: {
          bedLabel: true,
          room: {
            select: {
              roomNumber: true,
              floor: {
                select: { building: { select: { property: { select: { propertyName: true } } } } },
              },
            },
          },
        },
      },
      performedByUser: { select: { fullName: true } },
    },
    orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
    take,
  });

  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organizationId,
    tenantId: row.tenantId,
    tenantCode: row.tenant.tenantCode,
    tenantFullName: row.tenant.fullName,
    fromAllocationId: row.fromAllocationId,
    toAllocationId: row.toAllocationId,
    fromPropertyId: row.fromPropertyId,
    fromPropertyName: row.fromBed.room.floor.building.property.propertyName,
    fromRoomId: row.fromRoomId,
    fromRoomNumber: row.fromBed.room.roomNumber,
    fromBedId: row.fromBedId,
    fromBedLabel: row.fromBed.bedLabel,
    fromMonthlyRent: decimalToString(row.fromMonthlyRent),
    toPropertyId: row.toPropertyId,
    toPropertyName: row.toBed.room.floor.building.property.propertyName,
    toRoomId: row.toRoomId,
    toRoomNumber: row.toBed.room.roomNumber,
    toBedId: row.toBedId,
    toBedLabel: row.toBed.bedLabel,
    toMonthlyRent: decimalToString(row.toMonthlyRent),
    effectiveDate: formatDateOnly(row.effectiveDate) ?? '',
    transferReason: row.transferReason,
    performedByUserId: row.performedByUserId,
    performedByName: row.performedByUser?.fullName ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

async function loadHistoryEventsMapped(
  tx: DbClient,
  organizationId: string,
  filter?: { allocationId?: string; tenantId?: string },
  take = 50,
): Promise<AllocationHistoryItem[]> {
  const rows = await tx.allocationHistory.findMany({
    where: {
      organizationId,
      ...(filter?.allocationId ? { allocationId: filter.allocationId } : {}),
      ...(filter?.tenantId ? { tenantId: filter.tenantId } : {}),
    },
    include: {
      bed: {
        select: {
          bedLabel: true,
          room: {
            select: {
              roomNumber: true,
              floor: {
                select: { building: { select: { property: { select: { propertyName: true } } } } },
              },
            },
          },
        },
      },
      actorUser: { select: { fullName: true } },
    },
    orderBy: [{ effectiveAt: 'desc' }, { createdAt: 'desc' }],
    take,
  });

  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organizationId,
    allocationId: row.allocationId,
    reservationId: row.reservationId,
    tenantId: row.tenantId,
    propertyId: row.propertyId,
    propertyName: row.bed.room.floor.building.property.propertyName,
    roomId: row.roomId,
    roomNumber: row.bed.room.roomNumber,
    bedId: row.bedId,
    bedLabel: row.bed.bedLabel,
    eventType: row.eventType,
    previousStatus: row.previousStatus,
    newStatus: row.newStatus,
    monthlyRent: row.monthlyRent ? decimalToString(row.monthlyRent) : null,
    effectiveAt: row.effectiveAt.toISOString(),
    reason: row.reason,
    actorUserId: row.actorUserId,
    actorName: row.actorUser?.fullName ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

/**
 * Shared live allocation & movement dashboard summary used across Phase 4 Owner Dashboard & Phase 7 UI.
 */
export async function computeLiveAllocationSummary(
  tx: DbClient,
  organizationId: string,
  propertyId?: string,
): Promise<AllocationDashboardSummaryData> {
  await expireOverdueReservations(tx, organizationId);

  const todayIso = getTodayIstIsoDate();
  const next7Iso = addDaysIso(todayIso, 7);
  const todayUtc = parseIsoDayToUtcDate(todayIso);
  const next7Utc = parseIsoDayToUtcDate(next7Iso);

  const bedWhere: Prisma.BedWhereInput = {
    organizationId,
    room: { status: { not: 'archived' } },
    ...(propertyId ? { propertyId } : {}),
  };

  const [
    bedGroups,
    activeAllocationsCount,
    pendingConfirmationsCount,
    activeReservationsCount,
    upcomingAllocCheckins,
    upcomingResCheckins,
    upcomingCheckoutsCount,
    recentTransfers,
  ] = await Promise.all([
    tx.bed.groupBy({
      by: ['status'],
      where: bedWhere,
      _count: { _all: true },
    }),
    tx.bedAllocation.count({
      where: {
        organizationId,
        status: 'checked_in',
        ...(propertyId ? { propertyId } : {}),
      },
    }),
    tx.bedAllocation.count({
      where: {
        organizationId,
        status: { in: ['reserved', 'confirmed'] },
        ...(propertyId ? { propertyId } : {}),
      },
    }),
    tx.bedReservation.count({
      where: {
        organizationId,
        status: { in: ['pending', 'confirmed'] },
        ...(propertyId ? { propertyId } : {}),
      },
    }),
    tx.bedAllocation.count({
      where: {
        organizationId,
        status: { in: ['reserved', 'confirmed'] },
        startDate: { gte: todayUtc, lte: next7Utc },
        ...(propertyId ? { propertyId } : {}),
      },
    }),
    tx.bedReservation.count({
      where: {
        organizationId,
        status: { in: ['pending', 'confirmed'] },
        expectedMoveInDate: { gte: todayUtc, lte: next7Utc },
        ...(propertyId ? { propertyId } : {}),
      },
    }),
    tx.bedAllocation.count({
      where: {
        organizationId,
        status: 'checked_in',
        expectedEndDate: { gte: todayUtc, lte: next7Utc },
        ...(propertyId ? { propertyId } : {}),
      },
    }),
    loadTransfersMapped(tx, organizationId, propertyId ? { propertyId } : undefined, 5),
  ]);

  let availableBeds = 0;
  let occupiedBeds = 0;
  let reservedBeds = 0;
  let maintenanceBeds = 0;
  let inactiveBeds = 0;
  for (const row of bedGroups) {
    if (row.status === 'available') availableBeds = row._count._all;
    else if (row.status === 'occupied') occupiedBeds = row._count._all;
    else if (row.status === 'reserved') reservedBeds = row._count._all;
    else if (row.status === 'maintenance') maintenanceBeds = row._count._all;
    else if (row.status === 'inactive') inactiveBeds = row._count._all;
  }

  const totalBeds = availableBeds + occupiedBeds + reservedBeds + maintenanceBeds + inactiveBeds;
  const activeCapacity = Math.max(0, totalBeds - inactiveBeds);
  const occupancyPercentage =
    activeCapacity === 0 ? 0 : Math.round((occupiedBeds / activeCapacity) * 1000) / 10;

  const recentTransfersCount = await tx.bedTransferHistory.count({
    where: {
      organizationId,
      createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
      ...(propertyId ? { OR: [{ fromPropertyId: propertyId }, { toPropertyId: propertyId }] } : {}),
    },
  });

  return {
    totalBeds,
    occupiedBeds,
    availableBeds,
    reservedBeds,
    maintenanceBeds,
    occupancyPercentage,
    activeAllocationsCount,
    pendingConfirmationsCount,
    activeReservationsCount,
    upcomingCheckinsCount: upcomingAllocCheckins + upcomingResCheckins,
    upcomingCheckoutsCount,
    recentTransfersCount,
    recentTransfers,
  };
}

export class AllocationService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
  ) {}

  private async fetchAllocationDetailTx(
    tx: DbClient,
    organizationId: string,
    allocationId: string,
    includeHistory: boolean,
  ): Promise<BedAllocationDetailData> {
    const row = await tx.bedAllocation.findFirst({
      where: { id: allocationId, organizationId },
      include: {
        ...ALLOCATION_INCLUDE,
        checkinRecord: {
          include: {
            assignedStaffUser: { select: { fullName: true } },
            performedByUser: { select: { fullName: true } },
          },
        },
        checkoutRecord: {
          include: {
            staffUser: { select: { fullName: true } },
            performedByUser: { select: { fullName: true } },
          },
        },
      },
    });

    if (!row) {
      throw notFound('Bed allocation was not found in active organization');
    }

    const [transferHistory, historyEvents] = includeHistory
      ? await Promise.all([
          loadTransfersMapped(tx, organizationId, { allocationId }, 20),
          loadHistoryEventsMapped(tx, organizationId, { allocationId }, 40),
        ])
      : [[], []];

    return {
      ...mapAllocation(row),
      checkinRecord: row.checkinRecord ? mapCheckinRecord(row.checkinRecord) : null,
      checkoutRecord: row.checkoutRecord ? mapCheckoutRecord(row.checkoutRecord) : null,
      transferHistory,
      historyEvents,
    };
  }

  private async assertNoDateOverlapOnBed(
    tx: DbClient,
    organizationId: string,
    bedId: string,
    rangeStartIso: string,
    rangeEndIso: string | null,
    excludeAllocationId?: string,
    excludeReservationId?: string,
  ): Promise<void> {
    const effectiveEnd = rangeEndIso ?? '9999-12-31';

    const openAllocs = await tx.bedAllocation.findMany({
      where: {
        organizationId,
        bedId,
        status: { in: ['reserved', 'confirmed', 'checked_in'] },
        ...(excludeAllocationId ? { id: { not: excludeAllocationId } } : {}),
      },
      select: { id: true, startDate: true, expectedEndDate: true },
    });

    for (const alloc of openAllocs) {
      const aStart = formatDateOnly(alloc.startDate)!;
      const aEnd = formatDateOnly(alloc.expectedEndDate) ?? '9999-12-31';
      if (aStart <= effectiveEnd && aEnd >= rangeStartIso) {
        throw conflict(
          'OVERLAPPING_ALLOCATION',
          'Bed already has an open allocation overlapping these dates',
        );
      }
    }

    const activeReservations = await tx.bedReservation.findMany({
      where: {
        organizationId,
        bedId,
        status: { in: ['pending', 'confirmed'] },
        ...(excludeReservationId ? { id: { not: excludeReservationId } } : {}),
      },
      select: {
        id: true,
        reservationStartDate: true,
        expectedMoveInDate: true,
        expiryDate: true,
      },
    });

    for (const res of activeReservations) {
      const rStart = formatDateOnly(res.reservationStartDate)!;
      const rEndRaw = formatDateOnly(res.expiryDate)!;
      const moveIn = formatDateOnly(res.expectedMoveInDate)!;
      const rEnd = rEndRaw >= moveIn ? rEndRaw : moveIn;
      if (rStart <= effectiveEnd && rEnd >= rangeStartIso) {
        throw conflict(
          'OVERLAPPING_RESERVATION',
          'Bed has an active reservation overlapping these dates',
        );
      }
    }
  }

  // ===========================================================================
  // Bed Allocations CRUD & Lifecycle
  // ===========================================================================

  async listAllocations(
    userId: string,
    organizationId: string,
    filters: AllocationListFilterInput,
  ): Promise<AllocationListPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['allocations.view']);

        await expireOverdueReservations(tx, organizationId);

        const search = filters.search?.trim();
        const where: Prisma.BedAllocationWhereInput = {
          organizationId,
          ...(filters.propertyId ? { propertyId: filters.propertyId } : {}),
          ...(filters.roomId ? { roomId: filters.roomId } : {}),
          ...(filters.tenantId ? { tenantId: filters.tenantId } : {}),
          ...(filters.status ? { status: filters.status } : {}),
          ...(search
            ? {
                OR: [
                  { allocationCode: { contains: search, mode: 'insensitive' } },
                  { tenant: { fullName: { contains: search, mode: 'insensitive' } } },
                  { tenant: { tenantCode: { contains: search, mode: 'insensitive' } } },
                  { bed: { bedCode: { contains: search, mode: 'insensitive' } } },
                  { bed: { bedLabel: { contains: search, mode: 'insensitive' } } },
                  { bed: { room: { roomNumber: { contains: search, mode: 'insensitive' } } } },
                ],
              }
            : {}),
        };

        const skip = (filters.page - 1) * filters.limit;
        const [total, rows, summary] = await Promise.all([
          tx.bedAllocation.count({ where }),
          tx.bedAllocation.findMany({
            where,
            include: ALLOCATION_INCLUDE,
            orderBy: [{ createdAt: 'desc' }],
            skip,
            take: filters.limit,
          }),
          computeLiveAllocationSummary(tx, organizationId, filters.propertyId),
        ]);

        return {
          items: rows.map(mapAllocation),
          summary,
          page: filters.page,
          limit: filters.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / filters.limit)),
        };
      },
    );
  }

  async createAllocation(
    userId: string,
    organizationId: string,
    input: CreateBedAllocationInput,
    meta: RequestMetadata,
  ): Promise<BedAllocationDetailData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['allocations.create']);

          await expireOverdueReservations(tx, organizationId);

          const [tenant, bed] = await Promise.all([
            tx.tenant.findFirst({ where: { id: input.tenantId, organizationId } }),
            tx.bed.findFirst({
              where: { id: input.bedId, organizationId },
              include: { room: { select: { id: true, status: true, propertyId: true } } },
            }),
          ]);

          if (!tenant) {
            throw notFound('Tenant was not found in active organization');
          }
          if (tenant.status !== 'active') {
            throw conflict(
              'TENANT_INELIGIBLE',
              'Only active tenants can be allocated a bed. Update tenant status to active first.',
            );
          }
          if (!bed) {
            throw notFound('Bed was not found in active organization');
          }
          if (bed.room.status !== 'active') {
            throw conflict(
              'ROOM_NOT_ACTIVE',
              'Cannot allocate a bed in an inactive or maintenance room',
            );
          }
          if (bed.status !== 'available') {
            throw conflict('BED_UNAVAILABLE', `Bed ${bed.bedLabel} is currently ${bed.status}`);
          }

          const existingTenantAlloc = await tx.bedAllocation.findFirst({
            where: {
              organizationId,
              tenantId: tenant.id,
              status: { in: ['reserved', 'confirmed', 'checked_in'] },
            },
            select: { id: true },
          });
          if (existingTenantAlloc) {
            throw conflict(
              'TENANT_ALREADY_ALLOCATED',
              'This tenant already has an open allocation. Complete checkout or transfer instead.',
            );
          }

          await this.assertNoDateOverlapOnBed(
            tx,
            organizationId,
            bed.id,
            input.startDate,
            input.expectedEndDate ?? null,
          );

          const allocationCode = await generateReadableCode(tx, 'ALC', organizationId);
          const initialStatus = input.initialStatus ?? 'confirmed';

          const created = await tx.bedAllocation.create({
            data: {
              organizationId,
              tenantId: tenant.id,
              propertyId: bed.propertyId,
              roomId: bed.roomId,
              bedId: bed.id,
              allocationCode,
              startDate: parseIsoDayToUtcDate(input.startDate),
              expectedEndDate: input.expectedEndDate
                ? parseIsoDayToUtcDate(input.expectedEndDate)
                : null,
              agreedMonthlyRent: new Prisma.Decimal(input.agreedMonthlyRent),
              securityDeposit: new Prisma.Decimal(input.securityDeposit ?? '0.00'),
              status: initialStatus,
              specialInstructions: input.specialInstructions ?? null,
              assignedStaffUserId: input.assignedStaffUserId ?? userId,
              createdByUserId: userId,
            },
          });

          await tx.bed.update({
            where: { id: bed.id },
            data: { status: 'reserved', activeAssignmentId: created.id },
          });

          await tx.allocationHistory.create({
            data: {
              organizationId,
              allocationId: created.id,
              tenantId: tenant.id,
              propertyId: bed.propertyId,
              roomId: bed.roomId,
              bedId: bed.id,
              eventType:
                initialStatus === 'reserved' ? 'allocation_created' : 'allocation_confirmed',
              previousStatus: null,
              newStatus: initialStatus,
              monthlyRent: created.agreedMonthlyRent,
              reason: 'Bed allocation created',
              actorUserId: userId,
            },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'BED_ALLOCATION_CREATED',
            targetType: 'bed_allocation',
            targetId: created.id,
            metadata: {
              allocationCode,
              tenantId: tenant.id,
              bedId: bed.id,
              status: initialStatus,
            },
            ipAddress: meta.ipAddress,
          });

          return this.fetchAllocationDetailTx(
            tx,
            organizationId,
            created.id,
            ctx.permissions.includes('allocations.history.view'),
          );
        },
      );
    } catch (error) {
      handleAllocationPgError(error);
    }
  }

  async getAllocation(
    userId: string,
    organizationId: string,
    allocationId: string,
  ): Promise<BedAllocationDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['allocations.view']);

        await expireOverdueReservations(tx, organizationId);

        return this.fetchAllocationDetailTx(
          tx,
          organizationId,
          allocationId,
          ctx.permissions.includes('allocations.history.view'),
        );
      },
    );
  }

  async updateAllocation(
    userId: string,
    organizationId: string,
    allocationId: string,
    input: UpdateBedAllocationInput,
    meta: RequestMetadata,
  ): Promise<BedAllocationDetailData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['allocations.update']);

          const existing = await tx.bedAllocation.findFirst({
            where: { id: allocationId, organizationId },
          });
          if (!existing) {
            throw notFound('Bed allocation was not found in active organization');
          }
          if (['checked_out', 'cancelled', 'expired', 'transferred'].includes(existing.status)) {
            throw conflict('ALLOCATION_CLOSED', 'Closed allocations cannot be modified');
          }

          const nextStart = input.startDate ?? formatDateOnly(existing.startDate)!;
          const nextEnd =
            input.expectedEndDate === undefined
              ? formatDateOnly(existing.expectedEndDate)
              : input.expectedEndDate;
          if (nextEnd && nextEnd < nextStart) {
            throw badRequest('Expected end date cannot be before allocation start date');
          }

          if (input.startDate !== undefined || input.expectedEndDate !== undefined) {
            await this.assertNoDateOverlapOnBed(
              tx,
              organizationId,
              existing.bedId,
              nextStart,
              nextEnd,
              existing.id,
              existing.sourceReservationId ?? undefined,
            );
          }

          await tx.bedAllocation.update({
            where: { id: existing.id },
            data: {
              ...(input.startDate !== undefined
                ? { startDate: parseIsoDayToUtcDate(input.startDate) }
                : {}),
              ...(input.expectedEndDate !== undefined
                ? {
                    expectedEndDate: input.expectedEndDate
                      ? parseIsoDayToUtcDate(input.expectedEndDate)
                      : null,
                  }
                : {}),
              ...(input.agreedMonthlyRent !== undefined
                ? { agreedMonthlyRent: new Prisma.Decimal(input.agreedMonthlyRent) }
                : {}),
              ...(input.securityDeposit !== undefined
                ? { securityDeposit: new Prisma.Decimal(input.securityDeposit) }
                : {}),
              ...(input.specialInstructions !== undefined
                ? { specialInstructions: input.specialInstructions }
                : {}),
              ...(input.assignedStaffUserId !== undefined
                ? { assignedStaffUserId: input.assignedStaffUserId }
                : {}),
            },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'BED_ALLOCATION_UPDATED',
            targetType: 'bed_allocation',
            targetId: existing.id,
            metadata: { allocationCode: existing.allocationCode },
            ipAddress: meta.ipAddress,
          });

          return this.fetchAllocationDetailTx(
            tx,
            organizationId,
            existing.id,
            ctx.permissions.includes('allocations.history.view'),
          );
        },
      );
    } catch (error) {
      handleAllocationPgError(error);
    }
  }

  async cancelAllocation(
    userId: string,
    organizationId: string,
    allocationId: string,
    reason: string,
    meta: RequestMetadata,
  ): Promise<BedAllocationDetailData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['allocations.cancel']);

          const existing = await tx.bedAllocation.findFirst({
            where: { id: allocationId, organizationId },
          });
          if (!existing) {
            throw notFound('Bed allocation was not found in active organization');
          }
          if (existing.status !== 'reserved' && existing.status !== 'confirmed') {
            throw conflict(
              'INVALID_STATUS_TRANSITION',
              'Only reserved or confirmed allocations can be cancelled',
            );
          }

          await tx.bedAllocation.update({
            where: { id: existing.id },
            data: { status: 'cancelled', cancellationReason: reason },
          });

          const bed = await tx.bed.findFirst({ where: { id: existing.bedId, organizationId } });
          if (bed && bed.status === 'reserved' && bed.activeAssignmentId === existing.id) {
            await tx.bed.update({
              where: { id: bed.id },
              data: { status: 'available', activeAssignmentId: null },
            });
          }

          await tx.allocationHistory.create({
            data: {
              organizationId,
              allocationId: existing.id,
              tenantId: existing.tenantId,
              propertyId: existing.propertyId,
              roomId: existing.roomId,
              bedId: existing.bedId,
              eventType: 'allocation_cancelled',
              previousStatus: existing.status,
              newStatus: 'cancelled',
              monthlyRent: existing.agreedMonthlyRent,
              reason,
              actorUserId: userId,
            },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'BED_ALLOCATION_CANCELLED',
            targetType: 'bed_allocation',
            targetId: existing.id,
            metadata: { allocationCode: existing.allocationCode, reason },
            ipAddress: meta.ipAddress,
          });

          return this.fetchAllocationDetailTx(
            tx,
            organizationId,
            existing.id,
            ctx.permissions.includes('allocations.history.view'),
          );
        },
      );
    } catch (error) {
      handleAllocationPgError(error);
    }
  }

  async checkInAllocation(
    userId: string,
    organizationId: string,
    allocationId: string,
    input: CheckinAllocationInput,
    meta: RequestMetadata,
  ): Promise<BedAllocationDetailData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['allocations.checkin']);

          const existing = await tx.bedAllocation.findFirst({
            where: { id: allocationId, organizationId },
          });
          if (!existing) {
            throw notFound('Bed allocation was not found in active organization');
          }
          if (existing.status !== 'reserved' && existing.status !== 'confirmed') {
            throw conflict(
              'INVALID_STATUS_TRANSITION',
              'Only reserved or confirmed allocations can complete check-in',
            );
          }

          const [tenant, bed] = await Promise.all([
            tx.tenant.findFirst({ where: { id: existing.tenantId, organizationId } }),
            tx.bed.findFirst({
              where: { id: existing.bedId, organizationId },
              include: { room: { select: { status: true } } },
            }),
          ]);

          if (!tenant || tenant.status !== 'active') {
            throw conflict('TENANT_INELIGIBLE', 'Tenant must be active to complete check-in');
          }
          if (!bed || bed.room.status !== 'active') {
            throw conflict('ROOM_NOT_ACTIVE', 'Target room is not active for check-in');
          }
          if (
            bed.status === 'maintenance' ||
            bed.status === 'inactive' ||
            (bed.status === 'occupied' && bed.activeAssignmentId !== existing.id)
          ) {
            throw conflict('BED_UNAVAILABLE', 'Target bed is unavailable for check-in');
          }

          const checkinAt = parseDateTimeOrDay(input.checkinAt);
          const nextRent = input.agreedMonthlyRent
            ? new Prisma.Decimal(input.agreedMonthlyRent)
            : existing.agreedMonthlyRent;
          const nextDeposit = input.securityDeposit
            ? new Prisma.Decimal(input.securityDeposit)
            : existing.securityDeposit;
          const nextExpectedEnd =
            input.expectedCheckoutDate !== undefined
              ? input.expectedCheckoutDate
                ? parseIsoDayToUtcDate(input.expectedCheckoutDate)
                : null
              : existing.expectedEndDate;

          await tx.tenantCheckinRecord.create({
            data: {
              organizationId,
              allocationId: existing.id,
              tenantId: existing.tenantId,
              propertyId: existing.propertyId,
              roomId: existing.roomId,
              bedId: existing.bedId,
              checkinAt,
              expectedCheckoutDate: nextExpectedEnd,
              agreedMonthlyRent: nextRent,
              securityDeposit: nextDeposit,
              identityConfirmed: input.identityConfirmed,
              documentsVerified: input.documentsVerified,
              bedAvailabilityConfirmed: input.bedAvailabilityConfirmed,
              roomConditionConfirmed: input.roomConditionConfirmed,
              roomConditionNotes: input.roomConditionNotes ?? null,
              inventoryChecklist: (input.inventoryChecklist ??
                []) as unknown as Prisma.InputJsonValue,
              specialInstructions: input.specialInstructions ?? existing.specialInstructions,
              assignedStaffUserId:
                input.assignedStaffUserId ?? existing.assignedStaffUserId ?? userId,
              performedByUserId: userId,
            },
          });

          await tx.bedAllocation.update({
            where: { id: existing.id },
            data: {
              status: 'checked_in',
              actualCheckinAt: checkinAt,
              expectedEndDate: nextExpectedEnd,
              agreedMonthlyRent: nextRent,
              securityDeposit: nextDeposit,
              specialInstructions: input.specialInstructions ?? existing.specialInstructions,
              assignedStaffUserId:
                input.assignedStaffUserId ?? existing.assignedStaffUserId ?? userId,
            },
          });

          await tx.bed.update({
            where: { id: bed.id },
            data: { status: 'occupied', activeAssignmentId: existing.id },
          });

          if (existing.sourceReservationId) {
            const sourceRes = await tx.bedReservation.findFirst({
              where: { id: existing.sourceReservationId, organizationId },
            });
            if (sourceRes && (sourceRes.status === 'pending' || sourceRes.status === 'confirmed')) {
              await tx.bedReservation.update({
                where: { id: sourceRes.id },
                data: { status: 'checked_in' },
              });
            }
          }

          await tx.allocationHistory.create({
            data: {
              organizationId,
              allocationId: existing.id,
              tenantId: existing.tenantId,
              propertyId: existing.propertyId,
              roomId: existing.roomId,
              bedId: existing.bedId,
              eventType: 'checked_in',
              previousStatus: existing.status,
              newStatus: 'checked_in',
              monthlyRent: nextRent,
              effectiveAt: checkinAt,
              reason: input.roomConditionNotes ?? 'Tenant checked in cleanly',
              actorUserId: userId,
            },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'ALLOCATION_CHECKED_IN',
            targetType: 'bed_allocation',
            targetId: existing.id,
            metadata: {
              allocationCode: existing.allocationCode,
              tenantId: existing.tenantId,
              bedId: existing.bedId,
            },
            ipAddress: meta.ipAddress,
          });

          await syncMarketplaceListingAvailability(tx, organizationId, existing.propertyId);

          return this.fetchAllocationDetailTx(
            tx,
            organizationId,
            existing.id,
            ctx.permissions.includes('allocations.history.view'),
          );
        },
      );
    } catch (error) {
      handleAllocationPgError(error);
    }
  }

  async checkOutAllocation(
    userId: string,
    organizationId: string,
    allocationId: string,
    input: CheckoutAllocationInput,
    meta: RequestMetadata,
  ): Promise<BedAllocationDetailData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['allocations.checkout']);

          const existing = await tx.bedAllocation.findFirst({
            where: { id: allocationId, organizationId },
          });
          if (!existing) {
            throw notFound('Bed allocation was not found in active organization');
          }
          if (existing.status !== 'checked_in') {
            throw conflict(
              'INVALID_STATUS_TRANSITION',
              'Only checked-in allocations can complete check-out',
            );
          }

          const checkoutAt = parseDateTimeOrDay(input.checkoutAt);
          const resultingBedStatus: 'available' | 'maintenance' =
            input.resultingBedStatus ??
            (input.roomCondition === 'damaged' || input.roomCondition === 'maintenance_required'
              ? 'maintenance'
              : 'available');

          await tx.tenantCheckoutRecord.create({
            data: {
              organizationId,
              allocationId: existing.id,
              tenantId: existing.tenantId,
              propertyId: existing.propertyId,
              roomId: existing.roomId,
              bedId: existing.bedId,
              checkoutAt,
              checkoutReason: input.checkoutReason,
              roomCondition: input.roomCondition,
              resultingBedStatus,
              damageNotes: input.damageNotes ?? null,
              outstandingBalanceReference: input.outstandingBalanceReference ?? null,
              inventoryReturnChecklist: (input.inventoryReturnChecklist ??
                []) as unknown as Prisma.InputJsonValue,
              additionalNotes: input.additionalNotes ?? null,
              staffUserId: input.staffUserId ?? userId,
              performedByUserId: userId,
            },
          });

          await tx.bedAllocation.update({
            where: { id: existing.id },
            data: { status: 'checked_out', actualCheckoutAt: checkoutAt },
          });

          await tx.bed.update({
            where: { id: existing.bedId },
            data: { status: resultingBedStatus, activeAssignmentId: null },
          });

          await tx.allocationHistory.create({
            data: {
              organizationId,
              allocationId: existing.id,
              tenantId: existing.tenantId,
              propertyId: existing.propertyId,
              roomId: existing.roomId,
              bedId: existing.bedId,
              eventType: 'checked_out',
              previousStatus: existing.status,
              newStatus: 'checked_out',
              monthlyRent: existing.agreedMonthlyRent,
              effectiveAt: checkoutAt,
              reason: input.checkoutReason,
              metadata: {
                roomCondition: input.roomCondition,
                resultingBedStatus,
              },
              actorUserId: userId,
            },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'ALLOCATION_CHECKED_OUT',
            targetType: 'bed_allocation',
            targetId: existing.id,
            metadata: {
              allocationCode: existing.allocationCode,
              roomCondition: input.roomCondition,
              resultingBedStatus,
            },
            ipAddress: meta.ipAddress,
          });

          await syncMarketplaceListingAvailability(tx, organizationId, existing.propertyId);

          return this.fetchAllocationDetailTx(
            tx,
            organizationId,
            existing.id,
            ctx.permissions.includes('allocations.history.view'),
          );
        },
      );
    } catch (error) {
      handleAllocationPgError(error);
    }
  }

  async transferAllocation(
    userId: string,
    organizationId: string,
    allocationId: string,
    input: TransferAllocationInput,
    meta: RequestMetadata,
  ): Promise<{
    previousAllocation: BedAllocationDetailData;
    newAllocation: BedAllocationDetailData;
  }> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['allocations.transfer']);

          await expireOverdueReservations(tx, organizationId);

          const existing = await tx.bedAllocation.findFirst({
            where: { id: allocationId, organizationId },
          });
          if (!existing) {
            throw notFound('Bed allocation was not found in active organization');
          }
          if (existing.status !== 'checked_in') {
            throw conflict(
              'INVALID_STATUS_TRANSITION',
              'Only actively checked-in allocations can be transferred',
            );
          }
          if (existing.bedId === input.toBedId) {
            throw badRequest('Destination bed must be different from the current bed');
          }

          const toBed = await tx.bed.findFirst({
            where: { id: input.toBedId, organizationId },
            include: { room: { select: { id: true, status: true } } },
          });
          if (!toBed) {
            throw notFound('Destination bed was not found in active organization');
          }
          if (toBed.room.status !== 'active') {
            throw conflict('ROOM_NOT_ACTIVE', 'Cannot transfer tenant into a non-active room');
          }
          if (toBed.status !== 'available') {
            throw conflict(
              'BED_UNAVAILABLE',
              `Destination bed ${toBed.bedLabel} is ${toBed.status}`,
            );
          }

          await this.assertNoDateOverlapOnBed(
            tx,
            organizationId,
            toBed.id,
            input.effectiveDate,
            formatDateOnly(existing.expectedEndDate),
          );

          const effectiveTimestamp = parseDateTimeOrDay(input.effectiveDate);

          // 1. Close old allocation first (satisfies partial unique index on open tenant allocations)
          await tx.bedAllocation.update({
            where: { id: existing.id },
            data: { status: 'transferred', actualCheckoutAt: effectiveTimestamp },
          });

          // 2. Release old bed
          await tx.bed.update({
            where: { id: existing.bedId },
            data: { status: 'available', activeAssignmentId: null },
          });

          // 3. Create new checked-in allocation on destination bed
          const newCode = await generateReadableCode(tx, 'ALC', organizationId);
          const nextRent = input.agreedMonthlyRent
            ? new Prisma.Decimal(input.agreedMonthlyRent)
            : toBed.monthlyRent;
          const nextDeposit = input.securityDeposit
            ? new Prisma.Decimal(input.securityDeposit)
            : existing.securityDeposit;

          const newAlloc = await tx.bedAllocation.create({
            data: {
              organizationId,
              tenantId: existing.tenantId,
              propertyId: toBed.propertyId,
              roomId: toBed.roomId,
              bedId: toBed.id,
              allocationCode: newCode,
              startDate: parseIsoDayToUtcDate(input.effectiveDate),
              expectedEndDate: existing.expectedEndDate,
              actualCheckinAt: effectiveTimestamp,
              agreedMonthlyRent: nextRent,
              securityDeposit: nextDeposit,
              status: 'checked_in',
              specialInstructions: input.specialInstructions ?? existing.specialInstructions,
              assignedStaffUserId: existing.assignedStaffUserId ?? userId,
              createdByUserId: userId,
            },
          });

          // 4. Mark destination bed occupied
          await tx.bed.update({
            where: { id: toBed.id },
            data: { status: 'occupied', activeAssignmentId: newAlloc.id },
          });

          // 5. Record immutable check-in continuity record & transfer history ledger
          await tx.tenantCheckinRecord.create({
            data: {
              organizationId,
              allocationId: newAlloc.id,
              tenantId: existing.tenantId,
              propertyId: toBed.propertyId,
              roomId: toBed.roomId,
              bedId: toBed.id,
              checkinAt: effectiveTimestamp,
              expectedCheckoutDate: existing.expectedEndDate,
              agreedMonthlyRent: nextRent,
              securityDeposit: nextDeposit,
              identityConfirmed: true,
              documentsVerified: true,
              bedAvailabilityConfirmed: true,
              roomConditionConfirmed: true,
              roomConditionNotes: `Room/bed transfer from ${existing.allocationCode}`,
              specialInstructions: input.specialInstructions ?? existing.specialInstructions,
              assignedStaffUserId: existing.assignedStaffUserId ?? userId,
              performedByUserId: userId,
            },
          });

          await tx.bedTransferHistory.create({
            data: {
              organizationId,
              tenantId: existing.tenantId,
              fromAllocationId: existing.id,
              toAllocationId: newAlloc.id,
              fromPropertyId: existing.propertyId,
              fromRoomId: existing.roomId,
              fromBedId: existing.bedId,
              fromMonthlyRent: existing.agreedMonthlyRent,
              toPropertyId: toBed.propertyId,
              toRoomId: toBed.roomId,
              toBedId: toBed.id,
              toMonthlyRent: nextRent,
              effectiveDate: parseIsoDayToUtcDate(input.effectiveDate),
              transferReason: input.transferReason,
              performedByUserId: userId,
            },
          });

          await tx.allocationHistory.create({
            data: {
              organizationId,
              allocationId: existing.id,
              tenantId: existing.tenantId,
              propertyId: existing.propertyId,
              roomId: existing.roomId,
              bedId: existing.bedId,
              eventType: 'transferred_out',
              previousStatus: 'checked_in',
              newStatus: 'transferred',
              monthlyRent: existing.agreedMonthlyRent,
              effectiveAt: effectiveTimestamp,
              reason: input.transferReason,
              actorUserId: userId,
            },
          });

          await tx.allocationHistory.create({
            data: {
              organizationId,
              allocationId: newAlloc.id,
              tenantId: existing.tenantId,
              propertyId: toBed.propertyId,
              roomId: toBed.roomId,
              bedId: toBed.id,
              eventType: 'transferred_in',
              previousStatus: null,
              newStatus: 'checked_in',
              monthlyRent: nextRent,
              effectiveAt: effectiveTimestamp,
              reason: input.transferReason,
              actorUserId: userId,
            },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'BED_ALLOCATION_TRANSFERRED',
            targetType: 'bed_allocation',
            targetId: newAlloc.id,
            metadata: {
              fromAllocationId: existing.id,
              fromBedId: existing.bedId,
              toBedId: toBed.id,
              effectiveDate: input.effectiveDate,
            },
            ipAddress: meta.ipAddress,
          });

          await syncMarketplaceListingAvailability(tx, organizationId, existing.propertyId);
          if (toBed.propertyId !== existing.propertyId) {
            await syncMarketplaceListingAvailability(tx, organizationId, toBed.propertyId);
          }

          const includeHistory = ctx.permissions.includes('allocations.history.view');
          const [previousAllocation, newAllocation] = await Promise.all([
            this.fetchAllocationDetailTx(tx, organizationId, existing.id, includeHistory),
            this.fetchAllocationDetailTx(tx, organizationId, newAlloc.id, includeHistory),
          ]);

          return { previousAllocation, newAllocation };
        },
      );
    } catch (error) {
      handleAllocationPgError(error);
    }
  }

  // ===========================================================================
  // Bed Reservations
  // ===========================================================================

  async listReservations(
    userId: string,
    organizationId: string,
    filters: ReservationListFilterInput,
  ): Promise<ReservationListPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['allocations.view', 'reservations.manage']);

        await expireOverdueReservations(tx, organizationId);

        const search = filters.search?.trim();
        const where: Prisma.BedReservationWhereInput = {
          organizationId,
          ...(filters.propertyId ? { propertyId: filters.propertyId } : {}),
          ...(filters.roomId ? { roomId: filters.roomId } : {}),
          ...(filters.tenantId ? { tenantId: filters.tenantId } : {}),
          ...(filters.status ? { status: filters.status } : {}),
          ...(search
            ? {
                OR: [
                  { reservationCode: { contains: search, mode: 'insensitive' } },
                  { tenant: { fullName: { contains: search, mode: 'insensitive' } } },
                  { bed: { bedCode: { contains: search, mode: 'insensitive' } } },
                ],
              }
            : {}),
        };

        const skip = (filters.page - 1) * filters.limit;
        const [total, rows] = await Promise.all([
          tx.bedReservation.count({ where }),
          tx.bedReservation.findMany({
            where,
            include: RESERVATION_INCLUDE,
            orderBy: [{ reservationStartDate: 'asc' }, { createdAt: 'desc' }],
            skip,
            take: filters.limit,
          }),
        ]);

        return {
          items: rows.map(mapReservation),
          page: filters.page,
          limit: filters.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / filters.limit)),
        };
      },
    );
  }

  async createReservation(
    userId: string,
    organizationId: string,
    input: CreateBedReservationInput,
    meta: RequestMetadata,
  ): Promise<BedReservationData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['reservations.manage']);

          await expireOverdueReservations(tx, organizationId);

          const [tenant, bed] = await Promise.all([
            tx.tenant.findFirst({ where: { id: input.tenantId, organizationId } }),
            tx.bed.findFirst({
              where: { id: input.bedId, organizationId },
              include: { room: { select: { status: true } } },
            }),
          ]);

          if (!tenant) {
            throw notFound('Tenant was not found in active organization');
          }
          if (
            tenant.status === 'blacklisted' ||
            tenant.status === 'archived' ||
            tenant.status === 'inactive'
          ) {
            throw conflict(
              'TENANT_INELIGIBLE',
              'Ineligible tenant cannot create a bed reservation',
            );
          }
          if (!bed) {
            throw notFound('Bed was not found in active organization');
          }
          if (bed.room.status !== 'active') {
            throw conflict(
              'ROOM_NOT_ACTIVE',
              'Cannot reserve a bed in an inactive or maintenance room',
            );
          }
          if (bed.status === 'maintenance' || bed.status === 'inactive') {
            throw conflict(
              'BED_UNDER_MAINTENANCE_OR_INACTIVE',
              'Cannot reserve a maintenance or inactive bed',
            );
          }

          const effectiveEnd =
            input.expiryDate >= input.expectedMoveInDate
              ? input.expiryDate
              : input.expectedMoveInDate;
          await this.assertNoDateOverlapOnBed(
            tx,
            organizationId,
            bed.id,
            input.reservationStartDate,
            effectiveEnd,
          );

          const reservationCode = await generateReadableCode(tx, 'RSV', organizationId);
          const created = await tx.bedReservation.create({
            data: {
              organizationId,
              tenantId: tenant.id,
              propertyId: bed.propertyId,
              roomId: bed.roomId,
              bedId: bed.id,
              reservationCode,
              reservationStartDate: parseIsoDayToUtcDate(input.reservationStartDate),
              expectedMoveInDate: parseIsoDayToUtcDate(input.expectedMoveInDate),
              expiryDate: parseIsoDayToUtcDate(input.expiryDate),
              agreedMonthlyRent: new Prisma.Decimal(input.agreedMonthlyRent),
              securityDeposit: new Prisma.Decimal(input.securityDeposit ?? '0.00'),
              status: input.status ?? 'pending',
              notes: input.notes ?? null,
              createdByUserId: userId,
            },
            include: RESERVATION_INCLUDE,
          });

          const todayIso = getTodayIstIsoDate();
          if (bed.status === 'available' && input.reservationStartDate <= todayIso) {
            await tx.bed.update({
              where: { id: bed.id },
              data: { status: 'reserved' },
            });
          }

          await tx.allocationHistory.create({
            data: {
              organizationId,
              reservationId: created.id,
              tenantId: tenant.id,
              propertyId: bed.propertyId,
              roomId: bed.roomId,
              bedId: bed.id,
              eventType:
                created.status === 'confirmed' ? 'reservation_confirmed' : 'reservation_created',
              previousStatus: null,
              newStatus: created.status,
              monthlyRent: created.agreedMonthlyRent,
              reason: input.notes ?? 'Future bed reservation created',
              actorUserId: userId,
            },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'BED_RESERVATION_CREATED',
            targetType: 'bed_reservation',
            targetId: created.id,
            metadata: {
              reservationCode,
              bedId: bed.id,
              reservationStartDate: input.reservationStartDate,
              expiryDate: input.expiryDate,
            },
            ipAddress: meta.ipAddress,
          });

          return mapReservation(created);
        },
      );
    } catch (error) {
      handleAllocationPgError(error);
    }
  }

  async getReservation(
    userId: string,
    organizationId: string,
    reservationId: string,
  ): Promise<BedReservationData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['allocations.view', 'reservations.manage']);

        await expireOverdueReservations(tx, organizationId);

        const row = await tx.bedReservation.findFirst({
          where: { id: reservationId, organizationId },
          include: RESERVATION_INCLUDE,
        });
        if (!row) {
          throw notFound('Bed reservation was not found in active organization');
        }
        return mapReservation(row);
      },
    );
  }

  async updateReservation(
    userId: string,
    organizationId: string,
    reservationId: string,
    input: UpdateBedReservationInput,
    meta: RequestMetadata,
  ): Promise<BedReservationData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['reservations.manage']);

          const existing = await tx.bedReservation.findFirst({
            where: { id: reservationId, organizationId },
          });
          if (!existing) {
            throw notFound('Bed reservation was not found in active organization');
          }
          if (['checked_in', 'cancelled', 'expired'].includes(existing.status)) {
            throw conflict('RESERVATION_CLOSED', 'Closed reservations cannot be updated');
          }

          const startIso = formatDateOnly(existing.reservationStartDate)!;
          const nextMoveIn =
            input.expectedMoveInDate ?? formatDateOnly(existing.expectedMoveInDate)!;
          const nextExpiry = input.expiryDate ?? formatDateOnly(existing.expiryDate)!;
          if (nextMoveIn < startIso || nextExpiry < startIso) {
            throw badRequest('Move-in and expiry dates must be on or after reservation start date');
          }

          const effectiveEnd = nextExpiry >= nextMoveIn ? nextExpiry : nextMoveIn;
          await this.assertNoDateOverlapOnBed(
            tx,
            organizationId,
            existing.bedId,
            startIso,
            effectiveEnd,
            undefined,
            existing.id,
          );

          const updated = await tx.bedReservation.update({
            where: { id: existing.id },
            data: {
              ...(input.status !== undefined ? { status: input.status } : {}),
              ...(input.expectedMoveInDate !== undefined
                ? { expectedMoveInDate: parseIsoDayToUtcDate(input.expectedMoveInDate) }
                : {}),
              ...(input.expiryDate !== undefined
                ? { expiryDate: parseIsoDayToUtcDate(input.expiryDate) }
                : {}),
              ...(input.agreedMonthlyRent !== undefined
                ? { agreedMonthlyRent: new Prisma.Decimal(input.agreedMonthlyRent) }
                : {}),
              ...(input.securityDeposit !== undefined
                ? { securityDeposit: new Prisma.Decimal(input.securityDeposit) }
                : {}),
              ...(input.notes !== undefined ? { notes: input.notes } : {}),
            },
            include: RESERVATION_INCLUDE,
          });

          if (input.status && input.status !== existing.status) {
            await tx.allocationHistory.create({
              data: {
                organizationId,
                reservationId: existing.id,
                tenantId: existing.tenantId,
                propertyId: existing.propertyId,
                roomId: existing.roomId,
                bedId: existing.bedId,
                eventType:
                  input.status === 'confirmed' ? 'reservation_confirmed' : 'reservation_created',
                previousStatus: existing.status,
                newStatus: input.status,
                monthlyRent: updated.agreedMonthlyRent,
                reason: 'Reservation status updated',
                actorUserId: userId,
              },
            });
          }

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'BED_RESERVATION_UPDATED',
            targetType: 'bed_reservation',
            targetId: existing.id,
            metadata: { reservationCode: existing.reservationCode, status: updated.status },
            ipAddress: meta.ipAddress,
          });

          return mapReservation(updated);
        },
      );
    } catch (error) {
      handleAllocationPgError(error);
    }
  }

  async cancelReservation(
    userId: string,
    organizationId: string,
    reservationId: string,
    reason: string,
    meta: RequestMetadata,
  ): Promise<BedReservationData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['reservations.manage', 'allocations.cancel']);

          const existing = await tx.bedReservation.findFirst({
            where: { id: reservationId, organizationId },
          });
          if (!existing) {
            throw notFound('Bed reservation was not found in active organization');
          }
          if (existing.status !== 'pending' && existing.status !== 'confirmed') {
            throw conflict(
              'INVALID_STATUS_TRANSITION',
              'Only pending or confirmed reservations can be cancelled',
            );
          }

          const updated = await tx.bedReservation.update({
            where: { id: existing.id },
            data: {
              status: 'cancelled',
              cancellationReason: reason,
              cancelledAt: new Date(),
            },
            include: RESERVATION_INCLUDE,
          });

          const bed = await tx.bed.findFirst({ where: { id: existing.bedId, organizationId } });
          if (bed && bed.status === 'reserved' && bed.activeAssignmentId === null) {
            const remainingOther = await tx.bedReservation.findFirst({
              where: {
                organizationId,
                bedId: bed.id,
                id: { not: existing.id },
                status: { in: ['pending', 'confirmed'] },
              },
              select: { id: true },
            });
            if (!remainingOther) {
              await tx.bed.update({
                where: { id: bed.id },
                data: { status: 'available' },
              });
            }
          }

          await tx.allocationHistory.create({
            data: {
              organizationId,
              reservationId: existing.id,
              tenantId: existing.tenantId,
              propertyId: existing.propertyId,
              roomId: existing.roomId,
              bedId: existing.bedId,
              eventType: 'reservation_cancelled',
              previousStatus: existing.status,
              newStatus: 'cancelled',
              monthlyRent: existing.agreedMonthlyRent,
              reason,
              actorUserId: userId,
            },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'BED_RESERVATION_CANCELLED',
            targetType: 'bed_reservation',
            targetId: existing.id,
            metadata: { reservationCode: existing.reservationCode, reason },
            ipAddress: meta.ipAddress,
          });

          return mapReservation(updated);
        },
      );
    } catch (error) {
      handleAllocationPgError(error);
    }
  }

  async convertReservation(
    userId: string,
    organizationId: string,
    reservationId: string,
    input: ConvertReservationInput,
    meta: RequestMetadata,
  ): Promise<{ reservation: BedReservationData; allocation: BedAllocationDetailData }> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['reservations.manage']);
          assertAnyPermission(ctx.permissions, ['allocations.create']);

          await expireOverdueReservations(tx, organizationId);

          const resRow = await tx.bedReservation.findFirst({
            where: { id: reservationId, organizationId },
          });
          if (!resRow) {
            throw notFound('Bed reservation was not found in active organization');
          }
          if (resRow.status !== 'pending' && resRow.status !== 'confirmed') {
            throw conflict(
              'INVALID_STATUS_TRANSITION',
              'Only pending or confirmed reservations can convert to an allocation',
            );
          }

          const [tenant, bed] = await Promise.all([
            tx.tenant.findFirst({ where: { id: resRow.tenantId, organizationId } }),
            tx.bed.findFirst({
              where: { id: resRow.bedId, organizationId },
              include: { room: { select: { status: true } } },
            }),
          ]);

          if (!tenant || tenant.status !== 'active') {
            throw conflict(
              'TENANT_INELIGIBLE',
              'Tenant must be active before converting a reservation into a bed allocation',
            );
          }
          if (!bed || bed.room.status !== 'active') {
            throw conflict('ROOM_NOT_ACTIVE', 'Target room is not active');
          }
          if (bed.status !== 'available' && bed.status !== 'reserved') {
            throw conflict(
              'BED_UNAVAILABLE',
              `Bed is currently ${bed.status} and cannot accept conversion`,
            );
          }
          if (bed.activeAssignmentId !== null) {
            throw conflict('BED_ALREADY_ALLOCATED', 'Bed currently has another open allocation');
          }

          const existingTenantAlloc = await tx.bedAllocation.findFirst({
            where: {
              organizationId,
              tenantId: tenant.id,
              status: { in: ['reserved', 'confirmed', 'checked_in'] },
            },
            select: { id: true },
          });
          if (existingTenantAlloc) {
            throw conflict(
              'TENANT_ALREADY_ALLOCATED',
              'Tenant already holds another active allocation',
            );
          }

          const startIso = input.startDate ?? formatDateOnly(resRow.expectedMoveInDate)!;
          await this.assertNoDateOverlapOnBed(
            tx,
            organizationId,
            bed.id,
            startIso,
            input.expectedEndDate ?? null,
            undefined,
            resRow.id,
          );

          const allocationCode = await generateReadableCode(tx, 'ALC', organizationId);
          const rent = input.agreedMonthlyRent
            ? new Prisma.Decimal(input.agreedMonthlyRent)
            : resRow.agreedMonthlyRent;
          const deposit = input.securityDeposit
            ? new Prisma.Decimal(input.securityDeposit)
            : resRow.securityDeposit;

          const allocation = await tx.bedAllocation.create({
            data: {
              organizationId,
              tenantId: resRow.tenantId,
              propertyId: resRow.propertyId,
              roomId: resRow.roomId,
              bedId: resRow.bedId,
              sourceReservationId: resRow.id,
              allocationCode,
              startDate: parseIsoDayToUtcDate(startIso),
              expectedEndDate: input.expectedEndDate
                ? parseIsoDayToUtcDate(input.expectedEndDate)
                : null,
              agreedMonthlyRent: rent,
              securityDeposit: deposit,
              status: 'confirmed',
              specialInstructions: input.specialInstructions ?? resRow.notes,
              assignedStaffUserId: userId,
              createdByUserId: userId,
            },
          });

          await tx.bed.update({
            where: { id: bed.id },
            data: { status: 'reserved', activeAssignmentId: allocation.id },
          });

          const updatedRes = await tx.bedReservation.update({
            where: { id: resRow.id },
            data: {
              status: 'checked_in',
              convertedAllocationId: allocation.id,
              convertedAt: new Date(),
            },
            include: RESERVATION_INCLUDE,
          });

          await tx.allocationHistory.create({
            data: {
              organizationId,
              allocationId: allocation.id,
              reservationId: resRow.id,
              tenantId: resRow.tenantId,
              propertyId: resRow.propertyId,
              roomId: resRow.roomId,
              bedId: resRow.bedId,
              eventType: 'reservation_converted',
              previousStatus: resRow.status,
              newStatus: 'confirmed',
              monthlyRent: rent,
              reason: `Converted from reservation ${resRow.reservationCode}`,
              actorUserId: userId,
            },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'BED_RESERVATION_CONVERTED',
            targetType: 'bed_reservation',
            targetId: resRow.id,
            metadata: {
              reservationCode: resRow.reservationCode,
              allocationId: allocation.id,
              allocationCode,
            },
            ipAddress: meta.ipAddress,
          });

          const allocationDetail = await this.fetchAllocationDetailTx(
            tx,
            organizationId,
            allocation.id,
            ctx.permissions.includes('allocations.history.view'),
          );

          return {
            reservation: mapReservation(updatedRes),
            allocation: allocationDetail,
          };
        },
      );
    } catch (error) {
      handleAllocationPgError(error);
    }
  }

  // ===========================================================================
  // Availability, Calendar, Property Occupancy & Tenant Allocations Integration
  // ===========================================================================

  private async buildBedAvailabilitySlots(
    tx: DbClient,
    organizationId: string,
    filter: AvailabilityFilterInput,
  ): Promise<AvailabilityBedSlot[]> {
    const beds = await tx.bed.findMany({
      where: {
        organizationId,
        room: { status: { not: 'archived' } },
        ...(filter.propertyId ? { propertyId: filter.propertyId } : {}),
        ...(filter.roomId ? { roomId: filter.roomId } : {}),
        ...(filter.status ? { status: filter.status } : {}),
      },
      include: {
        room: {
          select: {
            id: true,
            roomNumber: true,
            roomType: true,
            floor: {
              select: {
                floorName: true,
                building: {
                  select: {
                    buildingName: true,
                    property: { select: { id: true, propertyName: true } },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: [{ bedCode: 'asc' }],
    });

    if (beds.length === 0) return [];
    const bedIds = beds.map((b) => b.id);

    const [openAllocs, openReservations] = await Promise.all([
      tx.bedAllocation.findMany({
        where: {
          organizationId,
          bedId: { in: bedIds },
          status: { in: ['reserved', 'confirmed', 'checked_in'] },
        },
        include: { tenant: { select: { id: true, fullName: true } } },
      }),
      tx.bedReservation.findMany({
        where: {
          organizationId,
          bedId: { in: bedIds },
          status: { in: ['pending', 'confirmed'] },
        },
        include: { tenant: { select: { id: true, fullName: true } } },
        orderBy: { reservationStartDate: 'asc' },
      }),
    ]);

    const allocByBed = new Map<string, (typeof openAllocs)[number]>();
    for (const a of openAllocs) allocByBed.set(a.bedId, a);

    const resByBed = new Map<string, Array<(typeof openReservations)[number]>>();
    for (const r of openReservations) {
      const list = resByBed.get(r.bedId) ?? [];
      list.push(r);
      resByBed.set(r.bedId, list);
    }

    return beds.map((bed) => {
      const activeAlloc = allocByBed.get(bed.id);
      const upcomingRes = resByBed.get(bed.id) ?? [];
      const property = bed.room.floor.building.property;
      return {
        bedId: bed.id,
        bedCode: bed.bedCode,
        bedLabel: bed.bedLabel,
        propertyId: property.id,
        propertyName: property.propertyName,
        buildingName: bed.room.floor.building.buildingName,
        floorName: bed.room.floor.floorName,
        roomId: bed.room.id,
        roomNumber: bed.room.roomNumber,
        roomType: bed.room.roomType as RoomType,
        monthlyRent: decimalToString(bed.monthlyRent),
        securityDeposit: bed.securityDeposit ? decimalToString(bed.securityDeposit) : null,
        currentStatus: bed.status as BedStatus,
        activeAllocation: activeAlloc
          ? {
              id: activeAlloc.id,
              allocationCode: activeAlloc.allocationCode,
              tenantId: activeAlloc.tenantId,
              tenantFullName: activeAlloc.tenant.fullName,
              startDate: formatDateOnly(activeAlloc.startDate)!,
              expectedEndDate: formatDateOnly(activeAlloc.expectedEndDate),
              status: activeAlloc.status as AllocationStatus,
            }
          : null,
        upcomingReservations: upcomingRes.map((r) => ({
          id: r.id,
          reservationCode: r.reservationCode,
          tenantId: r.tenantId,
          tenantFullName: r.tenant.fullName,
          reservationStartDate: formatDateOnly(r.reservationStartDate)!,
          expectedMoveInDate: formatDateOnly(r.expectedMoveInDate)!,
          expiryDate: formatDateOnly(r.expiryDate)!,
          status: r.status as ReservationStatus,
        })),
      };
    });
  }

  async getAvailabilityOverview(
    userId: string,
    organizationId: string,
    filter: AvailabilityFilterInput,
  ): Promise<AvailabilityOverviewPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['allocations.view', 'occupancy.view', 'rooms.view']);

        const summary = await computeLiveAllocationSummary(tx, organizationId, filter.propertyId);
        const beds = await this.buildBedAvailabilitySlots(tx, organizationId, filter);

        const todayIso = getTodayIstIsoDate();
        const next14Iso = addDaysIso(todayIso, 14);
        const todayUtc = parseIsoDayToUtcDate(todayIso);
        const next14Utc = parseIsoDayToUtcDate(next14Iso);

        const [allocCheckins, resCheckins, checkouts] = await Promise.all([
          tx.bedAllocation.findMany({
            where: {
              organizationId,
              status: { in: ['reserved', 'confirmed'] },
              startDate: { gte: todayUtc, lte: next14Utc },
              ...(filter.propertyId ? { propertyId: filter.propertyId } : {}),
            },
            include: ALLOCATION_INCLUDE,
            orderBy: { startDate: 'asc' },
            take: 15,
          }),
          tx.bedReservation.findMany({
            where: {
              organizationId,
              status: { in: ['pending', 'confirmed'] },
              expectedMoveInDate: { gte: todayUtc, lte: next14Utc },
              ...(filter.propertyId ? { propertyId: filter.propertyId } : {}),
            },
            include: RESERVATION_INCLUDE,
            orderBy: { expectedMoveInDate: 'asc' },
            take: 15,
          }),
          tx.bedAllocation.findMany({
            where: {
              organizationId,
              status: 'checked_in',
              expectedEndDate: { gte: todayUtc, lte: next14Utc },
              ...(filter.propertyId ? { propertyId: filter.propertyId } : {}),
            },
            include: ALLOCATION_INCLUDE,
            orderBy: { expectedEndDate: 'asc' },
            take: 15,
          }),
        ]);

        const upcomingCheckins = [
          ...allocCheckins.map((a) => ({
            id: a.id,
            code: a.allocationCode,
            sourceType: 'allocation' as const,
            tenantId: a.tenantId,
            tenantFullName: a.tenant.fullName,
            propertyName: a.bed.room.floor.building.property.propertyName,
            roomNumber: a.bed.room.roomNumber,
            bedLabel: a.bed.bedLabel,
            expectedDate: formatDateOnly(a.startDate)!,
            status: a.status,
          })),
          ...resCheckins.map((r) => ({
            id: r.id,
            code: r.reservationCode,
            sourceType: 'reservation' as const,
            tenantId: r.tenantId,
            tenantFullName: r.tenant.fullName,
            propertyName: r.bed.room.floor.building.property.propertyName,
            roomNumber: r.bed.room.roomNumber,
            bedLabel: r.bed.bedLabel,
            expectedDate: formatDateOnly(r.expectedMoveInDate)!,
            status: r.status,
          })),
        ].sort((a, b) => a.expectedDate.localeCompare(b.expectedDate));

        const upcomingCheckouts = checkouts.map((a) => ({
          allocationId: a.id,
          allocationCode: a.allocationCode,
          tenantId: a.tenantId,
          tenantFullName: a.tenant.fullName,
          propertyName: a.bed.room.floor.building.property.propertyName,
          roomNumber: a.bed.room.roomNumber,
          bedLabel: a.bed.bedLabel,
          expectedEndDate: formatDateOnly(a.expectedEndDate)!,
        }));

        return {
          summary,
          beds,
          upcomingCheckins,
          upcomingCheckouts,
        };
      },
    );
  }

  async getAvailabilityCalendar(
    userId: string,
    organizationId: string,
    filter: AvailabilityCalendarFilterInput,
  ): Promise<AvailabilityCalendarPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['allocations.view', 'occupancy.view', 'rooms.view']);

        await expireOverdueReservations(tx, organizationId);

        const anchorDate = filter.anchorDate ?? getTodayIstIsoDate();
        const span = filter.view === 'daily' ? 1 : filter.view === 'weekly' ? 7 : 30;
        const dates: string[] = [];
        for (let i = 0; i < span; i += 1) {
          dates.push(addDaysIso(anchorDate, i));
        }
        const fromDate = dates[0]!;
        const toDate = dates[dates.length - 1]!;

        const beds = await this.buildBedAvailabilitySlots(tx, organizationId, filter);
        const rows: AvailabilityCalendarRow[] = beds.map((bed) => {
          const cells: AvailabilityCalendarCell[] = dates.map((day) => {
            if (bed.currentStatus === 'maintenance') {
              return { date: day, status: 'maintenance' };
            }
            if (bed.currentStatus === 'inactive') {
              return { date: day, status: 'inactive' };
            }

            const alloc = bed.activeAllocation;
            if (alloc) {
              const allocEnd = alloc.expectedEndDate ?? '9999-12-31';
              if (alloc.startDate <= day && allocEnd >= day) {
                const isCheckoutDay = alloc.expectedEndDate === day;
                return {
                  date: day,
                  status: isCheckoutDay
                    ? 'expected_vacancy'
                    : alloc.status === 'checked_in'
                      ? 'occupied'
                      : alloc.status === 'confirmed'
                        ? 'confirmed'
                        : 'reserved',
                  tenantFullName: alloc.tenantFullName,
                  referenceCode: alloc.allocationCode,
                  referenceId: alloc.id,
                  isCheckinDay: alloc.startDate === day,
                  isCheckoutDay,
                };
              }
            }

            const matchingRes = bed.upcomingReservations.find((res) => {
              const rEnd =
                res.expiryDate >= res.expectedMoveInDate ? res.expiryDate : res.expectedMoveInDate;
              return res.reservationStartDate <= day && rEnd >= day;
            });
            if (matchingRes) {
              return {
                date: day,
                status: 'reserved',
                tenantFullName: matchingRes.tenantFullName,
                referenceCode: matchingRes.reservationCode,
                referenceId: matchingRes.id,
                isCheckinDay: matchingRes.expectedMoveInDate === day,
              };
            }

            return { date: day, status: 'available' };
          });

          return {
            bedId: bed.bedId,
            bedCode: bed.bedCode,
            bedLabel: bed.bedLabel,
            propertyId: bed.propertyId,
            propertyName: bed.propertyName,
            roomId: bed.roomId,
            roomNumber: bed.roomNumber,
            bedStatus: bed.currentStatus,
            cells,
          };
        });

        return {
          view: filter.view,
          anchorDate,
          fromDate,
          toDate,
          dates,
          rows,
        };
      },
    );
  }

  async getPropertyOccupancy(
    userId: string,
    organizationId: string,
    propertyId: string,
  ): Promise<PropertyOccupancyPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'properties.view',
          'allocations.view',
          'occupancy.view',
        ]);

        const property = await tx.property.findFirst({
          where: { id: propertyId, organizationId },
        });
        if (!property) {
          throw notFound('Property was not found in active organization');
        }

        const [summary, beds] = await Promise.all([
          computeLiveAllocationSummary(tx, organizationId, propertyId),
          this.buildBedAvailabilitySlots(tx, organizationId, { propertyId }),
        ]);

        return {
          property: mapProperty(property),
          summary,
          beds,
        };
      },
    );
  }

  async getTenantAllocations(
    userId: string,
    organizationId: string,
    tenantId: string,
  ): Promise<TenantAllocationsPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['tenants.view', 'allocations.view']);

        await expireOverdueReservations(tx, organizationId);

        const tenant = await tx.tenant.findFirst({
          where: { id: tenantId, organizationId },
          select: { id: true },
        });
        if (!tenant) {
          throw notFound('Tenant was not found in active organization');
        }

        const [allocRows, resRows, transferHistory, historyEvents] = await Promise.all([
          tx.bedAllocation.findMany({
            where: { organizationId, tenantId },
            include: ALLOCATION_INCLUDE,
            orderBy: [{ createdAt: 'desc' }],
          }),
          tx.bedReservation.findMany({
            where: { organizationId, tenantId },
            include: RESERVATION_INCLUDE,
            orderBy: [{ createdAt: 'desc' }],
          }),
          loadTransfersMapped(tx, organizationId, { tenantId }, 25),
          ctx.permissions.includes('allocations.history.view')
            ? loadHistoryEventsMapped(tx, organizationId, { tenantId }, 50)
            : [],
        ]);

        const allocations = allocRows.map(mapAllocation);
        const currentAllocation =
          allocations.find(
            (a) => a.status === 'checked_in' || a.status === 'confirmed' || a.status === 'reserved',
          ) ?? null;

        return {
          tenantId,
          currentAllocation,
          allocations,
          reservations: resRows.map(mapReservation),
          transferHistory,
          historyEvents,
        };
      },
    );
  }
}
