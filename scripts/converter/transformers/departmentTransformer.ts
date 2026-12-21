import { DEPARTMENTS } from '../../../src/utils/departmentUtils';
import { PlannerDepartment } from '../types/outputTypes.js';

export function initializeDepartments(): Map<string, PlannerDepartment> {
  const departments = new Map<string, PlannerDepartment>();

  for (const dept of DEPARTMENTS) {
    departments.set(dept.abbreviation, {
      abbreviation: dept.abbreviation,
      name: dept.name,
      courses: [],
    });
  }

  return departments;
}

/**
 * Gets department by abbreviation, defaults to "OT" (Other) if not found
 */
export function getDepartment(
  departments: Map<string, PlannerDepartment>,
  abbreviation: string,
): PlannerDepartment {
  const dept = departments.get(abbreviation);
  if (dept) {
    return dept;
  }

  const otherDept = departments.get('OT');
  if (!otherDept) {
    throw new Error('Other department not found');
  }

  return otherDept;
}
