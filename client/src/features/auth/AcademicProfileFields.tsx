import { useCallback, useMemo } from 'react';
import {
  FALLBACK_CATEGORY_CONFIGS,
  getInstitutionCategoryConfig,
  INSTITUTION_CATEGORIES,
  POSTGRADUATE_LEVELS,
  searchDepartments,
  searchInstitutions,
  searchProgrammes,
  UNDERGRADUATE_LEVELS,
  type InstitutionCategory,
  type UniversityStudyLevel,
} from '../../app/institutionCatalog';
import { cn } from '../../design';
import { SearchableCombobox, type SearchableOption } from '../profile/SearchableCombobox';

export interface AcademicProfileFieldValues {
  learnerType: InstitutionCategory;
  institutionName: string;
  department: string;
  programme: string;
  level: string;
  academicPeriod: string;
}

interface AcademicProfileFieldsProps {
  values: AcademicProfileFieldValues;
  universityStudyLevel?: UniversityStudyLevel | null;
  onChange: (patch: Partial<AcademicProfileFieldValues>) => void;
  compact?: boolean;
  showCategorySelect?: boolean;
}

const selectClass =
  'h-11 w-full rounded-full border border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] px-4 text-sm text-fg shadow-sm focus:border-primary-500 focus:outline-none';

export function AcademicProfileFields({
  values,
  universityStudyLevel,
  onChange,
  compact = false,
  showCategorySelect = true,
}: AcademicProfileFieldsProps) {
  const category = values.learnerType || 'university';
  const categoryConfig = useMemo(() => getInstitutionCategoryConfig(category), [category]);

  const levelOptions = useMemo(() => {
    if (category === 'university') {
      return universityStudyLevel === 'postgraduate' ? POSTGRADUATE_LEVELS : UNDERGRADUATE_LEVELS;
    }
    return categoryConfig.defaultLevels;
  }, [category, universityStudyLevel, categoryConfig.defaultLevels]);

  const fetchInstitutions = useCallback(
    async (query: string): Promise<SearchableOption[]> => {
      const { items } = await searchInstitutions({ category, q: query, limit: 20 });
      return items.map((inst) => ({
        value: inst.name,
        label: inst.name,
        sublabel: inst.shortName,
      }));
    },
    [category],
  );

  const fetchProgrammes = useCallback(
    async (query: string): Promise<SearchableOption[]> => {
      const { items } = await searchProgrammes({
        category,
        institution: values.institutionName,
        q: query,
        limit: 20,
      });
      return items.map((p) => ({ value: p, label: p }));
    },
    [category, values.institutionName],
  );

  const fetchDepartments = useCallback(
    async (query: string): Promise<SearchableOption[]> => {
      const { items } = await searchDepartments({
        category,
        institution: values.institutionName,
        q: query,
        limit: 20,
      });
      return items.map((d) => ({ value: d, label: d }));
    },
    [category, values.institutionName],
  );

  const handleCategoryChange = (nextCategory: InstitutionCategory) => {
    onChange({
      learnerType: nextCategory,
      institutionName: '',
      department: '',
      programme: '',
      level: '',
      academicPeriod: '',
    });
  };

  return (
    <div className={cn('space-y-4', compact && 'space-y-3')}>
      <div className="grid gap-4 sm:grid-cols-2">
        {showCategorySelect ? (
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-fg">Institution Category</span>
            <select
              aria-label="Institution Category"
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value as InstitutionCategory)}
              className={selectClass}
            >
              {INSTITUTION_CATEGORIES.map((id) => (
                <option key={id} value={id}>
                  {FALLBACK_CATEGORY_CONFIGS[id].label}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {category === 'university' ? (
          <div className="space-y-1 text-xs">
            <span className="block font-medium text-fg">University Study Level</span>
            <div
              aria-label="University Study Level"
              className="flex h-11 items-center rounded-full border border-[rgb(var(--glass-border))] bg-surface2/60 px-4 text-sm font-medium text-fg opacity-85"
              title="Set during account registration"
            >
              {universityStudyLevel === 'postgraduate'
                ? 'Postgraduate'
                : universityStudyLevel === 'undergraduate'
                  ? 'Undergraduate'
                  : 'Undergraduate'}
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <SearchableCombobox
          label={categoryConfig.institutionLabel}
          value={values.institutionName}
          onChange={(institutionName) => onChange({ institutionName })}
          fetchOptions={fetchInstitutions}
          placeholder={`Search or type ${categoryConfig.institutionLabel.toLowerCase()}...`}
          emptyMessage={`No matching ${categoryConfig.institutionLabel.toLowerCase()} found.`}
        />

        <SearchableCombobox
          label={categoryConfig.programmeLabel}
          value={values.programme}
          onChange={(programme) => onChange({ programme })}
          fetchOptions={fetchProgrammes}
          placeholder={`Search or type ${categoryConfig.programmeLabel.toLowerCase()}...`}
          emptyMessage="No matching programme found."
        />

        {categoryConfig.showDepartment ? (
          <SearchableCombobox
            label={categoryConfig.departmentLabel}
            value={values.department}
            onChange={(department) => onChange({ department })}
            fetchOptions={fetchDepartments}
            placeholder={`Search or type ${categoryConfig.departmentLabel.toLowerCase()}...`}
            emptyMessage="No matching department found."
          />
        ) : null}

        <label className="block space-y-1 text-xs">
          <span className="font-medium text-fg">{categoryConfig.levelLabel}</span>
          <select
            aria-label={categoryConfig.levelLabel}
            value={
              levelOptions.includes(values.level) ? values.level : values.level ? '__custom__' : ''
            }
            onChange={(e) => {
              const val = e.target.value;
              onChange({ level: val === '__custom__' ? '' : val });
            }}
            className={selectClass}
          >
            <option value="">Select {categoryConfig.levelLabel.toLowerCase()}...</option>
            {levelOptions.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </select>
        </label>

        {category === 'university' ? (
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-fg">{categoryConfig.periodLabel}</span>
            <select
              aria-label={categoryConfig.periodLabel}
              value={values.academicPeriod}
              onChange={(e) => onChange({ academicPeriod: e.target.value })}
              className={selectClass}
            >
              <option value="">Select semester...</option>
              <option value="Semester 1">Semester 1</option>
              <option value="Semester 2">Semester 2</option>
              <option value="Trimester 1">Trimester 1</option>
              <option value="Trimester 2">Trimester 2</option>
              <option value="Trimester 3">Trimester 3</option>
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
