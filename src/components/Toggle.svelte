<script lang="ts">
  let {
    checked,
    onChange,
    label,
  }: { checked: boolean; onChange: (v: boolean) => void; label: string } = $props()
</script>

<button
  type="button"
  role="switch"
  aria-checked={checked}
  aria-label={label}
  onclick={() => onChange(!checked)}
>
  <span></span>
</button>

<style>
  button {
    flex-shrink: 0;
    position: relative;
    width: 32px;
    height: 18px;
    border-radius: var(--r-pill);
    background: var(--surface-2);
    border: 1px solid var(--border);
    transition: background-color var(--standard) var(--ease);
  }
  button[aria-checked='true'] {
    background: var(--success);
    border-color: transparent;
  }
  span {
    position: absolute;
    top: 1px;
    left: 1px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
    transition: transform var(--standard) var(--ease);
  }
  button[aria-checked='true'] span {
    transform: translateX(14px);
  }
</style>
