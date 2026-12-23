import type { Prisma } from '@prisma/client';
import type { MarketplaceRoomType, RoomAvailabilityBreakdownItem } from '@roomorah/shared-types';
import type { DbClient } from './prisma.js';

export function slugifySegment(value: string): string {
  const normalized = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'pg';
}

function mapRoomTypeToMarketplace(roomType: string, maxCapacity: number): MarketplaceRoomType {
  if (roomType === 'custom' && maxCapacity === 4) {
    return 'four_sharing';
  }
  switch (roomType) {
    case 'single':
      return 'single';
    case 'double':
      return 'double';
    case 'triple':
      return 'triple';
    case 'dormitory':
      return 'dormitory';
    default:
      return maxCapacity >= 4 ? 'four_sharing' : 'double';
  }
}

export async function syncMarketplaceListingAvailability(
  tx: DbClient,
  organizationId: string,
  propertyId: string,
): Promise<void> {
  const listing = await tx.pgListing.findFirst({
    where: { organizationId, propertyId },
    select: {
      id: true,
      monthlyRentMin: true,
      monthlyRentMax: true,
      securityDeposit: true,
      availableRoomTypes: true,
    },
  });
  if (!listing) return;

  const rooms = await tx.room.findMany({
    where: {
      organizationId,
      propertyId,
      status: { in: ['active', 'maintenance'] },
    },
    select: {
      id: true,
      roomType: true,
      maxCapacity: true,
      monthlyRent: true,
      securityDeposit: true,
      beds: {
        where: { status: { not: 'inactive' } },
        select: {
          status: true,
          monthlyRent: true,
          securityDeposit: true,
        },
      },
    },
  });

  if (rooms.length === 0) {
    await tx.pgListing.update({
      where: { id: listing.id },
      data: {
        availabilityUpdatedAt: new Date(),
      },
    });
    return;
  }

  let totalBeds = 0;
  let occupiedBeds = 0;
  let availableBeds = 0;
  let minRent = Number.POSITIVE_INFINITY;
  let maxRent = 0;
  let depositSample = Number(listing.securityDeposit ?? 0);

  const byType = new Map<
    MarketplaceRoomType,
    {
      totalRooms: number;
      totalBeds: number;
      occupiedBeds: number;
      availableBeds: number;
      rentMin: number;
      rentMax: number;
    }
  >();

  for (const r of rooms) {
    const mType = mapRoomTypeToMarketplace(r.roomType, r.maxCapacity);
    const entry = byType.get(mType) ?? {
      totalRooms: 0,
      totalBeds: 0,
      occupiedBeds: 0,
      availableBeds: 0,
      rentMin: Number.POSITIVE_INFINITY,
      rentMax: 0,
    };
    entry.totalRooms += 1;

    const roomRent = Number(r.monthlyRent);
    if (roomRent > 0) {
      minRent = Math.min(minRent, roomRent);
      maxRent = Math.max(maxRent, roomRent);
      entry.rentMin = Math.min(entry.rentMin, roomRent);
      entry.rentMax = Math.max(entry.rentMax, roomRent);
    }
    if (r.securityDeposit !== null && Number(r.securityDeposit) > 0) {
      depositSample = Number(r.securityDeposit);
    }

    for (const b of r.beds) {
      totalBeds += 1;
      entry.totalBeds += 1;
      if (b.status === 'occupied') {
        occupiedBeds += 1;
        entry.occupiedBeds += 1;
      } else if (b.status === 'available') {
        availableBeds += 1;
        entry.availableBeds += 1;
      }
      const bedRent = Number(b.monthlyRent);
      if (bedRent > 0) {
        minRent = Math.min(minRent, bedRent);
        maxRent = Math.max(maxRent, bedRent);
        entry.rentMin = Math.min(entry.rentMin, bedRent);
        entry.rentMax = Math.max(entry.rentMax, bedRent);
      }
    }

    byType.set(mType, entry);
  }

  const breakdown: RoomAvailabilityBreakdownItem[] = [];
  const nextTypes: MarketplaceRoomType[] = [];
  for (const [roomType, stats] of byType.entries()) {
    nextTypes.push(roomType);
    breakdown.push({
      roomType,
      totalRooms: stats.totalRooms,
      totalBeds: stats.totalBeds,
      occupiedBeds: stats.occupiedBeds,
      availableBeds: stats.availableBeds,
      monthlyRentMin: Number.isFinite(stats.rentMin) ? stats.rentMin : 0,
      monthlyRentMax: stats.rentMax,
    });
  }

  const resolvedRentMin = Number.isFinite(minRent) ? minRent : Number(listing.monthlyRentMin);
  const resolvedRentMax =
    maxRent > 0
      ? Math.max(resolvedRentMin, maxRent)
      : Math.max(resolvedRentMin, Number(listing.monthlyRentMax));

  await tx.pgListing.update({
    where: { id: listing.id },
    data: {
      totalBeds,
      occupiedBeds,
      availableBeds,
      monthlyRentMin: resolvedRentMin,
      monthlyRentMax: resolvedRentMax,
      securityDeposit: depositSample,
      availableRoomTypes: nextTypes.length > 0 ? nextTypes : listing.availableRoomTypes,
      roomAvailabilityJson: breakdown as unknown as Prisma.InputJsonValue,
      availabilityUpdatedAt: new Date(),
    },
  });
}
