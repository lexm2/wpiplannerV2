<script lang="ts">
  import Button from '../ui/Button.svelte';
  import Modal from './Modal.svelte';
  import { logger } from '../../utils/logger';
  import { showAppError } from '../../services/ui/uiState.svelte';
  import type { TutorialSetup } from '../../services/tutorial/setupTutorial';

  let {
    onRequestClose,
    tutorial,
  }: {
    onRequestClose: () => void;
    tutorial: TutorialSetup;
  } = $props();
</script>

<Modal typeId="tutorials" title="Tutorials" showHeader {onRequestClose}>
  {#snippet children(close)}
    <div class="modal-body tutorials-modal-body">
      {#each tutorial.tutorials as t (t.id)}
        <Button
          variant="secondary"
          icon="CALENDAR_REPEAT"
          data-tutorial-id={t.id}
          onclick={() => {
            close();
            // The is already closed by the time start() can reject.
            tutorial.start(t.id).catch((error: unknown) => {
              logger.error('Failed to start tutorial:', error);
              showAppError('Failed to start tutorial. Please try again.');
            });
          }}
        >
          {t.label}
        </Button>
      {/each}
    </div>
  {/snippet}
</Modal>
