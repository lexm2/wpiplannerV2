<script lang="ts">
  import { rateMyProfessorService } from '../../services/external/RateMyProfessorService';

  // A professor's name, linked to their Rate My Professor page when they have
  // one. The click stays here: these sit inside clickable rows and cards.
  let { name }: { name: string } = $props();
  const url = $derived(rateMyProfessorService.getProfessorRMPUrl(name));
</script>

{#if url}<a
    href={url}
    target="_blank"
    rel="noopener noreferrer"
    class="professor-link"
    onclick={e => e.stopPropagation()}>{name}</a
  >{:else}{name}{/if}
