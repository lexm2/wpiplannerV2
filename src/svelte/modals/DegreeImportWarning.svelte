<script lang="ts">
  import ModalFooter from './ModalFooter.svelte';
  import Button from '../ui/Button.svelte';
  import Modal from './Modal.svelte';
  import { modalState } from './modalState.svelte';
  import { yearLabel } from '../../utils/yearLabel';
  import type { WorkdayScheduleResult } from '../../services/degree/degreeImportService';
  import { TRACKING_SHEETS_URL } from '../../services/degree/sheet/sheetSelection';

  let { onRequestClose }: { onRequestClose: () => void } = $props();

  const count = (n: number): string => `${n} ${n === 1 ? 'course' : 'courses'}`;

  function outcome(y: WorkdayScheduleResult): string[] {
    const lines: string[] = [];
    if (y.name && y.added) {
      lines.push(
        `${count(y.added)} from ${yearLabel(y.year)} ${y.added === 1 ? 'is' : 'are'} in ${y.isNew ? 'a new schedule' : 'your schedule'}, "${y.name}".${y.active ? '' : ' Switch to it from Schedules.'}`,
      );
      if (y.unpicked)
        lines.push(
          `Workday's file doesn't say which section you're in, so pick sections for ${y.unpicked < y.added ? count(y.unpicked) : y.added === 1 ? 'it' : 'them'} on the Schedule page.`,
        );
    } else if (y.name) {
      lines.push(
        `Your ${yearLabel(y.year)} courses were already in "${y.name}".`,
      );
    }
    if (y.missing.length)
      lines.push(
        `Not in the ${yearLabel(y.year)} catalog, so left out of the schedule: ${y.missing.join(', ')}.`,
      );
    return lines;
  }

  const schedules = $derived(modalState.workdayImport.flatMap(outcome));
</script>

<Modal
  typeId="degree-import-warning"
  title="Import complete - please verify"
  showHeader
  dialogClass="degree-warning-dialog"
  {onRequestClose}
>
  {#snippet children(close)}
    <div class="modal-body">
      {#each schedules as line (line)}
        <p>{line}</p>
      {:else}
        <p>
          No courses were added to a schedule: none in the file are from a year
          the planner has classes for.
        </p>
      {/each}
      <p>
        Your courses are also on the Degree page, filled into WPI's tracking
        sheet. That is an <strong>experimental feature</strong> and mistakes are possible.
      </p>
      <p>
        Always confirm what you see there against WPI's official
        <a
          href={TRACKING_SHEETS_URL}
          target="_blank"
          rel="noopener noreferrer"
          class="degree-warning-link">program tracking sheets</a
        >
        and with your academic advisor before making registration decisions.
      </p>
    </div>
    <ModalFooter>
      <a
        class="btn btn-secondary"
        href={TRACKING_SHEETS_URL}
        target="_blank"
        rel="noopener noreferrer">Tracking sheets</a
      >
      <Button variant="primary" onclick={close}>Got it</Button>
    </ModalFooter>
  {/snippet}
</Modal>
