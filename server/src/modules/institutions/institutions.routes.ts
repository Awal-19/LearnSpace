import type { LearnerType, PrismaClient } from '@prisma/client';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/validate';
import {
  INSTITUTION_CATEGORIES,
  INSTITUTION_CATEGORY_CONFIGS,
  SEEDED_INSTITUTIONS,
  SUPPORTED_COUNTRIES,
  type InstitutionCategory,
  type SeededInstitution,
} from './institutionCatalog';

const categoryEnum = z.enum(INSTITUTION_CATEGORIES as [LearnerType, ...LearnerType[]]);

export const upsertInstitutionSchema = z.object({
  category: categoryEnum,
  country: z.string().trim().min(1).max(80).default('Ghana'),
  name: z.string().trim().min(2).max(150),
  shortName: z.string().trim().max(40).nullable().optional(),
  departments: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  programmes: z.array(z.string().trim().min(1).max(120)).max(80).default([]),
  levels: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  periods: z.array(z.string().trim().min(1).max(50)).max(20).default([]),
  isActive: z.boolean().optional().default(true),
});

export const updateInstitutionSchema = upsertInstitutionSchema.partial();

export function institutionsRouter(
  prisma: PrismaClient | null | undefined,
  _jwtSecret: string,
): Router {
  const router = Router();

  // Public catalog endpoint so Signup, Onboarding, and Profile can load categories & institutions
  router.get(
    '/institutions/catalog',
    asyncHandler(async (req: Request, res: Response) => {
      const categoryQuery =
        typeof req.query.category === 'string' &&
        (INSTITUTION_CATEGORIES as readonly string[]).includes(req.query.category)
          ? (req.query.category as InstitutionCategory)
          : undefined;
      const countryQuery =
        typeof req.query.country === 'string' && req.query.country.trim().length > 0
          ? req.query.country.trim()
          : undefined;

      const dbRows = prisma?.academicInstitution?.findMany
        ? await prisma.academicInstitution
            .findMany({
              where: {
                isActive: true,
                ...(categoryQuery ? { category: categoryQuery } : {}),
                ...(countryQuery ? { country: { equals: countryQuery, mode: 'insensitive' } } : {}),
              },
              orderBy: [{ name: 'asc' }],
            })
            .catch(() => [])
        : [];

      const byKey = new Map<string, SeededInstitution>();
      for (const seed of SEEDED_INSTITUTIONS) {
        if (categoryQuery && seed.category !== categoryQuery) continue;
        if (countryQuery && seed.country.toLowerCase() !== countryQuery.toLowerCase()) continue;
        const key = `${seed.category}::${seed.country.toLowerCase()}::${seed.name.toLowerCase()}`;
        byKey.set(key, seed);
      }

      for (const row of dbRows) {
        const key = `${row.category}::${row.country.toLowerCase()}::${row.name.toLowerCase()}`;
        byKey.set(key, {
          id: row.id,
          category: row.category,
          country: row.country,
          name: row.name,
          shortName: row.shortName,
          departments: row.departments,
          programmes: row.programmes,
          levels: row.levels,
          periods: row.periods,
          isCustom: true,
        });
      }

      const institutions = Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name));

      res.json({
        categories: INSTITUTION_CATEGORIES.map((c) => INSTITUTION_CATEGORY_CONFIGS[c]),
        countries: SUPPORTED_COUNTRIES,
        institutions,
      });
    }),
  );

  return router;
}
