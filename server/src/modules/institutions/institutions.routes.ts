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

function normalizeSearch(s: string): string {
  return s
    .toLowerCase()
    .replace(/['’.(),&-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreMatch(queryNorm: string, name: string, shortName: string | null): number {
  if (!queryNorm) return 10;
  const nameNorm = normalizeSearch(name);
  const shortNorm = shortName ? normalizeSearch(shortName) : '';
  const tokens = shortNorm ? shortNorm.split(' ') : [];

  if (shortNorm === queryNorm || tokens.includes(queryNorm)) return 100;
  if (nameNorm.startsWith(queryNorm) || (shortNorm && shortNorm.startsWith(queryNorm))) return 85;
  const words = nameNorm.split(' ');
  if (words.some((w) => w.startsWith(queryNorm))) return 70;
  if (nameNorm.includes(queryNorm) || (shortNorm && shortNorm.includes(queryNorm))) return 50;

  // Multi-word partial match (all query words appear somewhere in name + shortName)
  const qWords = queryNorm.split(' ');
  const combined = `${nameNorm} ${shortNorm}`;
  if (qWords.length > 1 && qWords.every((qw) => combined.includes(qw))) return 40;

  return 0;
}

async function loadMergedInstitutions(
  prisma: PrismaClient | null | undefined,
  category?: InstitutionCategory,
  country?: string,
): Promise<SeededInstitution[]> {
  const dbRows = prisma?.academicInstitution?.findMany
    ? await prisma.academicInstitution
        .findMany({
          where: {
            isActive: true,
            ...(category ? { category } : {}),
            ...(country ? { country: { equals: country, mode: 'insensitive' } } : {}),
          },
          orderBy: [{ name: 'asc' }],
        })
        .catch(() => [])
    : [];

  const byKey = new Map<string, SeededInstitution>();
  for (const seed of SEEDED_INSTITUTIONS) {
    if (category && seed.category !== category) continue;
    if (country && seed.country.toLowerCase() !== country.toLowerCase()) continue;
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

  return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function institutionsRouter(
  prisma: PrismaClient | null | undefined,
  _jwtSecret: string,
): Router {
  const router = Router();

  // Lightweight category metadata + optional filtered catalog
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

      const institutions = await loadMergedInstitutions(prisma, categoryQuery, countryQuery);

      res.json({
        categories: INSTITUTION_CATEGORIES.map((c) => INSTITUTION_CATEGORY_CONFIGS[c]),
        countries: SUPPORTED_COUNTRIES,
        institutions,
      });
    }),
  );

  // Fast server-side institution autocomplete search (avoids loading entire dataset in UI)
  router.get(
    '/institutions/search',
    asyncHandler(async (req: Request, res: Response) => {
      const category =
        typeof req.query.category === 'string' &&
        (INSTITUTION_CATEGORIES as readonly string[]).includes(req.query.category)
          ? (req.query.category as InstitutionCategory)
          : undefined;
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const rawLimit = Number(req.query.limit ?? 20);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 50) : 20;

      const all = await loadMergedInstitutions(prisma, category);
      const queryNorm = normalizeSearch(q);

      const scored = all
        .map((inst) => ({ inst, score: scoreMatch(queryNorm, inst.name, inst.shortName) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.inst.name.localeCompare(b.inst.name));

      res.json({
        items: scored.slice(0, limit).map((x) => x.inst),
        total: scored.length,
      });
    }),
  );

  // Fast server-side programme autocomplete search, prioritized by selected institution
  router.get(
    '/institutions/programmes',
    asyncHandler(async (req: Request, res: Response) => {
      const category =
        typeof req.query.category === 'string' &&
        (INSTITUTION_CATEGORIES as readonly string[]).includes(req.query.category)
          ? (req.query.category as InstitutionCategory)
          : 'university';
      const institutionQuery =
        typeof req.query.institution === 'string' ? req.query.institution.trim() : '';
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const rawLimit = Number(req.query.limit ?? 20);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 50) : 20;

      const all = await loadMergedInstitutions(prisma, category);
      const catConfig = INSTITUTION_CATEGORY_CONFIGS[category];

      const matchedInst = institutionQuery
        ? all.find(
            (i) =>
              normalizeSearch(i.name) === normalizeSearch(institutionQuery) ||
              (i.shortName && normalizeSearch(i.shortName) === normalizeSearch(institutionQuery)),
          )
        : undefined;

      const orderedPool = new Set<string>();
      if (matchedInst) {
        for (const p of matchedInst.programmes) orderedPool.add(p);
      }
      for (const p of catConfig.defaultProgrammes) orderedPool.add(p);
      for (const inst of all) {
        for (const p of inst.programmes) orderedPool.add(p);
      }

      const queryNorm = normalizeSearch(q);
      const items = Array.from(orderedPool)
        .map((p) => ({ name: p, score: scoreMatch(queryNorm, p, null) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((x) => x.name);

      res.json({ items });
    }),
  );

  // Fast server-side department/faculty autocomplete search, prioritized by selected institution
  router.get(
    '/institutions/departments',
    asyncHandler(async (req: Request, res: Response) => {
      const category =
        typeof req.query.category === 'string' &&
        (INSTITUTION_CATEGORIES as readonly string[]).includes(req.query.category)
          ? (req.query.category as InstitutionCategory)
          : 'university';
      const institutionQuery =
        typeof req.query.institution === 'string' ? req.query.institution.trim() : '';
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const rawLimit = Number(req.query.limit ?? 20);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 50) : 20;

      const all = await loadMergedInstitutions(prisma, category);
      const catConfig = INSTITUTION_CATEGORY_CONFIGS[category];

      const matchedInst = institutionQuery
        ? all.find(
            (i) =>
              normalizeSearch(i.name) === normalizeSearch(institutionQuery) ||
              (i.shortName && normalizeSearch(i.shortName) === normalizeSearch(institutionQuery)),
          )
        : undefined;

      const orderedPool = new Set<string>();
      if (matchedInst) {
        for (const d of matchedInst.departments) orderedPool.add(d);
      }
      for (const d of catConfig.defaultDepartments) orderedPool.add(d);
      for (const inst of all) {
        for (const d of inst.departments) orderedPool.add(d);
      }

      const queryNorm = normalizeSearch(q);
      const items = Array.from(orderedPool)
        .map((d) => ({ name: d, score: scoreMatch(queryNorm, d, null) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((x) => x.name);

      res.json({ items });
    }),
  );

  const requestInstitutionSchema = z
    .object({
      category: categoryEnum,
      name: z.string().trim().min(3, 'Enter the full institution name').max(150),
      requesterEmail: z.string().trim().email().max(200).optional(),
      notes: z.string().trim().max(500).optional(),
    })
    .strict();

  // Request-to-add queue for missing institutions (never treated as verified until admin approves)
  router.post(
    '/institutions/request',
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = requestInstitutionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid institution request',
          },
        });
        return;
      }

      if (!prisma?.institutionRequest?.create) {
        res.status(201).json({ ok: true, status: 'pending' });
        return;
      }

      const created = await prisma.institutionRequest.create({
        data: {
          category: parsed.data.category,
          name: parsed.data.name,
          requesterEmail: parsed.data.requesterEmail ?? null,
          requesterUserId: req.user?.id ?? null,
          notes: parsed.data.notes ?? null,
          status: 'pending',
        },
        select: { id: true, category: true, name: true, status: true, createdAt: true },
      });

      res.status(201).json(created);
    }),
  );

  return router;
}
