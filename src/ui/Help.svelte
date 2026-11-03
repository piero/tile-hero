<!-- A "?" that shows a help text on hover or keyboard focus. The text floats over the page
     (fixed position, kept inside the window), so panels that scroll don't cut it. -->
<script lang="ts">
  let { text }: { text: string } = $props();

  let anchor: HTMLButtonElement;
  let pos = $state<{ x: number; y: number } | null>(null);
  const WIDTH = 260;

  function show() {
    const r = anchor.getBoundingClientRect();
    const x = Math.max(8, Math.min(r.left + r.width / 2 - WIDTH / 2, window.innerWidth - WIDTH - 8));
    pos = { x, y: r.bottom + 6 };
  }
</script>

<!-- A click shows it too (touch screens), without toggling a <details> it sits in. -->
<button
  type="button"
  class="help"
  bind:this={anchor}
  aria-label={text}
  onmouseenter={show}
  onmouseleave={() => (pos = null)}
  onfocus={show}
  onblur={() => (pos = null)}
  onclick={(e) => {
    e.preventDefault();
    e.stopPropagation();
    show();
  }}
>?</button>
{#if pos}
  <span class="tip" style:left="{pos.x}px" style:top="{pos.y}px" style:width="{WIDTH}px">{text}</span>
{/if}

<style>
  .help {
    padding: 0;
    background: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    border: 1px solid var(--line);
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    text-transform: none;
    letter-spacing: 0;
    line-height: 1;
    cursor: help;
    vertical-align: 1px;
    margin-left: 4px;
    flex: none;
  }
  .help:hover,
  .help:focus-visible {
    color: var(--accent);
    border-color: var(--accent);
    outline: none;
  }
  .tip {
    position: fixed;
    z-index: 100;
    box-sizing: border-box;
    padding: 8px 10px;
    border-radius: 6px;
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--line);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
    font-size: 12px;
    font-weight: normal;
    text-transform: none;
    letter-spacing: 0;
    line-height: 1.45;
    white-space: pre-line;
    pointer-events: none;
  }
</style>
