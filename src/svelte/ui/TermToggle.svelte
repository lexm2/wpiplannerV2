<script lang="ts">
  let {
    term,
    checked,
    onchange,
    name,
    label = term,
  }: {
    term: string;
    checked: boolean;
    onchange: (checked: boolean) => void;
    name?: string;
    label?: string;
  } = $props();
</script>

<label class="term-toggle" data-term-option={term}>
  <input
    type="checkbox"
    class="toggle-switch toggle-switch--compact"
    {name}
    value={term}
    {checked}
    onchange={e => onchange(e.currentTarget.checked)}
  />
  <span class="term-toggle-text">{label}</span>
</label>
