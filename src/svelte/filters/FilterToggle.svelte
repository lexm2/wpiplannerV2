<script lang="ts">
  // Shared checkbox toggle row used across the filter sections.
  let {
    label,
    checked,
    onchange,
    id,
  }: {
    label: string;
    checked: boolean;
    onchange: (checked: boolean) => void;
    id?: string;
  } = $props();
</script>

<label class="toggle-switch-label">
  <input
    type="checkbox"
    class="toggle-switch"
    {id}
    {checked}
    onchange={e => onchange(e.currentTarget.checked)}
  />
  <span class="toggle-switch-text">{label}</span>
</label>
