import type { Department } from '../types/types';

export const CATEGORY_ORDER = [
  'Science',
  'Engineering',
  'Business & Management',
  'Humanities & Arts',
  'Social Sciences',
  'Other',
] as const;

export type DepartmentCategory = (typeof CATEGORY_ORDER)[number];

// WPI Department list (copied from Schedb.java). The converter builds the
// catalog's departments from this table and the app files them under the
// category.
export const DEPARTMENTS: readonly {
  abbreviation: string;
  name: string;
  category: DepartmentCategory;
}[] = [
  { abbreviation: 'AB', name: 'Arabic', category: 'Other' },
  { abbreviation: 'ACC', name: 'Accounting', category: 'Other' },
  {
    abbreviation: 'AE',
    name: 'Aerospace Engineering',
    category: 'Engineering',
  },
  { abbreviation: 'AR', name: 'Art', category: 'Humanities & Arts' },
  { abbreviation: 'ARCH', name: 'Architecture', category: 'Other' },
  {
    abbreviation: 'AREN',
    name: 'Architectural Engineering',
    category: 'Engineering',
  },
  { abbreviation: 'AS', name: 'Air Science', category: 'Other' },
  { abbreviation: 'BB', name: 'Biology', category: 'Science' },
  {
    abbreviation: 'BCB',
    name: 'Bioinformatics & Computational Biology',
    category: 'Science',
  },
  {
    abbreviation: 'BME',
    name: 'Biomedical Engineering',
    category: 'Engineering',
  },
  { abbreviation: 'BUS', name: 'Business', category: 'Business & Management' },
  { abbreviation: 'CE', name: 'Civil Engineering', category: 'Engineering' },
  { abbreviation: 'CH', name: 'Chemistry', category: 'Science' },
  {
    abbreviation: 'CHE',
    name: 'Chemical Engineering',
    category: 'Engineering',
  },
  { abbreviation: 'CN', name: 'Chinese', category: 'Other' },
  { abbreviation: 'CS', name: 'Computer Science', category: 'Science' },
  { abbreviation: 'CP', name: 'Co-op', category: 'Other' },
  { abbreviation: 'DEV', name: 'Development', category: 'Other' },
  { abbreviation: 'DS', name: 'Data Science', category: 'Science' },
  {
    abbreviation: 'ECE',
    name: 'Electrical & Computer Engineering',
    category: 'Engineering',
  },
  {
    abbreviation: 'ECON',
    name: 'Economics',
    category: 'Business & Management',
  },
  { abbreviation: 'EDU', name: 'Teacher Education', category: 'Other' },
  { abbreviation: 'EN', name: 'English', category: 'Humanities & Arts' },
  { abbreviation: 'ENV', name: 'Environmental Studies', category: 'Other' },
  { abbreviation: 'ES', name: 'Engineering Science', category: 'Engineering' },
  {
    abbreviation: 'ESL',
    name: 'English as a Second Language',
    category: 'Other',
  },
  { abbreviation: 'ETR', name: 'Entrepreneurship', category: 'Other' },
  { abbreviation: 'FIN', name: 'Finance', category: 'Other' },
  { abbreviation: 'FP', name: 'Fire Protection', category: 'Engineering' },
  { abbreviation: 'FY', name: 'First Year', category: 'Other' },
  { abbreviation: 'GE', name: 'Geology', category: 'Science' },
  { abbreviation: 'GN', name: 'German', category: 'Other' },
  {
    abbreviation: 'GOV',
    name: 'Government, Political Science, and Law',
    category: 'Social Sciences',
  },
  { abbreviation: 'HI', name: 'History', category: 'Humanities & Arts' },
  { abbreviation: 'HU', name: 'Humanities', category: 'Humanities & Arts' },
  { abbreviation: 'ID', name: 'Interdisciplinary', category: 'Other' },
  {
    abbreviation: 'IDG',
    name: 'Interdisciplinary-Graduate',
    category: 'Other',
  },
  {
    abbreviation: 'IGS',
    name: 'Integrative & Global Studies',
    category: 'Other',
  },
  {
    abbreviation: 'IMGD',
    name: 'Interactive Media & Game Development',
    category: 'Science',
  },
  {
    abbreviation: 'INTL',
    name: 'International & Global Studies',
    category: 'Other',
  },
  {
    abbreviation: 'ISE',
    name: 'Integrated Skills in English',
    category: 'Other',
  },
  { abbreviation: 'JP', name: 'Japanese', category: 'Other' },
  { abbreviation: 'MA', name: 'Mathematical Sciences', category: 'Science' },
  {
    abbreviation: 'ME',
    name: 'Mechanical Engineering',
    category: 'Engineering',
  },
  {
    abbreviation: 'MFE',
    name: 'Manufacturing Engineering',
    category: 'Engineering',
  },
  {
    abbreviation: 'MIS',
    name: 'Management Information Systems',
    category: 'Business & Management',
  },
  { abbreviation: 'MKT', name: 'Marketing', category: 'Other' },
  { abbreviation: 'ML', name: 'Military Leadership', category: 'Other' },
  { abbreviation: 'MME', name: 'Mathematics for Educators', category: 'Other' },
  { abbreviation: 'MPE', name: 'Physics for Educators', category: 'Other' },
  {
    abbreviation: 'MTE',
    name: 'Materials Science & Engineering',
    category: 'Science',
  },
  { abbreviation: 'MU', name: 'Music', category: 'Humanities & Arts' },
  { abbreviation: 'NEU', name: 'Neuroscience', category: 'Science' },
  {
    abbreviation: 'NSE',
    name: 'Nuclear Science & Engineering',
    category: 'Engineering',
  },
  {
    abbreviation: 'OBC',
    name: 'Organizational Behavior & Change',
    category: 'Other',
  },
  {
    abbreviation: 'OIE',
    name: 'Operations & Industrial Engineering',
    category: 'Business & Management',
  },
  { abbreviation: 'OT', name: 'Other', category: 'Other' },
  { abbreviation: 'PC', name: 'Project Center', category: 'Other' },
  { abbreviation: 'PH', name: 'Physics', category: 'Science' },
  { abbreviation: 'PSY', name: 'Psychology', category: 'Social Sciences' },
  { abbreviation: 'PY', name: 'Philosophy', category: 'Other' },
  {
    abbreviation: 'RBE',
    name: 'Robotics Engineering',
    category: 'Engineering',
  },
  { abbreviation: 'RE', name: 'Religion', category: 'Humanities & Arts' },
  { abbreviation: 'SD', name: 'System Dynamics', category: 'Other' },
  {
    abbreviation: 'SEME',
    name: 'Science, Engineering, Math Education',
    category: 'Other',
  },
  { abbreviation: 'SOC', name: 'Sociology', category: 'Social Sciences' },
  { abbreviation: 'SP', name: 'Spanish', category: 'Humanities & Arts' },
  { abbreviation: 'SS', name: 'Social Science', category: 'Social Sciences' },
  {
    abbreviation: 'STS',
    name: 'Society-Technology Studies',
    category: 'Other',
  },
  { abbreviation: 'SYS', name: 'Systems Engineering', category: 'Engineering' },
  { abbreviation: 'TH', name: 'Theatre', category: 'Humanities & Arts' },
  { abbreviation: 'WR', name: 'Writing', category: 'Humanities & Arts' },
  {
    abbreviation: 'WPE',
    name: 'Wellness & Physical Education',
    category: 'Other',
  },
];

const CATEGORY_BY_ABBREVIATION = new Map(
  DEPARTMENTS.map(dept => [dept.abbreviation, dept.category]),
);

export function getDepartmentCategory(
  departmentAbbreviation: string,
): DepartmentCategory {
  return CATEGORY_BY_ABBREVIATION.get(departmentAbbreviation) ?? 'Other';
}

const initializeCategories = (): Record<string, Department[]> => {
  const categories: Record<string, Department[]> = {};
  CATEGORY_ORDER.forEach(category => {
    categories[category] = [];
  });
  return categories;
};

export function groupDepartmentsByCategory(
  departments: Department[],
): Record<string, Department[]> {
  const categories = initializeCategories();

  departments.forEach(dept => {
    const category = getDepartmentCategory(dept.abbreviation);
    categories[category].push(dept);
  });

  Object.keys(categories).forEach(category => {
    categories[category].sort((a, b) => a.name.localeCompare(b.name));
  });

  return categories;
}
