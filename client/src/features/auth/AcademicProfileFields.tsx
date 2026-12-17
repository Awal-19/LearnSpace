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
import { cn } from '../../design';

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

const CUSTOM_VALUE = '__custom__';

const selectClass =
  'h-10 w-full rounded-full border border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] px-4 text-sm text-fg shadow-sm focus:border-primary-500 focus:outline-none';
const inputClass =
  'h-10 w-full rounded-full border border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] px-4 text-sm text-fg placeholder:text-muted shadow-sm focus:border-primary-500 focus:outline-none';

export function AcademicProfileFields({
  values,
  onChange,
  compact = false,
  showCategorySelect = true,
}: AcademicProfileFieldsProps) {
  const category = values.learnerType || 'university';
  const country = values.country || 'Ghana';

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

  const countries = catalogQuery.data?.countries ?? FALLBACK_COUNTRIES;

  const matchingInstitutions = useMemo(() => {
    const all = catalogQuery.data?.institutions ?? [];
    return all.filter(
      (inst) => inst.category === category && inst.country.toLowerCase() === country.toLowerCase(),
    );
  }, [catalogQuery.data?.institutions, category, country]);

  const selectedCatalogInst = useMemo(
    () =>
      matchingInstitutions.find(
        (i) => i.name.toLowerCase() === values.institutionName.trim().toLowerCase(),
      ) ?? null,
    [matchingInstitutions, values.institutionName],
  );

  const levelOptions = useMemo(
    () =>
      selectedCatalogInst?.levels?.length
        ? selectedCatalogInst.levels
        : categoryConfig.defaultLevels,
    [selectedCatalogInst, categoryConfig],
  );

  const periodOptions = useMemo(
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

  const isKnownInstitution = Boolean(selectedCatalogInst);
  const instSelectValue =
    values.institutionName && isKnownInstitution
      ? selectedCatalogInst!.name
      : values.institutionName
        ? CUSTOM_VALUE
        : '';

  const isKnownCountry = countries.some(
    (c) => c.toLowerCase() === country.toLowerCase() && c !== 'Other',
  );
  const countrySelectValue = isKnownCountry ? country : 'Other';

  const handleCategoryChange = (nextCategory: InstitutionCategory) => {
    const nextCfg =
      catalogQuery.data?.categories?.find((c) => c.id === nextCategory) ??
      FALLBACK_CATEGORY_CONFIGS[nextCategory];
    onChange({
      learnerType: nextCategory,
      institutionName: '',
      department: '',
      programme: '',
      level: nextCfg.defaultLevels[0] ?? '',
      academicPeriod: nextCfg.defaultPeriods[0] ?? '',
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

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-fg">Country</span>
          <select
            aria-label="Country"
            value={countrySelectValue}
            onChange={(e) => {
              const val = e.target.value;
              onChange({
                country: val === 'Other' ? '' : val,
                institutionName: '',
              });
            }}
            className={selectClass}
          >
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          {countrySelectValue === 'Other' ? (
            <input
              type="text"
              aria-label="Enter country"
              value={values.country}
              onChange={(e) => onChange({ country: e.target.value })}
              placeholder="Enter your country"
              className={cn(inputClass, 'mt-1.5')}
            />
          ) : null}
        </label>

        <label className="block space-y-1 text-xs">
          <span className="font-medium text-fg">{categoryConfig.institutionLabel}</span>
          {matchingInstitutions.length > 0 ? (
            <>
              <select
                aria-label={categoryConfig.institutionLabel}
                value={instSelectValue}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === CUSTOM_VALUE) {
                    onChange({ institutionName: '' });
                  } else {
                    onChange({ institutionName: val });
                  }
                }}
                className={selectClass}
              >
                <option value="">Select {categoryConfig.institutionLabel.toLowerCase()}...</option>
                {matchingInstitutions.map((inst) => (
                  <option key={inst.id} value={inst.name}>
                    {inst.name}
                  </option>
                ))}
                <option value={CUSTOM_VALUE}>Other (enter manually)</option>
              </select>
              {instSelectValue === CUSTOM_VALUE ||
              (!instSelectValue && values.institutionName !== '') ? (
                <input
                  type="text"
                  aria-label={`Custom ${categoryConfig.institutionLabel}`}
                  value={values.institutionName}
                  onChange={(e) => onChange({ institutionName: e.target.value })}
                  placeholder={categoryConfig.institutionPlaceholder}
                  className={cn(inputClass, 'mt-1.5')}
                />
              ) : null}
            </>
          ) : (
            <input
              type="text"
              aria-label={categoryConfig.institutionLabel}
              value={values.institutionName}
              onChange={(e) => onChange({ institutionName: e.target.value })}
              placeholder={categoryConfig.institutionPlaceholder}
              className={inputClass}
            />
          )}
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-fg">{categoryConfig.programmeLabel}</span>
          <input
            type="text"
            list={`prog-list-${category}`}
            aria-label={categoryConfig.programmeLabel}
            value={values.programme}
            onChange={(e) => onChange({ programme: e.target.value })}
            placeholder={categoryConfig.programmePlaceholder}
            className={inputClass}
          />
          <datalist id={`prog-list-${category}`}>
            {programmeSuggestions.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>

        {categoryConfig.showDepartment ? (
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-fg">{categoryConfig.departmentLabel}</span>
            <input
              type="text"
              list={`dept-list-${category}`}
              aria-label={categoryConfig.departmentLabel}
              value={values.department}
              onChange={(e) => onChange({ department: e.target.value })}
              placeholder={categoryConfig.departmentPlaceholder}
              className={inputClass}
            />
            <datalist id={`dept-list-${category}`}>
              {departmentSuggestions.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </label>
        ) : null}

        <label className="block space-y-1 text-xs">
          <span className="font-medium text-fg">{categoryConfig.levelLabel}</span>
          <select
            aria-label={categoryConfig.levelLabel}
            value={
              levelOptions.includes(values.level) ? values.level : values.level ? CUSTOM_VALUE : ''
            }
            onChange={(e) => {
              const val = e.target.value;
              onChange({ level: val === CUSTOM_VALUE ? '' : val });
            }}
            className={selectClass}
          >
            <option value="">Select {categoryConfig.levelLabel.toLowerCase()}...</option>
            {levelOptions.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
            <option value={CUSTOM_VALUE}>Other</option>
          </select>
        </label>

        {categoryConfig.showAcademicPeriod ? (
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-fg">{categoryConfig.periodLabel}</span>
            <select
              aria-label={categoryConfig.periodLabel}
              value={
                periodOptions.includes(values.academicPeriod)
                  ? values.academicPeriod
                  : values.academicPeriod
                    ? CUSTOM_VALUE
                    : ''
              }
              onChange={(e) => {
                const val = e.target.value;
                onChange({ academicPeriod: val === CUSTOM_VALUE ? '' : val });
              }}
              className={selectClass}
            >
              <option value="">Select {categoryConfig.periodLabel.toLowerCase()}...</option>
              {periodOptions.map((per) => (
                <option key={per} value={per}>
                  {per}
                </option>
              ))}
              <option value={CUSTOM_VALUE}>Other</option>
            </select>
          </label>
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
