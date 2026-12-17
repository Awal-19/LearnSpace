import type { LearnerType, PrismaClient } from '@prisma/client';
import { buildGhanaSeededInstitutions } from './ghanaInstitutionsData';

export const INSTITUTION_CATEGORIES: readonly LearnerType[] = [
  'university',
  'shs',
  'teacher_training',
  'nursing_training',
  'midwifery_training',
  'health_training',
  'other_college',
] as const;

export type InstitutionCategory = LearnerType;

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

export interface SeededInstitution {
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

export const SUPPORTED_COUNTRIES: readonly string[] = [
  'Ghana',
  'Nigeria',
  'Kenya',
  'South Africa',
  'United Kingdom',
  'United States',
  'Canada',
  'Other',
];

export const INSTITUTION_CATEGORY_CONFIGS: Record<InstitutionCategory, InstitutionCategoryConfig> =
  {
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
        'School of Medicine & Health Sciences',
        'Faculty of Education',
        'Faculty of Law',
      ],
      defaultProgrammes: [
        'BSc Computer Science',
        'BSc Information Technology',
        'BCom / BSc Accounting & Finance',
        'BSc Nursing',
        'BA Economics',
        'BEd Science / Mathematics',
        'LLB Law',
        'MBChB Medicine & Surgery',
      ],
    },
    shs: {
      id: 'shs',
      label: 'Senior High School (SHS)',
      shortLabel: 'SHS',
      description: 'SHS 1â€“3 subjects, class notes, and WASSCE / GES curriculum preparation.',
      isShs: true,
      isTertiary: false,
      institutionLabel: 'Senior High School',
      institutionPlaceholder: 'e.g. Prempeh College or Wesley Girls High School',
      departmentLabel: 'Department / Track',
      departmentPlaceholder: 'e.g. Science Department',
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
      defaultDepartments: [
        'General Science',
        'General Arts',
        'Business',
        'Home Economics',
        'Visual Arts',
      ],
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
      description: 'Colleges of Education with education courses, pedagogy, and teaching practice.',
      isShs: false,
      isTertiary: true,
      institutionLabel: 'College of Education',
      institutionPlaceholder: 'e.g. Wesley College of Education',
      departmentLabel: 'Department / Specialism',
      departmentPlaceholder: 'e.g. Department of Mathematics & ICT Education',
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
        'Social Sciences Education',
        'Early Grade & Primary Education',
      ],
      defaultProgrammes: [
        'B.Ed Early Grade Education',
        'B.Ed Primary Education',
        'B.Ed Junior High School (JHS) Education',
        'B.Ed Mathematics & Science',
        'B.Ed English & Ghanaian Languages',
        'B.Ed Technical & Vocational Education',
        'Post-Diploma in Education',
      ],
    },
    nursing_training: {
      id: 'nursing_training',
      label: 'Nursing Training College',
      shortLabel: 'Nursing College',
      description: 'Registered General, Community, Mental Health Nursing, and clinical practice.',
      isShs: false,
      isTertiary: true,
      institutionLabel: 'Nursing Training College',
      institutionPlaceholder: 'e.g. Korle-Bu Nursing & Midwifery Training College',
      departmentLabel: 'Nursing Track / Unit',
      departmentPlaceholder: 'e.g. Registered General Nursing',
      showDepartment: true,
      programmeLabel: 'Nursing Programme',
      programmePlaceholder: 'e.g. Diploma in Registered General Nursing (RGN)',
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
        'Nurse Assistant Preventive (NAP)',
        'BSc Nursing (Top-Up)',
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
      institutionPlaceholder: 'e.g. Kumasi Nursing & Midwifery Training College',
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
      defaultDepartments: [
        'Registered Midwifery',
        'Post-Basic Midwifery',
        'Maternal & Child Health',
        'Reproductive Health',
      ],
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
        'Allied health, physician assistantship, pharmacy tech, lab science, and public health.',
      isShs: false,
      isTertiary: true,
      institutionLabel: 'Health Training Institution',
      institutionPlaceholder: 'e.g. Kintampo College of Health & Well-Being',
      departmentLabel: 'Allied Health Department',
      departmentPlaceholder: 'e.g. Medical Laboratory Technology',
      showDepartment: true,
      programmeLabel: 'Health Programme',
      programmePlaceholder: 'e.g. Diploma in Medical Laboratory Technology',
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
        'Pharmacy & Dispensing Technology',
        'Public & Environmental Health',
        'Health Information Management',
      ],
      defaultProgrammes: [
        'Physician Assistantship (Medical)',
        'Medical Laboratory Technology',
        'Dispensing / Pharmacy Technology',
        'Disease Control & Surveillance',
        'Environmental Health Technology',
        'Health Information Management',
        'Nutrition & Dietetics',
        'Dental Surgery Assistantship',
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
      programmePlaceholder: 'e.g. HND Electrical Engineering or Diploma in Journalism',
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
        'Business & Management Studies',
        'Media, Arts & Communication',
        'Computing & Information Systems',
        'Hospitality & Tourism',
      ],
      defaultProgrammes: [
        'HND Accountancy',
        'HND Computer Science',
        'HND Electrical / Electronic Engineering',
        'HND Civil Engineering',
        'Diploma in Journalism & Media Studies',
        'Diploma in Maritime Studies',
        'Professional Certificate / Diploma',
      ],
    },
  };

export const SEEDED_INSTITUTIONS: readonly SeededInstitution[] = buildGhanaSeededInstitutions(
  INSTITUTION_CATEGORY_CONFIGS,
);

export function isValidInstitutionCategory(value: unknown): value is InstitutionCategory {
  return typeof value === 'string' && (INSTITUTION_CATEGORIES as readonly string[]).includes(value);
}

export function getCategoryConfig(category?: string | null): InstitutionCategoryConfig {
  if (isValidInstitutionCategory(category)) {
    return INSTITUTION_CATEGORY_CONFIGS[category];
  }
  return INSTITUTION_CATEGORY_CONFIGS.university;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function findVerifiedInstitutionById(
  prisma: PrismaClient | null | undefined,
  institutionId: string,
  expectedCategory?: InstitutionCategory,
): Promise<SeededInstitution | null> {
  const id = institutionId.trim();
  if (!id) return null;

  const seeded = SEEDED_INSTITUTIONS.find((item) => item.id === id);
  if (seeded) {
    if (expectedCategory && seeded.category !== expectedCategory) return null;
    return seeded;
  }

  if (UUID_RE.test(id) && prisma?.academicInstitution?.findUnique) {
    const row = await prisma.academicInstitution.findUnique({ where: { id } }).catch(() => null);
    if (!row || !row.isActive) return null;
    if (expectedCategory && row.category !== expectedCategory) return null;
    return {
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
    };
  }

  return null;
}
