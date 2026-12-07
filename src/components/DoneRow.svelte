<script lang="ts">
  import type { Task } from '../lib/api'
  import Icon from './Icon.svelte'

  let {
    task,
    selected = false,
    onReopen,
  }: { task: Task; selected?: boolean; onReopen: () => void } = $props()
</script>

<div class="row" class:selected data-id={task.id}>
  <span class="check" aria-hidden="true"><Icon name="check" size={12} stroke={2} /></span>
  <div class="text">
    <p class="title">{task.title}</p>
    <p class="sub">{task.elapsedDays}일 만에 완료</p>
  </div>
  <button type="button" class="reopen" onclick={onReopen}>되살리기</button>
</div>

<style>
  .row {
    min-height: var(--row-h);
    display: flex;
    align-items: center;
    gap: var(--md);
    padding: 0 var(--sm);
    border-radius: var(--r);
    transition: background-color var(--fast) var(--ease);
  }
  .row:hover {
    background: var(--surface-2);
  }
  .row.selected {
    background: var(--surface);
    box-shadow: 0 0 0 2px var(--accent);
  }
  .check {
    flex-shrink: 0;
    width: 20px;
    height: 20px;
    border-radius: var(--r-pill);
    display: grid;
    place-items: center;
    background: var(--done-check-bg);
    border: 1px solid var(--border);
    color: var(--text-2);
  }
  .text {
    flex: 1;
    min-width: 0;
  }
  .title {
    font: var(--t-title-md);
    letter-spacing: var(--ls-title-md);
    color: var(--text-2);
    text-decoration: line-through;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sub {
    font: var(--t-label);
    color: var(--text-2);
  }
  .reopen {
    flex-shrink: 0;
    font: var(--t-label);
    color: var(--text);
    visibility: hidden;
  }
  .reopen:hover {
    text-decoration: underline;
  }
  .row:hover .reopen,
  .row.selected .reopen,
  .reopen:focus-visible {
    visibility: visible;
  }
</style>
