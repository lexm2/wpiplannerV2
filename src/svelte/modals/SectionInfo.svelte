<script lang="ts">
  import ModalSection from './ModalSection.svelte';
  import Button from '../ui/Button.svelte';
  import Modal from './Modal.svelte';
  import Field from '../ui/Field.svelte';
  import { modalState } from './modalState.svelte';
  import SeatAvailability from '../ui/SeatAvailability.svelte';
  import MeetingTime from '../ui/MeetingTime.svelte';
  import {
    getPeriodTypeClass,
    getPeriodTypeLabel,
  } from '../../utils/periodType';
  import { componentWizardService } from '../../services/scheduling/componentWizardService';
  import ProfessorList from '../ui/ProfessorList.svelte';
  import { instructorsOf, isAsyncPeriod } from '../../utils/sectionDisplay';

  let { onRequestClose }: { onRequestClose: () => void } = $props();

  const data = $derived(modalState.sectionInfo);

  const creditsDisplay = $derived(
    data
      ? data.course.minCredits === data.course.maxCredits
        ? `${data.course.minCredits}`
        : `${data.course.minCredits}-${data.course.maxCredits}`
      : '',
  );

  function onColorInput(event: Event): void {
    data?.onColorChange((event.target as HTMLInputElement).value);
  }

  function changeSections(close: () => void): void {
    if (!data) return;
    componentWizardService.openComponentWizard(data.course);
    close();
  }
</script>

{#if data}
  <Modal
    typeId="section-info"
    title={`${data.course.departmentAbbr}${data.course.number} - ${data.course.name}`}
    showHeader
    extraClass="section-info-modal"
    {onRequestClose}
  >
    {#snippet children(close)}
      <div class="modal-body">
        <div class="section-modal-content">
          <Button
            variant="primary"
            icon="WAND"
            onclick={() => changeSections(close)}>Change Sections</Button
          >

          <ModalSection title="Section Overview">
            <div class="section-info-grid">
              <div class="section-info-item">
                <span class="section-info-label">Professor</span>
                <span class="section-info-value">
                  <ProfessorList names={instructorsOf(data.section)} />
                </span>
              </div>
              <div class="section-info-item">
                <span class="section-info-label">Section</span>
                <span class="section-info-value">{data.section.number}</span>
              </div>
              <div class="section-info-item">
                <span class="section-info-label">CRN</span>
                <span class="section-info-value">{data.section.crn}</span>
              </div>
              <div class="section-info-item">
                <span class="section-info-label">Credits</span>
                <span class="section-info-value">{creditsDisplay}</span>
              </div>
              <Field
                label="Color"
                controlId="section-info-color"
                fieldClass="section-info-item"
              >
                <div class="section-color-inline">
                  <input
                    type="color"
                    id="section-info-color"
                    class="section-color-input"
                    value={data.currentColor}
                    onchange={onColorInput}
                  />
                </div>
              </Field>
            </div>
            <SeatAvailability section={data.section} />
          </ModalSection>

          <ModalSection title="Meeting Times">
            <div class="section-periods-list">
              {#each data.section.periods as period, i (i)}
                <div
                  class={[
                    'section-period',
                    { 'section-period--async': isAsyncPeriod(period) },
                  ]}
                >
                  <div
                    class="section-period-type {getPeriodTypeClass(
                      period.type,
                    )}"
                  >
                    {getPeriodTypeLabel(period.type)}
                  </div>
                  <div class="section-period-details">
                    <MeetingTime {period} />
                  </div>
                </div>
              {/each}
            </div>
          </ModalSection>
        </div>
      </div>
    {/snippet}
  </Modal>
{/if}
