<!-- A number field with its unit. The value changes as you type, once the text is a
     valid number within the limits; `factor` shows the value scaled (e.g. cm as mm). -->
<script lang="ts">
  interface Props {
    value: number;
    unit?: string;
    min?: number;
    max?: number;
    step?: number;
    factor?: number;
    /** Decimals shown when the field is not being edited. */
    digits?: number;
    width?: string;
    title?: string;
    disabled?: boolean;
    onchange?: (v: number) => void;
  }
  let { value = $bindable(), unit = '', min = -Infinity, max = Infinity, step = 0.1, factor = 1, digits = 1, width = '64px', title, disabled, onchange }: Props = $props();

  const show = (v: number) => (+(v * factor).toFixed(digits)).toString();
  let text = $state('');
  let focused = false;
  $effect(() => {
    const v = show(value);
    if (!focused) text = v;
  });

  function input() {
    const v = Number(text.replace(',', '.'));
    if (text.trim() === '' || !isFinite(v) || v < min || v > max) return;
    value = v / factor;
    onchange?.(value);
  }
</script>

<span class="num">
  <input
    type="text"
    inputmode="decimal"
    bind:value={text}
    oninput={input}
    onfocus={() => (focused = true)}
    onblur={() => {
      focused = false;
      text = show(value);
    }}
    onkeydown={(e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const k = (e.shiftKey ? 10 : 1) * step * (e.key === 'ArrowUp' ? 1 : -1);
        const v = Math.min(max, Math.max(min, +(value * factor + k).toFixed(3)));
        value = v / factor;
        text = show(value);
        onchange?.(value);
      } else if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
    }}
    style:width
    {title}
    {disabled}
  />{#if unit}<span class="unit">{unit}</span>{/if}
</span>

<style>
  .num {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    white-space: nowrap;
  }
  input {
    text-align: right;
  }
  .unit {
    color: var(--muted);
    font-size: 12px;
  }
</style>
