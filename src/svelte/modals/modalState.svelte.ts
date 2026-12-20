import type { Course, Section } from '../../types/types';
import {
  closeModal,
  openModal,
  uiState,
} from '../../services/ui/uiState.svelte';
import type { LocalCalendarEvent, SelectedCourse } from '../../types/schedule';
import type { WorkdayScheduleResult } from '../../services/degree/degreeImportService';
import type { IcsImportResult } from '../../services/scheduling/weeklyEventDetection';

/** `input: true` makes it a prompt, and onConfirm receives the entered value. */
export interface ConfirmPayload {
  title: string;
  /** Newline-separated; each line renders as its own paragraph. */
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Informs only: no cancel button, just the confirm button as "OK". */
  notice?: boolean;
  /** 'danger' styles the confirm button red, for destructive actions. */
  variant?: 'default' | 'danger';
  /** Render a text field and pass its value to onConfirm (prompt replacement). */
  input?: boolean;
  defaultValue?: string;
  placeholder?: string;
  onConfirm: (value?: string) => void;
  /** A notice was read. */
  onClose?: () => void;
}

interface LocalEventPayload {
  onSave: (
    event: Omit<LocalCalendarEvent, 'id' | 'createdAt' | 'updatedAt'>,
  ) => void;
  /** The event to edit; without one, the modal creates a new event. */
  existingEvent?: LocalCalendarEvent;
  /** Edit mode: asks to delete the event (the service confirms, then closes the modal). */
  onDelete?: () => void;
}

/** State of the "Import Calendar" modal; see localEventService.importFile. */
type IcsImportPayload =
  | { status: 'idle' }
  | { status: 'parsing'; fileName: string }
  | { status: 'ready'; fileName: string; year: number; result: IcsImportResult }
  | { status: 'error'; fileName?: string; message: string };

export type FilterMode = 'filter' | 'auto-schedule' | 'sections';

export const FILTER_WINDOW_TITLES: Record<FilterMode, string> = {
  filter: 'Filter Courses',
  'auto-schedule': 'Auto-Schedule Settings',
  sections: 'Filter Sections',
};

interface FilterModalPayload {
  /**
   * 'filter' = the course list; 'auto-schedule' = generate settings;
   * 'sections' = the section picker's list.
   */
  mode: FilterMode;
  /** auto-schedule only: invoked (after close) when "Generate Schedule" clicked. */
  onGenerate?: () => void;
  /** auto-schedule only: the courses being scheduled (drives the preview). */
  coursesToSchedule?: SelectedCourse[];
  /** sections only: how much of the picker's list is showing (drives the preview). */
  sectionsShown?: () => { shown: number; total: number };
}

interface SectionInfoPayload {
  course: Course;
  section: Section;
  currentColor: string;
  onColorChange: (color: string) => void;
}

interface AutoScheduleIntroPayload {
  selectedCourses: SelectedCourse[];
  getColor: (courseId: string) => string;
  /** Invoked with the term-filtered courses when the user clicks Next */
  onNext: (filtered: SelectedCourse[]) => void;
}

class ModalState {
  sectionInfo = $state.raw<SectionInfoPayload | null>(null);
  /** The question or notice on screen, then those waiting for it to close. */
  confirms = $state.raw<ConfirmPayload[]>([]);
  localEvent = $state.raw<LocalEventPayload | null>(null);
  icsImport = $state.raw<IcsImportPayload | null>(null);
  /** What the last Workday import did with each year the catalog covers. */
  workdayImport = $state.raw<WorkdayScheduleResult[]>([]);
  autoScheduleIntro = $state.raw<AutoScheduleIntroPayload | null>(null);
  // Filter modal payload (mode + auto-schedule continuation). Set by the
  // trigger site before openModal('filter-modal' | 'auto-schedule-filter').
  filter = $state.raw<FilterModalPayload | null>(null);
}

export const modalState = new ModalState();

/** Themed replacement for native confirm()/prompt(); works from .ts services too. */
export function showConfirm(payload: ConfirmPayload): void {
  // Ahead of any notice: it answers what the student just did.
  modalState.confirms = [payload, ...modalState.confirms];
  openModal('confirm');
}

/**
 * Tells the student something, with only an OK button. Waits for a dialog
 * already open to close, as startup can have more than one thing to say.
 */
export function showNotice(
  notice: Pick<ConfirmPayload, 'title' | 'message' | 'onClose'>,
): void {
  const payload: ConfirmPayload = {
    ...notice,
    confirmLabel: 'OK',
    notice: true,
    onConfirm: () => {},
  };
  modalState.confirms = [...modalState.confirms, payload];
  openModal('confirm');
}

/** Closes one confirm dialog or notice; the next one waiting takes its place. */
export function closeConfirm(payload: ConfirmPayload): void {
  if (!modalState.confirms.includes(payload)) return;
  modalState.confirms = modalState.confirms.filter(c => c !== payload);
  if (modalState.confirms.length === 0) closeModal('confirm');
  payload.onClose?.();
}

/** Closes every dialog and drawer but a notice, which stays until it is read. */
export function closeAllModals(): void {
  modalState.confirms = modalState.confirms.filter(c => c.notice);
  uiState.openModals = modalState.confirms.length > 0 ? ['confirm'] : [];
}
