import type { PrismaClient } from '@prisma/client';

export async function runSeed(client: PrismaClient): Promise<void> {
  const metadataEntries = [
    {
      key: 'platform.name',
      value: 'Roomorah',
      description: 'Canonical SaaS platform name',
    },
    {
      key: 'platform.phase',
      value: 'phase-1-foundation',
      description: 'Active implementation phase',
    },
    {
      key: 'platform.default_locale',
      value: 'en',
      description: 'Default fallback language code',
    },
    {
      key: 'platform.supported_locales',
      value: 'en,ta,hi',
      description: 'Initial supported Indian market languages',
    },
    {
      key: 'platform.multi_tenant_isolation',
      value: 'organization_id_enforced',
      description: 'Target tenant isolation strategy for Phase 2+ schemas',
    },
  ];

  for (const entry of metadataEntries) {
    await client.platformMetadata.upsert({
      where: { key: entry.key },
      update: {
        value: entry.value,
        description: entry.description,
      },
      create: entry,
    });
  }
}
