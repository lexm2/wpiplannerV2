import { Course, type SectionsByKind } from '../../types/types';
import { SelectedCourse } from '../../types/schedule';
import type { CourseComponentSelections } from '../../types/scheduling';
import { ProfileStateManager } from '../../core/state/ProfileStateManager';
import { DataValidator } from '../../core/validation/DataValidator';
import { getAllSections } from '../../utils/courseUtils';
import { logger } from '../../utils/logger';
import { errorMessage } from '../../utils/errorMessage';
import type { YearScheduleSwitcher } from './YearScheduleSwitcher';

export interface CourseSelectionOptions {
  isRequired?: boolean;
  validateBeforeAdd?: boolean;
}

export interface CourseSelectionResult {
  success: boolean;
  course?: SelectedCourse;
  error?: string;
  warnings?: string[];
}

/**
 * Course selection API with synchronous persistence and validation.
 * Mutations flow through ProfileStateManager -> appState runes; consumers react
 * to those runes directly (no event system here).
 */
export class CourseSelectionService {
  private profileStateManager: ProfileStateManager;
  private dataValidator: DataValidator;
  private isInitialized = false;
  // Built after this service (it needs the schedule service, which needs this).
  private yearSwitcher: YearScheduleSwitcher | null = null;

  constructor(
    profileStateManager?: ProfileStateManager,
    dataValidator?: DataValidator,
  ) {
    this.profileStateManager =
      profileStateManager || ProfileStateManager.getInstance();
    this.dataValidator = dataValidator || new DataValidator();
  }

  setYearSwitcher(switcher: YearScheduleSwitcher): void {
    this.yearSwitcher = switcher;
  }

  // NOTE: ProfileStateManager is already loaded by AppBootstrap before this
  // service; loading from storage again here races and creates duplicate schedules.
  initialize(): Promise<boolean> {
    this.isInitialized = true;
    return Promise.resolve(true);
  }

  async selectCourse(
    course: Course,
    options: CourseSelectionOptions = {},
  ): Promise<CourseSelectionResult> {
    await this.ensureInitialized();

    const { isRequired = false, validateBeforeAdd = true } = options;

    try {
      let warnings: string[] | undefined;

      if (validateBeforeAdd) {
        const validation = this.dataValidator.validateCourse(course);
        if (!validation.valid) {
          return {
            success: false,
            error: `Invalid course: ${validation.errors.map(e => e.message).join(', ')}`,
            warnings: validation.warnings.map(w => w.message),
          };
        }

        if (validation.warnings.length > 0) {
          warnings = validation.warnings.map(w => w.message);
        }
      }

      this.profileStateManager.selectCourse(course, isRequired, 'service');

      const selectedCourse = this.profileStateManager.getSelectedCourse(course);

      return {
        success: true,
        course: selectedCourse,
        warnings,
      };
    } catch (error) {
      logger.error('Error selecting course:', error);
      return {
        success: false,
        error: `Error selecting course: ${errorMessage(error)}`,
      };
    }
  }

  async unselectCourse(course: Course): Promise<CourseSelectionResult> {
    await this.ensureInitialized();

    try {
      if (!this.isCourseSelected(course)) {
        return {
          success: false,
          error: 'Course is not currently selected',
        };
      }

      this.profileStateManager.unselectCourse(course, 'service');

      return {
        success: true,
      };
    } catch (error) {
      logger.error('Error unselecting course:', error);
      return {
        success: false,
        error: `Error unselecting course: ${errorMessage(error)}`,
      };
    }
  }

  async toggleCourseSelection(
    course: Course,
    options: CourseSelectionOptions = {},
  ): Promise<CourseSelectionResult> {
    const isSelected = this.isCourseSelected(course);

    if (isSelected) {
      return this.unselectCourse(course);
    }
    // The "+" lands here. A course from another academic year goes to a
    // schedule of that year, once the student agrees.
    if (this.yearSwitcher?.isOtherYear(course)) {
      this.yearSwitcher.offerSwitch(course);
      return { success: false, error: 'Waiting for schedule switch' };
    }
    return this.selectCourse(course, options);
  }

  async setSelectedSection(
    course: Course,
    sectionNumber: string | null,
  ): Promise<CourseSelectionResult> {
    await this.ensureInitialized();

    try {
      if (!this.isCourseSelected(course)) {
        return {
          success: false,
          error: 'Course must be selected before setting a section',
        };
      }

      // Section numbers are free text from the catalog ("A01 - ST: ..."), so
      // the only real check is that this course has the section.
      if (
        sectionNumber !== null &&
        !getAllSections(course).some(s => s.number === sectionNumber)
      ) {
        return {
          success: false,
          error: `Section "${sectionNumber}" not found in ${course.departmentAbbr}${course.number}`,
        };
      }

      this.profileStateManager.setSelectedSection(
        course,
        sectionNumber,
        'service',
      );

      const selectedCourse = this.profileStateManager.getSelectedCourse(course);

      return {
        success: true,
        course: selectedCourse,
      };
    } catch (error) {
      logger.error('Error setting selected section:', error);
      return {
        success: false,
        error: `Error setting selected section: ${errorMessage(error)}`,
      };
    }
  }

  async clearCourseComponents(course: Course): Promise<CourseSelectionResult> {
    await this.ensureInitialized();

    try {
      if (!this.isCourseSelected(course)) {
        return {
          success: false,
          error: 'Course must be selected before clearing components',
        };
      }

      this.profileStateManager.setSelectedComponents(course, {}, 'service');

      const selectedCourse = this.profileStateManager.getSelectedCourse(course);

      return {
        success: true,
        course: selectedCourse,
      };
    } catch (error) {
      logger.error('Error clearing course components:', error);
      return {
        success: false,
        error: `Error clearing course components: ${errorMessage(error)}`,
      };
    }
  }

  async clearAllComponents(): Promise<{ success: boolean; error?: string }> {
    await this.ensureInitialized();

    try {
      const selectedCourses = this.profileStateManager.getSelectedCourses();

      // eslint-disable-next-line @typescript-eslint/require-await -- withBatch takes () => Promise<T>
      await this.profileStateManager.withBatch(async () => {
        for (const selectedCourse of selectedCourses) {
          this.profileStateManager.setSelectedComponents(
            selectedCourse.course,
            {},
            'service',
          );
        }
      });

      return { success: true };
    } catch (error) {
      logger.error('Error clearing components:', error);
      return {
        success: false,
        error: `Error clearing components: ${errorMessage(error)}`,
      };
    }
  }

  async setSelectedComponents(
    course: Course,
    selected: SectionsByKind,
  ): Promise<CourseSelectionResult> {
    await this.ensureInitialized();

    try {
      if (!this.isCourseSelected(course)) {
        return {
          success: false,
          error: 'Course must be selected before setting components',
        };
      }

      this.profileStateManager.setSelectedComponents(
        course,
        selected,
        'service',
      );

      const selectedCourse = this.profileStateManager.getSelectedCourse(course);

      return {
        success: true,
        course: selectedCourse,
      };
    } catch (error) {
      logger.error('Error setting selected components:', error);
      return {
        success: false,
        error: `Error setting selected components: ${errorMessage(error)}`,
      };
    }
  }

  /**
   * Batch set components for the auto-scheduler, avoiding a reactive update per course.
   */
  async batchSetSelectedComponents(
    selections: CourseComponentSelections[],
    skipSnapshot = false,
  ): Promise<CourseSelectionResult> {
    await this.ensureInitialized();

    try {
      for (const selection of selections) {
        if (!this.isCourseSelected(selection.course)) {
          return {
            success: false,
            error: `Course ${selection.course.id} must be selected before setting components`,
          };
        }
      }

      // eslint-disable-next-line @typescript-eslint/require-await -- withBatch takes () => Promise<T>
      await this.profileStateManager.withBatch(async () => {
        for (const selection of selections) {
          this.profileStateManager.setSelectedComponents(
            selection.course,
            selection.selected,
            'service',
          );
        }
      }, skipSnapshot);

      return {
        success: true,
      };
    } catch (error) {
      logger.error('Error batch setting selected components:', error);
      return {
        success: false,
        error: `Error batch setting selected components: ${errorMessage(error)}`,
      };
    }
  }

  setCourseColor(courseId: string, color: string): boolean {
    if (!this.isInitialized) return false;
    this.profileStateManager.setCourseColor(courseId, color, 'service');
    return true;
  }

  isCourseSelected(course: Course): boolean {
    if (!this.isInitialized) return false;

    return this.profileStateManager.getSelectedCourse(course) !== undefined;
  }

  getSelectedCourses(): SelectedCourse[] {
    if (!this.isInitialized) return [];

    return this.profileStateManager.getSelectedCourses();
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.isInitialized) {
      await this.initialize();
    }
  }
}
