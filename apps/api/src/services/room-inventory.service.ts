import { randomUUID } from 'node:crypto';
import {
  Prisma,
  type Bed,
  type Building,
  type Floor,
  type PrismaClient,
  type Room,
  type RoomPricingHistory,
  type RoomTypePricingDefault,
} from '@prisma/client';
import { syncMarketplaceListingAvailability } from '../lib/marketplace-sync.js';
import type {
  BedData,
  BedListPayload,
  BedStatus,
  BuildingData,
  CreateBedInput,
  CreateBuildingInput,
  CreateFloorInput,
  CreateRoomInput,
  FloorData,
  PermissionKey,
  PricingHistoryListPayload,
  PricingScope,
  RoomAvailabilitySummary,
  RoomBedCounts,
  RoomData,
  RoomDetailData,
  RoomImageItem,
  RoomListPayload,
  RoomPricingHistoryItem,
  RoomStatus,
  RoomType,
  RoomTypePricingDefaultData,
  StructureEntityStatus,
  UpdateBedInput,
  UpdateBedStatusInput,
  UpdateBuildingInput,
  UpdateFloorInput,
  UpdateRoomInput,
  UpsertRoomTypePricingDefaultInput,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { type DbClient, withTenantContext } from '../lib/prisma.js';
import { type LogoStorageAdapter, validateLogoFile } from '../lib/storage.js';
import { writeAuditLog } from './audit.service.js';
import type { RequestMetadata } from './auth.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

const MAX_ROOM_IMAGES = 6;

function extensionForMime(mimeType: string): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

export interface RoomListFilterQuery {
  propertyId?: string;
  buildingId?: string;
  floorId?: string;
  roomType?: RoomType;
  status?: RoomStatus;
  availability: 'all' | 'has_available' | 'full';
  search?: string;
  sortBy: 'roomNumber' | 'monthlyRent' | 'createdAt';
  sortOrder: 'asc' | 'desc';
  page: number;
  limit: number;
}

export interface BedListFilterQuery {
  propertyId?: string;
  roomId?: string;
  status?: BedStatus;
  search?: string;
  page: number;
  limit: number;
}

function decimalToString(value: Prisma.Decimal): string;
function decimalToString(value: Prisma.Decimal | null): string | null;
function decimalToString(value: Prisma.Decimal | null): string | null {
  if (value === null) return null;
  return value.toFixed(2);
}

function emptyBedCounts(): RoomBedCounts {
  return {
    totalBeds: 0,
    availableBeds: 0,
    occupiedBeds: 0,
    reservedBeds: 0,
    maintenanceBeds: 0,
    inactiveBeds: 0,
  };
}

function parseRoomImages(raw: Prisma.JsonValue): RoomImageItem[] {
  if (!Array.isArray(raw)) return [];
  const items: RoomImageItem[] = [];
  for (const entry of raw) {
    if (
      entry &&
      typeof entry === 'object' &&
      'id' in entry &&
      'path' in entry &&
      'mimeType' in entry &&
      'sizeBytes' in entry &&
      'uploadedAt' in entry &&
      typeof entry.id === 'string' &&
      typeof entry.path === 'string' &&
      typeof entry.mimeType === 'string' &&
      typeof entry.sizeBytes === 'number' &&
      typeof entry.uploadedAt === 'string'
    ) {
      items.push({
        id: entry.id,
        path: entry.path,
        mimeType: entry.mimeType,
        sizeBytes: entry.sizeBytes,
        uploadedAt: entry.uploadedAt,
      });
    }
  }
  return items;
}

function hasAnyPermission(
  permissions: readonly PermissionKey[],
  required: readonly PermissionKey[],
): boolean {
  return required.some((perm) => permissions.includes(perm));
}

function assertAnyPermission(
  permissions: readonly PermissionKey[],
  required: readonly PermissionKey[],
): void {
  if (!hasAnyPermission(permissions, required)) {
    throw forbidden(`Missing required permission (${required.join(' or ')})`);
  }
}

/**
 * Maps PostgreSQL trigger exceptions and Prisma unique constraint violations
 * into deterministic 409/400/404 API errors without leaking SQL internals.
 */
function rethrowDomainDbError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    const target = String(error.meta?.target ?? error.message);
    if (target.includes('buildings_org_prop_code_key') || target.includes('building_code')) {
      throw conflict(
        'DUPLICATE_BUILDING_CODE',
        'A building with this code already exists in the selected property',
      );
    }
    if (target.includes('floors_org_building_number_key') || target.includes('floor_number')) {
      throw conflict(
        'DUPLICATE_FLOOR_NUMBER',
        'This floor number already exists in the selected building',
      );
    }
    if (
      target.includes('idx_rooms_building_number_active_unique') ||
      target.includes('room_number')
    ) {
      throw conflict(
        'DUPLICATE_ROOM_NUMBER',
        'A room with this number already exists in the selected building',
      );
    }
    if (target.includes('beds_org_code_key') || target.includes('bed_code')) {
      throw conflict(
        'DUPLICATE_BED_CODE',
        'A bed with this bed code already exists in this organization',
      );
    }
    if (target.includes('beds_org_room_label_key') || target.includes('bed_label')) {
      throw conflict('DUPLICATE_BED_LABEL', 'A bed with this label already exists in this room');
    }
    throw conflict('DUPLICATE_RECORD', 'Duplicate room or bed inventory record');
  }

  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes('room_capacity_exceeded')) {
    throw conflict(
      'ROOM_CAPACITY_EXCEEDED',
      'Room maximum capacity has been reached; cannot add or activate another bed',
    );
  }
  if (msg.includes('cannot_assign_maintenance_or_inactive_bed')) {
    throw conflict(
      'INVALID_BED_STATUS_TRANSITION',
      'Maintenance or inactive beds must be restored to available before occupancy or reservation',
    );
  }
  if (msg.includes('cannot_allocate_bed_in_non_active_room')) {
    throw conflict(
      'INACTIVE_ROOM',
      'Cannot occupy or reserve a bed inside an inactive, archived, or maintenance room',
    );
  }
  if (msg.includes('bed_already_occupied_by_active_tenant')) {
    throw conflict('BED_ALREADY_OCCUPIED', 'This bed is already occupied by an active assignment');
  }
  if (msg.includes('room_not_found_for_bed')) {
    throw notFound('Target room was not found in active organization');
  }
  if (msg.includes('idx_rooms_building_number_active_unique')) {
    throw conflict(
      'DUPLICATE_ROOM_NUMBER',
      'A room with this number already exists in the selected building',
    );
  }
  throw error;
}

function mapBuilding(
  row: Building & { _count?: { floors?: number } },
  roomsCount = 0,
): BuildingData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    propertyId: row.propertyId,
    buildingName: row.buildingName,
    buildingCode: row.buildingCode,
    description: row.description,
    status: row.status as StructureEntityStatus,
    floorsCount: row._count?.floors,
    roomsCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapFloor(row: Floor & { _count?: { rooms?: number } }): FloorData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    propertyId: row.propertyId,
    buildingId: row.buildingId,
    floorNumber: row.floorNumber,
    floorName: row.floorName,
    description: row.description,
    status: row.status as StructureEntityStatus,
    roomsCount: row._count?.rooms,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapBed(row: Bed & { room?: { roomNumber: string } | null }): BedData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    propertyId: row.propertyId,
    roomId: row.roomId,
    roomNumber: row.room?.roomNumber,
    bedCode: row.bedCode,
    bedLabel: row.bedLabel,
    monthlyRent: decimalToString(row.monthlyRent),
    securityDeposit: decimalToString(row.securityDeposit),
    status: row.status as BedStatus,
    activeAssignmentId: row.activeAssignmentId,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapPricingDefault(row: RoomTypePricingDefault): RoomTypePricingDefaultData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    propertyId: row.propertyId,
    roomType: row.roomType as RoomType,
    defaultMonthlyRent: decimalToString(row.defaultMonthlyRent),
    defaultSecurityDeposit: decimalToString(row.defaultSecurityDeposit),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapPricingHistory(
  row: RoomPricingHistory & { changedByUser?: { fullName: string } | null },
): RoomPricingHistoryItem {
  return {
    id: row.id,
    organizationId: row.organizationId,
    propertyId: row.propertyId,
    roomId: row.roomId,
    bedId: row.bedId,
    pricingScope: row.pricingScope as PricingScope,
    roomType: (row.roomType as RoomType | null) ?? null,
    previousMonthlyRent: decimalToString(row.previousMonthlyRent),
    newMonthlyRent: decimalToString(row.newMonthlyRent),
    previousSecurityDeposit: decimalToString(row.previousSecurityDeposit),
    newSecurityDeposit: decimalToString(row.newSecurityDeposit),
    effectiveFrom: row.effectiveFrom.toISOString(),
    changedByUserId: row.changedByUserId,
    changedByName: row.changedByUser?.fullName,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Calculates real-time organization/property/building/floor room & bed availability
 * strictly from live PostgreSQL records. Shared by Phase 5 APIs and Phase 4 Dashboard KPIs.
 */
export async function computeLiveOccupancySummary(
  tx: DbClient,
  organizationId: string,
  filters?: { propertyId?: string; buildingId?: string; floorId?: string },
): Promise<RoomAvailabilitySummary> {
  const roomWhere: Prisma.RoomWhereInput = {
    organizationId,
    status: { not: 'archived' },
    ...(filters?.propertyId ? { propertyId: filters.propertyId } : {}),
    ...(filters?.buildingId ? { buildingId: filters.buildingId } : {}),
    ...(filters?.floorId ? { floorId: filters.floorId } : {}),
  };

  const [roomGroups, bedGroups] = await Promise.all([
    tx.room.groupBy({
      by: ['status'],
      where: roomWhere,
      _count: { _all: true },
    }),
    tx.bed.groupBy({
      by: ['status'],
      where: {
        organizationId,
        room: roomWhere,
      },
      _count: { _all: true },
    }),
  ]);

  let activeRooms = 0;
  let maintenanceRooms = 0;
  let inactiveRooms = 0;
  for (const row of roomGroups) {
    if (row.status === 'active') activeRooms = row._count._all;
    else if (row.status === 'maintenance') maintenanceRooms = row._count._all;
    else if (row.status === 'inactive') inactiveRooms = row._count._all;
  }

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

  const totalRooms = activeRooms + maintenanceRooms + inactiveRooms;
  const totalBeds = availableBeds + occupiedBeds + reservedBeds + maintenanceBeds + inactiveBeds;
  const occupancyPercentage =
    totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 1000) / 10 : 0;

  return {
    totalRooms,
    activeRooms,
    maintenanceRooms,
    inactiveRooms,
    totalBeds,
    availableBeds,
    occupiedBeds,
    reservedBeds,
    maintenanceBeds,
    inactiveBeds,
    occupancyPercentage,
  };
}

/**
 * Multi-tenant Room, Building, Floor, Bed, Pricing, and Occupancy Service.
 */
export class RoomInventoryService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
    private readonly imageStorage: LogoStorageAdapter,
  ) {}

  private async enrichRoomList(
    tx: DbClient,
    organizationId: string,
    rooms: readonly Room[],
  ): Promise<RoomData[]> {
    if (rooms.length === 0) return [];

    const propertyIds = [...new Set(rooms.map((r) => r.propertyId))];
    const floorIds = [...new Set(rooms.map((r) => r.floorId))];
    const roomIds = rooms.map((r) => r.id);

    const [properties, floors, bedStatusGroups] = await Promise.all([
      tx.property.findMany({
        where: { organizationId, id: { in: propertyIds } },
        select: { id: true, propertyName: true },
      }),
      tx.floor.findMany({
        where: { organizationId, id: { in: floorIds } },
        include: {
          building: { select: { buildingName: true } },
        },
      }),
      tx.bed.groupBy({
        by: ['roomId', 'status'],
        where: { organizationId, roomId: { in: roomIds } },
        _count: { _all: true },
      }),
    ]);

    const propertyNameMap = new Map(properties.map((p) => [p.id, p.propertyName]));
    const floorMap = new Map(floors.map((f) => [f.id, f]));
    const countsByRoom = new Map<string, RoomBedCounts>();

    for (const group of bedStatusGroups) {
      const counts = countsByRoom.get(group.roomId) ?? emptyBedCounts();
      const qty = group._count._all;
      counts.totalBeds += qty;
      if (group.status === 'available') counts.availableBeds += qty;
      else if (group.status === 'occupied') counts.occupiedBeds += qty;
      else if (group.status === 'reserved') counts.reservedBeds += qty;
      else if (group.status === 'maintenance') counts.maintenanceBeds += qty;
      else if (group.status === 'inactive') counts.inactiveBeds += qty;
      countsByRoom.set(group.roomId, counts);
    }

    return rooms.map((room) => {
      const floor = floorMap.get(room.floorId);
      return {
        id: room.id,
        organizationId: room.organizationId,
        propertyId: room.propertyId,
        buildingId: room.buildingId,
        floorId: room.floorId,
        propertyName: propertyNameMap.get(room.propertyId),
        buildingName: floor?.building.buildingName,
        floorName: floor?.floorName,
        floorNumber: floor?.floorNumber,
        roomNumber: room.roomNumber,
        roomName: room.roomName,
        roomType: room.roomType as RoomType,
        maxCapacity: room.maxCapacity,
        monthlyRent: decimalToString(room.monthlyRent),
        securityDeposit: decimalToString(room.securityDeposit),
        description: room.description,
        amenities: room.amenities,
        status: room.status as RoomStatus,
        images: parseRoomImages(room.images),
        bedCounts: countsByRoom.get(room.id) ?? emptyBedCounts(),
        createdAt: room.createdAt.toISOString(),
        updatedAt: room.updatedAt.toISOString(),
      };
    });
  }

  // ===========================================================================
  // Buildings
  // ===========================================================================

  async listBuildings(
    userId: string,
    organizationId: string,
    propertyId?: string,
  ): Promise<BuildingData[]> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['buildings.view', 'rooms.view']);

        const [buildings, roomCounts] = await Promise.all([
          tx.building.findMany({
            where: {
              organizationId,
              ...(propertyId ? { propertyId } : {}),
              status: { not: 'archived' },
            },
            include: {
              _count: { select: { floors: true } },
            },
            orderBy: [{ buildingName: 'asc' }],
          }),
          tx.room.groupBy({
            by: ['buildingId'],
            where: {
              organizationId,
              ...(propertyId ? { propertyId } : {}),
              status: { not: 'archived' },
            },
            _count: { _all: true },
          }),
        ]);

        const roomCountMap = new Map(roomCounts.map((r) => [r.buildingId, r._count._all]));
        return buildings.map((b) => mapBuilding(b, roomCountMap.get(b.id) ?? 0));
      },
    );
  }

  async createBuilding(
    userId: string,
    organizationId: string,
    input: CreateBuildingInput,
    meta: RequestMetadata,
  ): Promise<BuildingData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['buildings.manage']);

          const property = await tx.property.findFirst({
            where: { id: input.propertyId, organizationId },
            select: { id: true },
          });
          if (!property) {
            throw notFound('Target property was not found in active organization');
          }

          const created = await tx.building.create({
            data: {
              organizationId,
              propertyId: input.propertyId,
              buildingName: input.buildingName.trim(),
              buildingCode: input.buildingCode.trim().toUpperCase(),
              description: input.description ?? null,
              status: 'active',
            },
            include: { _count: { select: { floors: true } } },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'BUILDING_CREATED',
            targetType: 'building',
            targetId: created.id,
            metadata: {
              propertyId: created.propertyId,
              buildingCode: created.buildingCode,
              buildingName: created.buildingName,
            },
            ipAddress: meta.ipAddress,
          });

          return mapBuilding(created, 0);
        },
      );
    } catch (error) {
      rethrowDomainDbError(error);
    }
  }

  async updateBuilding(
    userId: string,
    organizationId: string,
    buildingId: string,
    input: UpdateBuildingInput,
    meta: RequestMetadata,
  ): Promise<BuildingData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['buildings.manage']);

          const existing = await tx.building.findFirst({
            where: { id: buildingId, organizationId },
          });
          if (!existing) {
            throw notFound('Building was not found in active organization');
          }

          if (input.status === 'archived') {
            const activeRooms = await tx.room.count({
              where: { organizationId, buildingId, status: { not: 'archived' } },
            });
            if (activeRooms > 0) {
              throw conflict(
                'BUILDING_HAS_ROOMS',
                'Archive or relocate non-archived rooms before archiving this building',
              );
            }
          }

          const updated = await tx.building.update({
            where: { id: existing.id },
            data: {
              ...(input.buildingName !== undefined
                ? { buildingName: input.buildingName.trim() }
                : {}),
              ...(input.buildingCode !== undefined
                ? { buildingCode: input.buildingCode.trim().toUpperCase() }
                : {}),
              ...(input.description !== undefined ? { description: input.description } : {}),
              ...(input.status !== undefined ? { status: input.status } : {}),
            },
            include: { _count: { select: { floors: true } } },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: input.status === 'archived' ? 'BUILDING_ARCHIVED' : 'BUILDING_UPDATED',
            targetType: 'building',
            targetId: updated.id,
            metadata: {
              propertyId: updated.propertyId,
              buildingCode: updated.buildingCode,
              status: updated.status,
            },
            ipAddress: meta.ipAddress,
          });

          return mapBuilding(updated, 0);
        },
      );
    } catch (error) {
      rethrowDomainDbError(error);
    }
  }

  // ===========================================================================
  // Floors
  // ===========================================================================

  async listFloors(
    userId: string,
    organizationId: string,
    filters: { propertyId?: string; buildingId?: string },
  ): Promise<FloorData[]> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['buildings.view', 'rooms.view']);

        const floors = await tx.floor.findMany({
          where: {
            organizationId,
            ...(filters.propertyId ? { propertyId: filters.propertyId } : {}),
            ...(filters.buildingId ? { buildingId: filters.buildingId } : {}),
            status: { not: 'archived' },
          },
          include: {
            _count: { select: { rooms: true } },
          },
          orderBy: [{ buildingId: 'asc' }, { floorNumber: 'asc' }],
        });

        return floors.map(mapFloor);
      },
    );
  }

  async createFloor(
    userId: string,
    organizationId: string,
    input: CreateFloorInput,
    meta: RequestMetadata,
  ): Promise<FloorData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['buildings.manage']);

          const building = await tx.building.findFirst({
            where: {
              id: input.buildingId,
              organizationId,
              propertyId: input.propertyId,
            },
            select: { id: true, status: true },
          });
          if (!building) {
            throw notFound('Target building was not found under the specified property');
          }
          if (building.status === 'archived') {
            throw conflict('ARCHIVED_BUILDING', 'Cannot add a floor to an archived building');
          }

          const created = await tx.floor.create({
            data: {
              organizationId,
              propertyId: input.propertyId,
              buildingId: input.buildingId,
              floorNumber: input.floorNumber,
              floorName: input.floorName.trim(),
              description: input.description ?? null,
              status: 'active',
            },
            include: { _count: { select: { rooms: true } } },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'FLOOR_CREATED',
            targetType: 'floor',
            targetId: created.id,
            metadata: {
              propertyId: created.propertyId,
              buildingId: created.buildingId,
              floorNumber: created.floorNumber,
              floorName: created.floorName,
            },
            ipAddress: meta.ipAddress,
          });

          return mapFloor(created);
        },
      );
    } catch (error) {
      rethrowDomainDbError(error);
    }
  }

  async updateFloor(
    userId: string,
    organizationId: string,
    floorId: string,
    input: UpdateFloorInput,
    meta: RequestMetadata,
  ): Promise<FloorData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['buildings.manage']);

          const existing = await tx.floor.findFirst({
            where: { id: floorId, organizationId },
          });
          if (!existing) {
            throw notFound('Floor was not found in active organization');
          }

          if (input.status === 'archived') {
            const activeRooms = await tx.room.count({
              where: { organizationId, floorId, status: { not: 'archived' } },
            });
            if (activeRooms > 0) {
              throw conflict(
                'FLOOR_HAS_ROOMS',
                'Archive non-archived rooms before archiving this floor',
              );
            }
          }

          const updated = await tx.floor.update({
            where: { id: existing.id },
            data: {
              ...(input.floorNumber !== undefined ? { floorNumber: input.floorNumber } : {}),
              ...(input.floorName !== undefined ? { floorName: input.floorName.trim() } : {}),
              ...(input.description !== undefined ? { description: input.description } : {}),
              ...(input.status !== undefined ? { status: input.status } : {}),
            },
            include: { _count: { select: { rooms: true } } },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: input.status === 'archived' ? 'FLOOR_ARCHIVED' : 'FLOOR_UPDATED',
            targetType: 'floor',
            targetId: updated.id,
            metadata: {
              propertyId: updated.propertyId,
              buildingId: updated.buildingId,
              floorNumber: updated.floorNumber,
              status: updated.status,
            },
            ipAddress: meta.ipAddress,
          });

          return mapFloor(updated);
        },
      );
    } catch (error) {
      rethrowDomainDbError(error);
    }
  }

  // ===========================================================================
  // Rooms
  // ===========================================================================

  async listRooms(
    userId: string,
    organizationId: string,
    query: RoomListFilterQuery,
  ): Promise<RoomListPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['rooms.view']);

        const search = query.search?.trim();
        const where: Prisma.RoomWhereInput = {
          organizationId,
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          ...(query.buildingId ? { buildingId: query.buildingId } : {}),
          ...(query.floorId ? { floorId: query.floorId } : {}),
          ...(query.roomType ? { roomType: query.roomType } : {}),
          status: query.status ?? { not: 'archived' },
          ...(query.availability === 'has_available'
            ? { beds: { some: { status: 'available' } } }
            : query.availability === 'full'
              ? { beds: { some: {}, none: { status: 'available' } } }
              : {}),
          ...(search
            ? {
                OR: [
                  { roomNumber: { contains: search, mode: 'insensitive' } },
                  { roomName: { contains: search, mode: 'insensitive' } },
                  {
                    floor: {
                      building: {
                        buildingName: { contains: search, mode: 'insensitive' },
                      },
                    },
                  },
                ],
              }
            : {}),
        };

        const orderBy: Prisma.RoomOrderByWithRelationInput =
          query.sortBy === 'monthlyRent'
            ? { monthlyRent: query.sortOrder }
            : query.sortBy === 'createdAt'
              ? { createdAt: query.sortOrder }
              : { roomNumber: query.sortOrder };

        const skip = (query.page - 1) * query.limit;
        const [total, rawRooms] = await Promise.all([
          tx.room.count({ where }),
          tx.room.findMany({
            where,
            orderBy,
            skip,
            take: query.limit,
          }),
        ]);

        const items = await this.enrichRoomList(tx, organizationId, rawRooms);
        return {
          items,
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        };
      },
    );
  }

  async getRoomDetails(
    userId: string,
    organizationId: string,
    roomId: string,
  ): Promise<RoomDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['rooms.view']);

        const room = await tx.room.findFirst({
          where: { id: roomId, organizationId },
        });
        if (!room) {
          throw notFound('Room was not found in active organization');
        }

        const [enriched] = await this.enrichRoomList(tx, organizationId, [room]);
        const [beds, historyRows] = await Promise.all([
          tx.bed.findMany({
            where: { organizationId, roomId: room.id },
            orderBy: [{ bedLabel: 'asc' }, { bedCode: 'asc' }],
          }),
          tx.roomPricingHistory.findMany({
            where: {
              organizationId,
              OR: [{ roomId: room.id }, { bed: { roomId: room.id } }],
            },
            include: { changedByUser: { select: { fullName: true } } },
            orderBy: { createdAt: 'desc' },
            take: 30,
          }),
        ]);

        return {
          ...enriched!,
          beds: beds.map((b) => mapBed({ ...b, room: { roomNumber: room.roomNumber } })),
          pricingHistory: historyRows.map(mapPricingHistory),
        };
      },
    );
  }

  async createRoom(
    userId: string,
    organizationId: string,
    input: CreateRoomInput,
    meta: RequestMetadata,
  ): Promise<RoomDetailData> {
    try {
      const createdId = await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['rooms.create']);

          const floor = await tx.floor.findFirst({
            where: {
              id: input.floorId,
              organizationId,
              propertyId: input.propertyId,
              buildingId: input.buildingId,
            },
            include: { building: { select: { buildingCode: true, status: true } } },
          });
          if (!floor) {
            throw notFound('Selected floor does not belong to the specified building and property');
          }
          if (floor.status === 'archived' || floor.building.status === 'archived') {
            throw conflict(
              'ARCHIVED_STRUCTURE',
              'Cannot create a room on an archived building or floor',
            );
          }

          const initialBedsCount = input.initialBedsCount ?? 0;
          if (initialBedsCount > input.maxCapacity) {
            throw badRequest('Initial beds count cannot exceed room maximum capacity');
          }

          const normalizedRoomNumber = input.roomNumber.trim().toUpperCase();
          const room = await tx.room.create({
            data: {
              organizationId,
              propertyId: input.propertyId,
              buildingId: input.buildingId,
              floorId: input.floorId,
              roomNumber: normalizedRoomNumber,
              roomName: input.roomName ?? null,
              roomType: input.roomType,
              maxCapacity: input.maxCapacity,
              monthlyRent: new Prisma.Decimal(input.monthlyRent),
              securityDeposit:
                input.securityDeposit !== null && input.securityDeposit !== undefined
                  ? new Prisma.Decimal(input.securityDeposit)
                  : null,
              description: input.description ?? null,
              amenities: input.amenities ?? [],
              status: 'active',
              images: [],
            },
          });

          // Log baseline pricing entry for immutable audit trail
          await tx.roomPricingHistory.create({
            data: {
              organizationId,
              propertyId: room.propertyId,
              roomId: room.id,
              pricingScope: 'room',
              roomType: room.roomType,
              previousMonthlyRent: null,
              newMonthlyRent: room.monthlyRent,
              previousSecurityDeposit: null,
              newSecurityDeposit: room.securityDeposit,
              changedByUserId: userId,
              reason: 'Initial room creation',
            },
          });

          // Auto-create initial beds if requested (sequentially triggers PostgreSQL capacity trigger)
          for (let i = 1; i <= initialBedsCount; i += 1) {
            const suffix = String.fromCharCode(64 + i);
            const label = initialBedsCount <= 26 ? `Bed ${suffix}` : `Bed ${i}`;
            const bedCode = `${floor.building.buildingCode}-${normalizedRoomNumber}-B${i}`;
            await tx.bed.create({
              data: {
                organizationId,
                propertyId: room.propertyId,
                roomId: room.id,
                bedCode,
                bedLabel: label,
                monthlyRent: room.monthlyRent,
                securityDeposit: room.securityDeposit,
                status: 'available',
              },
            });
          }

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'ROOM_CREATED',
            targetType: 'room',
            targetId: room.id,
            metadata: {
              propertyId: room.propertyId,
              buildingId: room.buildingId,
              floorId: room.floorId,
              roomNumber: room.roomNumber,
              roomType: room.roomType,
              maxCapacity: room.maxCapacity,
              initialBedsCount,
            },
            ipAddress: meta.ipAddress,
          });

          await syncMarketplaceListingAvailability(tx, organizationId, room.propertyId);

          return room.id;
        },
      );

      return await this.getRoomDetails(userId, organizationId, createdId);
    } catch (error) {
      rethrowDomainDbError(error);
    }
  }

  async updateRoom(
    userId: string,
    organizationId: string,
    roomId: string,
    input: UpdateRoomInput,
    meta: RequestMetadata,
  ): Promise<RoomDetailData> {
    try {
      await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['rooms.update']);

          const existing = await tx.room.findFirst({
            where: { id: roomId, organizationId },
          });
          if (!existing) {
            throw notFound('Room was not found in active organization');
          }

          const priceChanged =
            (input.monthlyRent !== undefined &&
              !new Prisma.Decimal(input.monthlyRent).equals(existing.monthlyRent)) ||
            (input.securityDeposit !== undefined &&
              ((input.securityDeposit === null && existing.securityDeposit !== null) ||
                (input.securityDeposit !== null &&
                  (existing.securityDeposit === null ||
                    !new Prisma.Decimal(input.securityDeposit).equals(existing.securityDeposit)))));

          if (priceChanged) {
            assertAnyPermission(ctx.permissions, ['pricing.manage']);
          }

          if (input.floorId !== undefined && input.floorId !== existing.floorId) {
            const targetFloor = await tx.floor.findFirst({
              where: {
                id: input.floorId,
                organizationId,
                buildingId: existing.buildingId,
                propertyId: existing.propertyId,
              },
              select: { id: true, status: true },
            });
            if (!targetFloor || targetFloor.status === 'archived') {
              throw badRequest('Target floor must belong to the same building and not be archived');
            }
          }

          if (input.maxCapacity !== undefined) {
            const configuredNonInactiveBeds = await tx.bed.count({
              where: { organizationId, roomId: existing.id, status: { not: 'inactive' } },
            });
            if (input.maxCapacity < configuredNonInactiveBeds) {
              throw conflict(
                'CAPACITY_BELOW_BED_COUNT',
                `Cannot reduce capacity below ${configuredNonInactiveBeds} active/available beds`,
              );
            }
          }

          const updated = await tx.room.update({
            where: { id: existing.id },
            data: {
              ...(input.floorId !== undefined ? { floorId: input.floorId } : {}),
              ...(input.roomNumber !== undefined
                ? { roomNumber: input.roomNumber.trim().toUpperCase() }
                : {}),
              ...(input.roomName !== undefined ? { roomName: input.roomName } : {}),
              ...(input.roomType !== undefined ? { roomType: input.roomType } : {}),
              ...(input.maxCapacity !== undefined ? { maxCapacity: input.maxCapacity } : {}),
              ...(input.monthlyRent !== undefined
                ? { monthlyRent: new Prisma.Decimal(input.monthlyRent) }
                : {}),
              ...(input.securityDeposit !== undefined
                ? {
                    securityDeposit:
                      input.securityDeposit !== null
                        ? new Prisma.Decimal(input.securityDeposit)
                        : null,
                  }
                : {}),
              ...(input.description !== undefined ? { description: input.description } : {}),
              ...(input.amenities !== undefined ? { amenities: input.amenities } : {}),
            },
          });

          if (priceChanged) {
            await tx.roomPricingHistory.create({
              data: {
                organizationId,
                propertyId: updated.propertyId,
                roomId: updated.id,
                pricingScope: 'room',
                roomType: updated.roomType,
                previousMonthlyRent: existing.monthlyRent,
                newMonthlyRent: updated.monthlyRent,
                previousSecurityDeposit: existing.securityDeposit,
                newSecurityDeposit: updated.securityDeposit,
                changedByUserId: userId,
                reason: input.pricingReason ?? 'Room pricing updated',
              },
            });
          }

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'ROOM_UPDATED',
            targetType: 'room',
            targetId: updated.id,
            metadata: {
              propertyId: updated.propertyId,
              roomNumber: updated.roomNumber,
              priceChanged,
            },
            ipAddress: meta.ipAddress,
          });
        },
      );

      return await this.getRoomDetails(userId, organizationId, roomId);
    } catch (error) {
      rethrowDomainDbError(error);
    }
  }

  async updateRoomStatus(
    userId: string,
    organizationId: string,
    roomId: string,
    status: RoomStatus,
    meta: RequestMetadata,
  ): Promise<RoomData> {
    try {
      const updatedRoom = await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          if (status === 'archived') {
            assertAnyPermission(ctx.permissions, ['rooms.archive']);
          } else {
            assertAnyPermission(ctx.permissions, ['rooms.update']);
          }

          const existing = await tx.room.findFirst({
            where: { id: roomId, organizationId },
          });
          if (!existing) {
            throw notFound('Room was not found in active organization');
          }

          if (status === 'archived' || status === 'inactive' || status === 'maintenance') {
            const occupiedOrReserved = await tx.bed.count({
              where: {
                organizationId,
                roomId: existing.id,
                status: { in: ['occupied', 'reserved'] },
              },
            });
            if (occupiedOrReserved > 0) {
              throw conflict(
                'ROOM_HAS_OCCUPIED_BEDS',
                `Cannot change room to ${status} while ${occupiedOrReserved} bed(s) are occupied or reserved`,
              );
            }
          }

          const updated = await tx.room.update({
            where: { id: existing.id },
            data: { status },
          });

          if (status === 'archived') {
            await tx.bed.updateMany({
              where: { organizationId, roomId: existing.id, status: { not: 'inactive' } },
              data: { status: 'inactive' },
            });
          }

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: status === 'archived' ? 'ROOM_ARCHIVED' : 'ROOM_STATUS_UPDATED',
            targetType: 'room',
            targetId: updated.id,
            metadata: {
              propertyId: updated.propertyId,
              roomNumber: updated.roomNumber,
              previousStatus: existing.status,
              status: updated.status,
            },
            ipAddress: meta.ipAddress,
          });

          const [enriched] = await this.enrichRoomList(tx, organizationId, [updated]);
          return enriched!;
        },
      );

      return updatedRoom;
    } catch (error) {
      rethrowDomainDbError(error);
    }
  }

  // ===========================================================================
  // Room Images (Private Supabase/Local Storage Adapter)
  // ===========================================================================

  async uploadRoomImage(
    userId: string,
    organizationId: string,
    roomId: string,
    fileBuffer: Buffer,
    declaredMimeType: string | undefined,
    meta: RequestMetadata,
  ): Promise<RoomData> {
    const validated = validateLogoFile(fileBuffer, declaredMimeType);
    const imageId = randomUUID();
    const ext = extensionForMime(validated.mimeType);
    const objectPath = `organizations/${organizationId}/rooms/${roomId}/${imageId}.${ext}`;

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['rooms.update']);

        const room = await tx.room.findFirst({
          where: { id: roomId, organizationId },
        });
        if (!room) {
          throw notFound('Room was not found in active organization');
        }

        const currentImages = parseRoomImages(room.images);
        if (currentImages.length >= MAX_ROOM_IMAGES) {
          throw badRequest(`Maximum ${MAX_ROOM_IMAGES} photos per room allowed`);
        }

        await this.imageStorage.putObject(objectPath, fileBuffer, validated.mimeType);

        const nextImages: RoomImageItem[] = [
          ...currentImages,
          {
            id: imageId,
            path: objectPath,
            mimeType: validated.mimeType,
            sizeBytes: validated.sizeBytes,
            uploadedAt: new Date().toISOString(),
          },
        ];

        try {
          const updated = await tx.room.update({
            where: { id: room.id },
            data: { images: nextImages as unknown as Prisma.InputJsonValue },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'ROOM_IMAGE_UPLOADED',
            targetType: 'room',
            targetId: room.id,
            metadata: { propertyId: room.propertyId, imageId, mimeType: validated.mimeType },
            ipAddress: meta.ipAddress,
          });

          const [enriched] = await this.enrichRoomList(tx, organizationId, [updated]);
          return enriched!;
        } catch (err) {
          await this.imageStorage.deleteObject(objectPath).catch(() => undefined);
          throw err;
        }
      },
    );
  }

  async getRoomImageBytes(
    userId: string,
    organizationId: string,
    roomId: string,
    imageId: string,
  ): Promise<{ data: Buffer; mimeType: string }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['rooms.view']);

        const room = await tx.room.findFirst({
          where: { id: roomId, organizationId },
          select: { images: true },
        });
        if (!room) {
          throw notFound('Room was not found in active organization');
        }

        const image = parseRoomImages(room.images).find((item) => item.id === imageId);
        if (!image) {
          throw notFound('Room image was not found');
        }

        const object = await this.imageStorage.getObject(image.path);
        if (!object) {
          throw notFound('Room image file could not be loaded');
        }
        return object;
      },
    );
  }

  async deleteRoomImage(
    userId: string,
    organizationId: string,
    roomId: string,
    imageId: string,
    meta: RequestMetadata,
  ): Promise<RoomData> {
    let removedPath: string | null = null;
    const updatedRoom = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['rooms.update']);

        const room = await tx.room.findFirst({
          where: { id: roomId, organizationId },
        });
        if (!room) {
          throw notFound('Room was not found in active organization');
        }

        const currentImages = parseRoomImages(room.images);
        const target = currentImages.find((item) => item.id === imageId);
        if (!target) {
          throw notFound('Room image was not found');
        }
        removedPath = target.path;

        const nextImages = currentImages.filter((item) => item.id !== imageId);
        const updated = await tx.room.update({
          where: { id: room.id },
          data: { images: nextImages as unknown as Prisma.InputJsonValue },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'ROOM_IMAGE_DELETED',
          targetType: 'room',
          targetId: room.id,
          metadata: { propertyId: room.propertyId, imageId },
          ipAddress: meta.ipAddress,
        });

        const [enriched] = await this.enrichRoomList(tx, organizationId, [updated]);
        return enriched!;
      },
    );

    if (removedPath) {
      await this.imageStorage.deleteObject(removedPath).catch(() => undefined);
    }
    return updatedRoom;
  }

  // ===========================================================================
  // Beds (Transactional + Trigger-Protected Concurrency Safety)
  // ===========================================================================

  async listBeds(
    userId: string,
    organizationId: string,
    query: BedListFilterQuery,
  ): Promise<BedListPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['rooms.view']);

        const search = query.search?.trim();
        const where: Prisma.BedWhereInput = {
          organizationId,
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          ...(query.roomId ? { roomId: query.roomId } : {}),
          ...(query.status ? { status: query.status } : {}),
          room: { status: { not: 'archived' } },
          ...(search
            ? {
                OR: [
                  { bedCode: { contains: search, mode: 'insensitive' } },
                  { bedLabel: { contains: search, mode: 'insensitive' } },
                  { room: { roomNumber: { contains: search, mode: 'insensitive' } } },
                ],
              }
            : {}),
        };

        const skip = (query.page - 1) * query.limit;
        const [total, beds] = await Promise.all([
          tx.bed.count({ where }),
          tx.bed.findMany({
            where,
            include: { room: { select: { roomNumber: true } } },
            orderBy: [{ bedCode: 'asc' }],
            skip,
            take: query.limit,
          }),
        ]);

        return {
          items: beds.map(mapBed),
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        };
      },
    );
  }

  async createBed(
    userId: string,
    organizationId: string,
    input: CreateBedInput,
    meta: RequestMetadata,
  ): Promise<BedData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['beds.manage']);

          // Lock parent room row inside transaction so concurrent bed creation cannot exceed capacity
          const lockedRooms = await tx.$queryRaw<
            Array<{ id: string; property_id: string; room_number: string; status: string }>
          >`
            SELECT id, property_id, room_number, status
            FROM public.rooms
            WHERE id = ${input.roomId}::uuid
              AND organization_id = ${organizationId}::uuid
            FOR UPDATE
          `;
          const room = lockedRooms[0];
          if (!room) {
            throw notFound('Target room was not found in active organization');
          }
          if (room.status === 'archived') {
            throw conflict('ARCHIVED_ROOM', 'Cannot add beds to an archived room');
          }

          const created = await tx.bed.create({
            data: {
              organizationId,
              propertyId: room.property_id,
              roomId: room.id,
              bedCode: input.bedCode.trim().toUpperCase(),
              bedLabel: input.bedLabel.trim(),
              monthlyRent: new Prisma.Decimal(input.monthlyRent),
              securityDeposit:
                input.securityDeposit !== null && input.securityDeposit !== undefined
                  ? new Prisma.Decimal(input.securityDeposit)
                  : null,
              status: 'available',
              description: input.description ?? null,
            },
            include: { room: { select: { roomNumber: true } } },
          });

          await tx.roomPricingHistory.create({
            data: {
              organizationId,
              propertyId: created.propertyId,
              roomId: created.roomId,
              bedId: created.id,
              pricingScope: 'bed',
              previousMonthlyRent: null,
              newMonthlyRent: created.monthlyRent,
              previousSecurityDeposit: null,
              newSecurityDeposit: created.securityDeposit,
              changedByUserId: userId,
              reason: 'Initial bed creation',
            },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'BED_CREATED',
            targetType: 'bed',
            targetId: created.id,
            metadata: {
              propertyId: created.propertyId,
              roomId: created.roomId,
              bedCode: created.bedCode,
              bedLabel: created.bedLabel,
            },
            ipAddress: meta.ipAddress,
          });

          await syncMarketplaceListingAvailability(tx, organizationId, created.propertyId);

          return mapBed(created);
        },
      );
    } catch (error) {
      rethrowDomainDbError(error);
    }
  }

  async updateBed(
    userId: string,
    organizationId: string,
    bedId: string,
    input: UpdateBedInput,
    meta: RequestMetadata,
  ): Promise<BedData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['beds.manage']);

          const existing = await tx.bed.findFirst({
            where: { id: bedId, organizationId },
          });
          if (!existing) {
            throw notFound('Bed was not found in active organization');
          }

          const priceChanged =
            (input.monthlyRent !== undefined &&
              !new Prisma.Decimal(input.monthlyRent).equals(existing.monthlyRent)) ||
            (input.securityDeposit !== undefined &&
              ((input.securityDeposit === null && existing.securityDeposit !== null) ||
                (input.securityDeposit !== null &&
                  (existing.securityDeposit === null ||
                    !new Prisma.Decimal(input.securityDeposit).equals(existing.securityDeposit)))));

          if (priceChanged) {
            assertAnyPermission(ctx.permissions, ['pricing.manage']);
          }

          const updated = await tx.bed.update({
            where: { id: existing.id },
            data: {
              ...(input.bedCode !== undefined
                ? { bedCode: input.bedCode.trim().toUpperCase() }
                : {}),
              ...(input.bedLabel !== undefined ? { bedLabel: input.bedLabel.trim() } : {}),
              ...(input.monthlyRent !== undefined
                ? { monthlyRent: new Prisma.Decimal(input.monthlyRent) }
                : {}),
              ...(input.securityDeposit !== undefined
                ? {
                    securityDeposit:
                      input.securityDeposit !== null
                        ? new Prisma.Decimal(input.securityDeposit)
                        : null,
                  }
                : {}),
              ...(input.description !== undefined ? { description: input.description } : {}),
            },
            include: { room: { select: { roomNumber: true } } },
          });

          if (priceChanged) {
            await tx.roomPricingHistory.create({
              data: {
                organizationId,
                propertyId: updated.propertyId,
                roomId: updated.roomId,
                bedId: updated.id,
                pricingScope: 'bed',
                previousMonthlyRent: existing.monthlyRent,
                newMonthlyRent: updated.monthlyRent,
                previousSecurityDeposit: existing.securityDeposit,
                newSecurityDeposit: updated.securityDeposit,
                changedByUserId: userId,
                reason: input.pricingReason ?? 'Bed pricing updated',
              },
            });
          }

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'BED_UPDATED',
            targetType: 'bed',
            targetId: updated.id,
            metadata: {
              propertyId: updated.propertyId,
              roomId: updated.roomId,
              bedCode: updated.bedCode,
              priceChanged,
            },
            ipAddress: meta.ipAddress,
          });

          return mapBed(updated);
        },
      );
    } catch (error) {
      rethrowDomainDbError(error);
    }
  }

  async updateBedStatus(
    userId: string,
    organizationId: string,
    bedId: string,
    input: UpdateBedStatusInput,
    meta: RequestMetadata,
  ): Promise<BedData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          assertAnyPermission(ctx.permissions, ['beds.manage']);

          // Acquire exclusive row lock on this bed to serialize concurrent allocation updates
          const locked = await tx.$queryRaw<
            Array<{ id: string; status: string; active_assignment_id: string | null }>
          >`
            SELECT id, status, active_assignment_id
            FROM public.beds
            WHERE id = ${bedId}::uuid
              AND organization_id = ${organizationId}::uuid
            FOR UPDATE
          `;
          const row = locked[0];
          if (!row) {
            throw notFound('Bed was not found in active organization');
          }

          const currentStatus = row.status as BedStatus;
          const nextStatus = input.status;

          if (
            currentStatus === 'occupied' &&
            (nextStatus === 'occupied' || nextStatus === 'reserved')
          ) {
            throw conflict(
              'BED_ALREADY_OCCUPIED',
              'This bed is already occupied and cannot be assigned twice',
            );
          }
          if (
            currentStatus === 'reserved' &&
            nextStatus === 'reserved' &&
            row.active_assignment_id &&
            input.activeAssignmentId &&
            row.active_assignment_id !== input.activeAssignmentId
          ) {
            throw conflict(
              'BED_ALREADY_RESERVED',
              'This bed is already reserved for another request',
            );
          }
          if (
            currentStatus === 'occupied' &&
            (nextStatus === 'maintenance' || nextStatus === 'inactive')
          ) {
            throw conflict(
              'BED_OCCUPIED',
              'Release occupancy to available before changing to maintenance or inactive',
            );
          }

          const nextAssignmentId =
            nextStatus === 'occupied' || nextStatus === 'reserved'
              ? input.activeAssignmentId !== undefined
                ? input.activeAssignmentId
                : row.active_assignment_id
              : null;

          const updated = await tx.bed.update({
            where: { id: bedId },
            data: {
              status: nextStatus,
              activeAssignmentId: nextAssignmentId,
            },
            include: { room: { select: { roomNumber: true } } },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'BED_STATUS_UPDATED',
            targetType: 'bed',
            targetId: updated.id,
            metadata: {
              propertyId: updated.propertyId,
              roomId: updated.roomId,
              bedCode: updated.bedCode,
              previousStatus: currentStatus,
              status: updated.status,
              reason: input.reason ?? null,
            },
            ipAddress: meta.ipAddress,
          });

          await syncMarketplaceListingAvailability(tx, organizationId, updated.propertyId);

          return mapBed(updated);
        },
      );
    } catch (error) {
      rethrowDomainDbError(error);
    }
  }

  // ===========================================================================
  // Availability & Pricing Defaults
  // ===========================================================================

  async getOccupancySummary(
    userId: string,
    organizationId: string,
    filters: { propertyId?: string; buildingId?: string; floorId?: string },
  ): Promise<RoomAvailabilitySummary> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['occupancy.view', 'rooms.view']);

        if (filters.propertyId) {
          const prop = await tx.property.findFirst({
            where: { id: filters.propertyId, organizationId },
            select: { id: true },
          });
          if (!prop) throw notFound('Property was not found in active organization');
        }

        return computeLiveOccupancySummary(tx, organizationId, filters);
      },
    );
  }

  async listRoomTypePricingDefaults(
    userId: string,
    organizationId: string,
    propertyId?: string,
  ): Promise<RoomTypePricingDefaultData[]> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['rooms.view', 'pricing.manage']);

        const defaults = await tx.roomTypePricingDefault.findMany({
          where: {
            organizationId,
            ...(propertyId ? { OR: [{ propertyId: null }, { propertyId }] } : {}),
          },
          orderBy: [{ propertyId: 'asc' }, { roomType: 'asc' }],
        });

        return defaults.map(mapPricingDefault);
      },
    );
  }

  async upsertRoomTypePricingDefault(
    userId: string,
    organizationId: string,
    input: UpsertRoomTypePricingDefaultInput,
    meta: RequestMetadata,
  ): Promise<{ pricingDefault: RoomTypePricingDefaultData; updatedRoomsCount: number }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['pricing.manage']);

        const propertyId = input.propertyId ?? null;
        if (propertyId) {
          const prop = await tx.property.findFirst({
            where: { id: propertyId, organizationId },
            select: { id: true },
          });
          if (!prop) throw notFound('Property was not found in active organization');
        }

        const existing = await tx.roomTypePricingDefault.findFirst({
          where: { organizationId, propertyId, roomType: input.roomType },
        });

        const nextRent = new Prisma.Decimal(input.defaultMonthlyRent);
        const nextDeposit =
          input.defaultSecurityDeposit !== null && input.defaultSecurityDeposit !== undefined
            ? new Prisma.Decimal(input.defaultSecurityDeposit)
            : null;

        const saved = existing
          ? await tx.roomTypePricingDefault.update({
              where: { id: existing.id },
              data: {
                defaultMonthlyRent: nextRent,
                defaultSecurityDeposit: nextDeposit,
              },
            })
          : await tx.roomTypePricingDefault.create({
              data: {
                organizationId,
                propertyId,
                roomType: input.roomType,
                defaultMonthlyRent: nextRent,
                defaultSecurityDeposit: nextDeposit,
              },
            });

        await tx.roomPricingHistory.create({
          data: {
            organizationId,
            propertyId,
            pricingScope: 'room_type',
            roomType: input.roomType,
            previousMonthlyRent: existing?.defaultMonthlyRent ?? null,
            newMonthlyRent: saved.defaultMonthlyRent,
            previousSecurityDeposit: existing?.defaultSecurityDeposit ?? null,
            newSecurityDeposit: saved.defaultSecurityDeposit,
            changedByUserId: userId,
            reason: input.reason ?? 'Room type default pricing configured',
          },
        });

        let updatedRoomsCount = 0;
        if (input.applyToExistingRooms) {
          const targetRooms = await tx.room.findMany({
            where: {
              organizationId,
              roomType: input.roomType,
              status: { not: 'archived' },
              ...(propertyId ? { propertyId } : {}),
            },
          });

          for (const room of targetRooms) {
            await tx.room.update({
              where: { id: room.id },
              data: {
                monthlyRent: nextRent,
                ...(nextDeposit !== null ? { securityDeposit: nextDeposit } : {}),
              },
            });
            await tx.roomPricingHistory.create({
              data: {
                organizationId,
                propertyId: room.propertyId,
                roomId: room.id,
                pricingScope: 'room',
                roomType: room.roomType,
                previousMonthlyRent: room.monthlyRent,
                newMonthlyRent: nextRent,
                previousSecurityDeposit: room.securityDeposit,
                newSecurityDeposit: nextDeposit ?? room.securityDeposit,
                changedByUserId: userId,
                reason: input.reason ?? `Bulk updated from ${input.roomType} room type default`,
              },
            });
            updatedRoomsCount += 1;
          }
        }

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'ROOM_TYPE_PRICING_UPDATED',
          targetType: 'room_type_pricing_default',
          targetId: saved.id,
          metadata: {
            propertyId,
            roomType: saved.roomType,
            defaultMonthlyRent: decimalToString(saved.defaultMonthlyRent),
            updatedRoomsCount,
          },
          ipAddress: meta.ipAddress,
        });

        return {
          pricingDefault: mapPricingDefault(saved),
          updatedRoomsCount,
        };
      },
    );
  }

  async listPricingHistory(
    userId: string,
    organizationId: string,
    query: { propertyId?: string; roomId?: string; bedId?: string; page: number; limit: number },
  ): Promise<PricingHistoryListPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertAnyPermission(ctx.permissions, ['rooms.view', 'pricing.manage']);

        const where: Prisma.RoomPricingHistoryWhereInput = {
          organizationId,
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          ...(query.roomId ? { roomId: query.roomId } : {}),
          ...(query.bedId ? { bedId: query.bedId } : {}),
        };

        const skip = (query.page - 1) * query.limit;
        const [total, rows] = await Promise.all([
          tx.roomPricingHistory.count({ where }),
          tx.roomPricingHistory.findMany({
            where,
            include: { changedByUser: { select: { fullName: true } } },
            orderBy: { createdAt: 'desc' },
            skip,
            take: query.limit,
          }),
        ]);

        return {
          items: rows.map(mapPricingHistory),
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        };
      },
    );
  }
}
