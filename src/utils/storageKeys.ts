/**
 * Every localStorage key the app owns.
 *
 * The string VALUES address data already on real users' machines: changing one
 * resets that user's state. Add keys here, never edit an existing value.
 *
 * (panelWidths.ts keeps its own keys, since they are per-panel config.)
 */
export const STORAGE_KEYS = {
  /** Serialized SchedulePreferences, including the selected theme. */
  PREFERENCES: 'wpi-planner-preferences',
  /** Legacy: nothing writes this, but clearAllData still purges it. */
  USER_STATE: 'wpi-planner-user-state',
  /** Id of the currently active schedule. */
  ACTIVE_SCHEDULE_ID: 'wpi-planner-active-schedule-id',
  /** Imported Workday academic-progress record for the Degree page. */
  DEGREE_RECORD: 'wpi-planner-degree-record',
  /**
   * Chosen tracking sheet + course placements (survives a re-import). The
   * value is the key the page's first version stored its own layout under;
   * that blob is found here and discarded on load.
   */
  DEGREE_CONFIG: 'wpi-planner-degree-buckets',
  /** Legacy: the page's old layout preference; nothing writes it, but clearAllData still purges it. */
  DEGREE_VIEW: 'wpi-planner-degree-view',
  /** Which "More…" disclosures the user left open, as { [id]: boolean }. */
  DISCLOSURES: 'wpi-planner-disclosures',
  /** Catalog changes to saved schedules the student was told of; see catalogDrift.ts. */
  CATALOG_DRIFT_TOLD: 'wpi-planner-catalog-drift-told',
  /** Set on first visit; gates the welcome tutorial auto-start. */
  VISITED: 'wpi_visited',
  /** Expanded/collapsed state of the selected-courses panel. */
  SELECTED_COURSES_EXPANDED: 'selectedCoursesExpanded',
  /** Cross-tab notices where BroadcastChannel is missing; see CrossTabChannel. */
  TAB_SYNC: 'wpi-planner-tab-sync',
  /** Legacy: schedules live in IndexedDB, but clearAllData still purges this. */
  LEGACY_SCHEDULES: 'wpi-planner-schedules',
} as const;
