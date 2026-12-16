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

<label class="filter-term-label" data-term-option={term}>
  <input
    type="checkbox"
    class="filter-toggle filter-toggle--compact"
    {name}
    data-filter={name ? undefined : 'term'}
    value={term}
    {checked}
    onchange={e => onchange(e.currentTarget.checked)}
  />
  <span class="filter-term-text">{label}</span>
</label>
