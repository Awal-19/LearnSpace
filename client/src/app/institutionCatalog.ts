import { request } from '../lib/apiClient';

export const INSTITUTION_CATEGORIES = [
  'university',
  'shs',
  'teacher_training',
  'nursing_training',
  'midwifery_training',
  'health_training',
  'other_college',
] as const;

export type InstitutionCategory = (typeof INSTITUTION_CATEGORIES)[number];
export type UniversityStudyLevel = 'undergraduate' | 'postgraduate';

export const UNDERGRADUATE_LEVELS: readonly string[] = [
  'Level 100',
  'Level 200',
  'Level 300',
  'Level 400',
  'Level 500',
  'Level 600',
];

export const POSTGRADUATE_LEVELS: readonly string[] = [
  'Postgraduate Diploma',
  'Masters Year 1',
  'Masters Year 2',
  'MPhil',
  'PhD',
];

export interface InstitutionCategoryConfig {
  id: InstitutionCategory;
  label: string;
  shortLabel: string;
  description: string;
  isShs: boolean;
  isTertiary: boolean;
  institutionLabel: string;
  institutionPlaceholder: string;
  departmentLabel: string;
  departmentPlaceholder: string;
  showDepartment: boolean;
  programmeLabel: string;
  programmePlaceholder: string;
  levelLabel: string;
  periodLabel: string;
  showAcademicPeriod: boolean;
  studentIdLabel: string;
  showStudentId: boolean;
  showGpa: boolean;
  showCourseCode: boolean;
  showCreditHours: boolean;
  hasPracticalTraining: boolean;
  practicalTrainingLabel: string | null;
  defaultLevels: readonly string[];
  defaultPeriods: readonly string[];
  defaultDepartments: readonly string[];
  defaultProgrammes: readonly string[];
}

export interface CatalogInstitution {
  id: string;
  category: InstitutionCategory;
  country: string;
  name: string;
  shortName: string | null;
  departments: readonly string[];
  programmes: readonly string[];
  levels: readonly string[];
  periods: readonly string[];
  isCustom?: boolean;
}

export interface InstitutionCatalogResponse {
  categories: InstitutionCategoryConfig[];
  countries: string[];
  institutions: CatalogInstitution[];
}

export const FALLBACK_COUNTRIES: readonly string[] = [
  'Ghana',
  'Nigeria',
  'Kenya',
  'South Africa',
  'United Kingdom',
  'United States',
  'Canada',
  'Other',
];

export const FALLBACK_CATEGORY_CONFIGS: Record<InstitutionCategory, InstitutionCategoryConfig> = {
  university: {
    id: 'university',
    label: 'University',
    shortLabel: 'University',
    description: 'Undergraduate, postgraduate, and degree-awarding university programmes.',
    isShs: false,
    isTertiary: true,
    institutionLabel: 'University',
    institutionPlaceholder: 'e.g. University of Cape Coast',
    departmentLabel: 'Faculty / Department',
    departmentPlaceholder: 'e.g. Faculty of Science / Computer Science',
    showDepartment: true,
    programmeLabel: 'Programme of Study',
    programmePlaceholder: 'e.g. BSc Computer Science',
    levelLabel: 'Academic Level',
    periodLabel: 'Semester',
    showAcademicPeriod: true,
    studentIdLabel: 'Student ID',
    showStudentId: true,
    showGpa: true,
    showCourseCode: true,
    showCreditHours: true,
    hasPracticalTraining: false,
    practicalTrainingLabel: null,
    defaultLevels: [
      'Level 100',
      'Level 200',
      'Level 300',
      'Level 400',
      'Level 500',
      'Postgraduate',
    ],
    defaultPeriods: ['Semester 1', 'Semester 2'],
    defaultDepartments: [
      'Faculty of Science',
      'School of Business',
      'Faculty of Arts & Humanities',
      'Faculty of Engineering',
    ],
    defaultProgrammes: [
      'BSc Computer Science',
      'BSc Information Technology',
      'BCom Accounting',
      'BA Economics',
      'BSc Nursing',
    ],
  },
  shs: {
    id: 'shs',
    label: 'Senior High School (SHS)',
    shortLabel: 'SHS',
    description: 'SHS 1–3 subjects, class notes, and WASSCE curriculum preparation.',
    isShs: true,
    isTertiary: false,
    institutionLabel: 'Senior High School',
    institutionPlaceholder: 'e.g. Prempeh College or Wesley Girls High School',
    departmentLabel: 'Department / Track',
    departmentPlaceholder: 'e.g. General Science',
    showDepartment: false,
    programmeLabel: 'SHS Programme',
    programmePlaceholder: 'e.g. General Science',
    levelLabel: 'SHS Form / Year',
    periodLabel: 'Term',
    showAcademicPeriod: true,
    studentIdLabel: 'Index / Student ID (optional)',
    showStudentId: false,
    showGpa: false,
    showCourseCode: false,
    showCreditHours: false,
    hasPracticalTraining: false,
    practicalTrainingLabel: null,
    defaultLevels: ['SHS 1', 'SHS 2', 'SHS 3'],
    defaultPeriods: ['Term 1', 'Term 2', 'Term 3'],
    defaultDepartments: [],
    defaultProgrammes: [
      'General Science',
      'General Arts',
      'Business',
      'Agricultural Science',
      'Home Economics',
      'Visual Arts',
      'Technical',
    ],
  },
  teacher_training: {
    id: 'teacher_training',
    label: 'Teacher Training College',
    shortLabel: 'Teacher College',
    description: 'Colleges of Education with pedagogy, curriculum, and teaching practice.',
    isShs: false,
    isTertiary: true,
    institutionLabel: 'College of Education',
    institutionPlaceholder: 'e.g. Wesley College of Education',
    departmentLabel: 'Department / Specialism',
    departmentPlaceholder: 'e.g. Mathematics & ICT Education',
    showDepartment: true,
    programmeLabel: 'Education Programme',
    programmePlaceholder: 'e.g. B.Ed Primary Education',
    levelLabel: 'Year / Level',
    periodLabel: 'Semester',
    showAcademicPeriod: true,
    studentIdLabel: 'Trainee Index / ID',
    showStudentId: true,
    showGpa: true,
    showCourseCode: true,
    showCreditHours: true,
    hasPracticalTraining: true,
    practicalTrainingLabel: 'Teaching Practice (STS)',
    defaultLevels: [
      'Year 1 (Level 100)',
      'Year 2 (Level 200)',
      'Year 3 (Level 300)',
      'Year 4 (Level 400)',
    ],
    defaultPeriods: ['Semester 1', 'Semester 2', 'Supported Teaching in Schools (STS)'],
    defaultDepartments: [
      'Education Studies & Pedagogy',
      'Mathematics & ICT Education',
      'Science Education',
      'Languages Education',
    ],
    defaultProgrammes: [
      'B.Ed Early Grade Education',
      'B.Ed Primary Education',
      'B.Ed Junior High School (JHS) Education',
      'B.Ed Mathematics & Science',
    ],
  },
  nursing_training: {
    id: 'nursing_training',
    label: 'Nursing Training College',
    shortLabel: 'Nursing College',
    description: 'General, community, and mental health nursing with clinical practice.',
    isShs: false,
    isTertiary: true,
    institutionLabel: 'Nursing Training College',
    institutionPlaceholder: 'e.g. Nursing and Midwifery Training College, Korle-Bu',
    departmentLabel: 'Nursing Track / Unit',
    departmentPlaceholder: 'e.g. General Nursing',
    showDepartment: true,
    programmeLabel: 'Nursing Programme',
    programmePlaceholder: 'e.g. Registered General Nursing (RGN)',
    levelLabel: 'Year / Level',
    periodLabel: 'Semester / Clinical Block',
    showAcademicPeriod: true,
    studentIdLabel: 'Trainee Index / NMC ID',
    showStudentId: true,
    showGpa: true,
    showCourseCode: true,
    showCreditHours: true,
    hasPracticalTraining: true,
    practicalTrainingLabel: 'Clinical Practice & Ward Rotation',
    defaultLevels: ['Year 1', 'Year 2', 'Year 3', 'Post-Basic / Top-Up'],
    defaultPeriods: ['Semester 1', 'Semester 2', 'Clinical Rotation'],
    defaultDepartments: [
      'General Nursing',
      'Community Health Nursing',
      'Mental Health Nursing',
      'Basic Medical Sciences',
    ],
    defaultProgrammes: [
      'Registered General Nursing (RGN)',
      'Registered Community Nursing (RCN)',
      'Registered Mental Health Nursing (RMN)',
      'Nurse Assistant Clinical (NAC)',
    ],
  },
  midwifery_training: {
    id: 'midwifery_training',
    label: 'Midwifery Training College',
    shortLabel: 'Midwifery College',
    description: 'Maternal, neonatal, reproductive health, and midwifery clinical rotations.',
    isShs: false,
    isTertiary: true,
    institutionLabel: 'Midwifery Training College',
    institutionPlaceholder: 'e.g. Midwifery Training School, Kumasi',
    departmentLabel: 'Midwifery Unit / Track',
    departmentPlaceholder: 'e.g. Maternal & Neonatal Health',
    showDepartment: true,
    programmeLabel: 'Midwifery Programme',
    programmePlaceholder: 'e.g. Diploma in Registered Midwifery (RM)',
    levelLabel: 'Year / Level',
    periodLabel: 'Semester / Clinical Block',
    showAcademicPeriod: true,
    studentIdLabel: 'Trainee Index / NMC ID',
    showStudentId: true,
    showGpa: true,
    showCourseCode: true,
    showCreditHours: true,
    hasPracticalTraining: true,
    practicalTrainingLabel: 'Midwifery Clinical Practice',
    defaultLevels: ['Year 1', 'Year 2', 'Year 3', 'Post-Basic Midwifery'],
    defaultPeriods: ['Semester 1', 'Semester 2', 'Labour & Antenatal Rotation'],
    defaultDepartments: ['Registered Midwifery', 'Post-Basic Midwifery', 'Maternal & Child Health'],
    defaultProgrammes: [
      'Diploma in Registered Midwifery (RM)',
      'Post-Basic Registered Midwifery',
      'BSc Midwifery',
    ],
  },
  health_training: {
    id: 'health_training',
    label: 'Other Health Training Institution',
    shortLabel: 'Health College',
    description:
      'Allied health, physician assistantship, lab science, pharmacy, and public health.',
    isShs: false,
    isTertiary: true,
    institutionLabel: 'Health Training Institution',
    institutionPlaceholder: 'e.g. College of Health and Well-Being, Kintampo',
    departmentLabel: 'Allied Health Department',
    departmentPlaceholder: 'e.g. Medical Laboratory Technology',
    showDepartment: true,
    programmeLabel: 'Health Programme',
    programmePlaceholder: 'e.g. Medical Laboratory Technology',
    levelLabel: 'Year / Level',
    periodLabel: 'Semester / Practical Block',
    showAcademicPeriod: true,
    studentIdLabel: 'Trainee Index / Student ID',
    showStudentId: true,
    showGpa: true,
    showCourseCode: true,
    showCreditHours: true,
    hasPracticalTraining: true,
    practicalTrainingLabel: 'Clinical / Field Practical',
    defaultLevels: ['Year 1', 'Year 2', 'Year 3', 'Year 4'],
    defaultPeriods: ['Semester 1', 'Semester 2', 'Field / Clinical Practical'],
    defaultDepartments: [
      'Clinical & Physician Assistantship',
      'Medical Laboratory Sciences',
      'Pharmacy Technology',
      'Public & Environmental Health',
    ],
    defaultProgrammes: [
      'Physician Assistantship (Medical)',
      'Medical Laboratory Technology',
      'Dispensing / Pharmacy Technology',
      'Disease Control & Surveillance',
      'Nutrition & Dietetics',
    ],
  },
  other_college: {
    id: 'other_college',
    label: 'Other Tertiary / Professional College',
    shortLabel: 'College',
    description:
      'Technical institutes, polytechnics, journalism, maritime, and professional colleges.',
    isShs: false,
    isTertiary: true,
    institutionLabel: 'College / Institute',
    institutionPlaceholder: 'e.g. Accra Technical University or UniMAC',
    departmentLabel: 'Faculty / Department (optional)',
    departmentPlaceholder: 'e.g. Department of Engineering',
    showDepartment: true,
    programmeLabel: 'Programme / Course of Study',
    programmePlaceholder: 'e.g. HND Electrical Engineering',
    levelLabel: 'Year / Level',
    periodLabel: 'Semester / Term',
    showAcademicPeriod: true,
    studentIdLabel: 'Student / Index ID',
    showStudentId: true,
    showGpa: true,
    showCourseCode: true,
    showCreditHours: true,
    hasPracticalTraining: true,
    practicalTrainingLabel: 'Industrial / Practical Attachment',
    defaultLevels: [
      'Year 1',
      'Year 2',
      'Year 3',
      'Level 100',
      'Level 200',
      'Level 300',
      'Level 400',
    ],
    defaultPeriods: [
      'Semester 1',
      'Semester 2',
      'Trimester 1',
      'Trimester 2',
      'Trimester 3',
      'Industrial Attachment',
    ],
    defaultDepartments: [
      'Engineering & Applied Technology',
      'Business & Management',
      'Media & Communication',
      'Computing & Information Systems',
    ],
    defaultProgrammes: [
      'HND Accountancy',
      'HND Computer Science',
      'HND Electrical Engineering',
      'Diploma in Journalism & Media Studies',
    ],
  },
};

export function getInstitutionCategoryConfig(category?: string | null): InstitutionCategoryConfig {
  if (category && (INSTITUTION_CATEGORIES as readonly string[]).includes(category)) {
    return FALLBACK_CATEGORY_CONFIGS[category as InstitutionCategory];
  }
  return FALLBACK_CATEGORY_CONFIGS.university;
}

export async function fetchInstitutionCatalog(params?: {
  category?: InstitutionCategory;
  country?: string;
}): Promise<InstitutionCatalogResponse> {
  const sp = new URLSearchParams();
  if (params?.category) sp.set('category', params.category);
  if (params?.country) sp.set('country', params.country);
  const qs = sp.toString();
  return request<InstitutionCatalogResponse>(`/institutions/catalog${qs ? `?${qs}` : ''}`, {
    auth: false,
  });
}

export async function searchInstitutions(params: {
  category: InstitutionCategory;
  q?: string;
  limit?: number;
}): Promise<{ items: CatalogInstitution[]; total: number }> {
  const sp = new URLSearchParams();
  sp.set('category', params.category);
  if (params.q?.trim()) sp.set('q', params.q.trim());
  if (params.limit) sp.set('limit', String(params.limit));
  return request<{ items: CatalogInstitution[]; total: number }>(
    `/institutions/search?${sp.toString()}`,
    { auth: false },
  );
}

export async function searchProgrammes(params: {
  category: InstitutionCategory;
  institution?: string;
  q?: string;
  limit?: number;
}): Promise<{ items: string[] }> {
  const sp = new URLSearchParams();
  sp.set('category', params.category);
  if (params.institution?.trim()) sp.set('institution', params.institution.trim());
  if (params.q?.trim()) sp.set('q', params.q.trim());
  if (params.limit) sp.set('limit', String(params.limit));
  return request<{ items: string[] }>(`/institutions/programmes?${sp.toString()}`, {
    auth: false,
  });
}

export async function searchDepartments(params: {
  category: InstitutionCategory;
  institution?: string;
  q?: string;
  limit?: number;
}): Promise<{ items: string[] }> {
  const sp = new URLSearchParams();
  sp.set('category', params.category);
  if (params.institution?.trim()) sp.set('institution', params.institution.trim());
  if (params.q?.trim()) sp.set('q', params.q.trim());
  if (params.limit) sp.set('limit', String(params.limit));
  return request<{ items: string[] }>(`/institutions/departments?${sp.toString()}`, {
    auth: false,
  });
}

export async function requestMissingInstitution(body: {
  category: InstitutionCategory;
  name: string;
  requesterEmail?: string;
  notes?: string;
}): Promise<{ id: string; category: InstitutionCategory; name: string; status: string }> {
  return request('/institutions/request', {
    method: 'POST',
    body,
    auth: false,
  });
}
