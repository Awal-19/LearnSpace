import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import {
  FALLBACK_CATEGORY_CONFIGS,
  FALLBACK_COUNTRIES,
  fetchInstitutionCatalog,
  getInstitutionCategoryConfig,
  INSTITUTION_CATEGORIES,
  type InstitutionCategory,
} from '../../app/institutionCatalog';
import { cn, Input } from '../../design';

export interface AcademicProfileFieldValues {
  learnerType: InstitutionCategory;
  country: string;
  institutionName: string;
  department: string;
  programme: string;
  level: string;
  academicPeriod: string;
}

interface AcademicProfileFieldsProps {
  values: AcademicProfileFieldValues;
  onChange: (patch: Partial<AcademicProfileFieldValues>) => void;
  compact?: boolean;
  showCategorySelect?: boolean;
}

const selectClass =
  'h-10 w-full rounded-full border border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] px-4 text-sm text-fg shadow-sm focus:border-primary-500 focus:outline-none';

export function AcademicProfileFields({
  values,
  onChange,
  compact = false,
  showCategorySelect = true,
}: AcademicProfileFieldsProps) {
  const category = values.learnerType || 'university';
  const country = values.country || '';

  const catalogQuery = useQuery({
    queryKey: ['institutions-catalog'],
    queryFn: () => fetchInstitutionCatalog(),
    staleTime: 10 * 60_000,
    retry: 1,
  });

  const categoryConfig = useMemo(() => {
    const fromApi = catalogQuery.data?.categories?.find((c) => c.id === category);
    return fromApi ?? getInstitutionCategoryConfig(category);
  }, [catalogQuery.data?.categories, category]);

  const countries = useMemo(
    () => (catalogQuery.data?.countries ?? FALLBACK_COUNTRIES).filter((c) => c !== 'Other'),
    [catalogQuery.data?.countries],
  );

  const matchingInstitutions = useMemo(() => {
    const all = catalogQuery.data?.institutions ?? [];
    return all.filter(
      (inst) =>
        inst.category === category &&
        (!country.trim() || inst.country.toLowerCase() === country.trim().toLowerCase()),
    );
  }, [catalogQuery.data?.institutions, category, country]);

  const selectedCatalogInst = useMemo(
    () =>
      matchingInstitutions.find(
        (i) => i.name.toLowerCase() === values.institutionName.trim().toLowerCase(),
      ) ?? null,
    [matchingInstitutions, values.institutionName],
  );

  const levelSuggestions = useMemo(
    () =>
      selectedCatalogInst?.levels?.length
        ? selectedCatalogInst.levels
        : categoryConfig.defaultLevels,
    [selectedCatalogInst, categoryConfig],
  );

  const periodSuggestions = useMemo(
    () =>
      selectedCatalogInst?.periods?.length
        ? selectedCatalogInst.periods
        : categoryConfig.defaultPeriods,
    [selectedCatalogInst, categoryConfig],
  );

  const departmentSuggestions = useMemo(
    () =>
      selectedCatalogInst?.departments?.length
        ? selectedCatalogInst.departments
        : categoryConfig.defaultDepartments,
    [selectedCatalogInst, categoryConfig],
  );

  const programmeSuggestions = useMemo(
    () =>
      selectedCatalogInst?.programmes?.length
        ? selectedCatalogInst.programmes
        : categoryConfig.defaultProgrammes,
    [selectedCatalogInst, categoryConfig],
  );

  const handleCategoryChange = (nextCategory: InstitutionCategory) => {
    onChange({
      learnerType: nextCategory,
    });
  };

  return (
    <div className={cn('space-y-3', compact && 'space-y-2.5')}>
      {showCategorySelect ? (
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-fg">Institution Category</span>
          <select
            aria-label="Institution Category"
            value={category}
            onChange={(e) => handleCategoryChange(e.target.value as InstitutionCategory)}
            className={selectClass}
          >
            {INSTITUTION_CATEGORIES.map((id) => {
              const cfg =
                catalogQuery.data?.categories?.find((c) => c.id === id) ??
                FALLBACK_CATEGORY_CONFIGS[id];
              return (
                <option key={id} value={id}>
                  {cfg.label}
                </option>
              );
            })}
          </select>
          <p className="px-1 text-[11px] text-muted">{categoryConfig.description}</p>
        </label>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Input
            label="Country"
            list={`country-list-${category}`}
            value={values.country}
            onChange={(e) => onChange({ country: e.target.value })}
            placeholder="e.g. Ghana"
          />
          <datalist id={`country-list-${category}`}>
            {countries.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>

        <div>
          <Input
            label={categoryConfig.institutionLabel}
            list={`inst-list-${category}`}
            value={values.institutionName}
            onChange={(e) => onChange({ institutionName: e.target.value })}
            placeholder={categoryConfig.institutionPlaceholder}
          />
          <datalist id={`inst-list-${category}`}>
            {matchingInstitutions.map((inst) => (
              <option key={inst.id} value={inst.name} />
            ))}
          </datalist>
        </div>

        <div>
          <Input
            label={categoryConfig.programmeLabel}
            list={`prog-list-${category}`}
            value={values.programme}
            onChange={(e) => onChange({ programme: e.target.value })}
            placeholder={categoryConfig.programmePlaceholder}
          />
          <datalist id={`prog-list-${category}`}>
            {programmeSuggestions.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </div>

        {categoryConfig.showDepartment ? (
          <div>
            <Input
              label={categoryConfig.departmentLabel}
              list={`dept-list-${category}`}
              value={values.department}
              onChange={(e) => onChange({ department: e.target.value })}
              placeholder={categoryConfig.departmentPlaceholder}
            />
            <datalist id={`dept-list-${category}`}>
              {departmentSuggestions.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>
        ) : null}

        <div>
          <Input
            label={categoryConfig.levelLabel}
            list={`level-list-${category}`}
            value={values.level}
            onChange={(e) => onChange({ level: e.target.value })}
            placeholder={levelSuggestions[0] ?? 'e.g. Year 1 / Level 100'}
          />
          <datalist id={`level-list-${category}`}>
            {levelSuggestions.map((lvl) => (
              <option key={lvl} value={lvl} />
            ))}
          </datalist>
        </div>

        {categoryConfig.showAcademicPeriod ? (
          <div>
            <Input
              label={categoryConfig.periodLabel}
              list={`period-list-${category}`}
              value={values.academicPeriod}
              onChange={(e) => onChange({ academicPeriod: e.target.value })}
              placeholder={periodSuggestions[0] ?? 'e.g. Semester 1'}
            />
            <datalist id={`period-list-${category}`}>
              {periodSuggestions.map((per) => (
                <option key={per} value={per} />
              ))}
            </datalist>
          </div>
        ) : null}
      </div>

      {categoryConfig.hasPracticalTraining && categoryConfig.practicalTrainingLabel ? (
        <p className="px-1 text-[11px] text-muted">
          Includes support for{' '}
          <span className="font-medium text-fg">{categoryConfig.practicalTrainingLabel}</span> and
          programme-tailored AWAL coaching.
        </p>
      ) : null}
    </div>
  );
}
