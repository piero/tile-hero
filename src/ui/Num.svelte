<!-- A number field with its unit. The value changes as you type, once the text is a
     valid number within the limits; `factor` shows the value scaled (e.g. cm as mm).
     A length (`len`) is shown in inches with imperial units, and then also takes feet and
     fractions: 5' 3 1/2". `unit`, `min`, `max` and `step` are always in metric units. -->
<script lang="ts">
  import { CM_PER_INCH, imperial } from './i18n.svelte';

  interface Props {
    value: number;
    unit?: string;
    min?: number;
    max?: number;
    step?: number;
    factor?: number;
    /** A length, shown in cm or mm (after `factor`) with metric units, in inches with imperial. */
    len?: 'cm' | 'mm';
    /** Decimals shown when the field is not being edited. */
    digits?: number;
    width?: string;
    title?: string;
    disabled?: boolean;
    onchange?: (v: number) => void;
  }
  let { value = $bindable(), unit = '', min = -Infinity, max = Infinity, step = 0.1, factor = 1, len, digits = 1, width = '64px', title, disabled, onchange }: Props = $props();

  /** Metric units (after `factor`) per unit shown: 1, or the cm or mm in an inch. */
  const k = $derived(len && imperial() ? (len === 'cm' ? CM_PER_INCH : CM_PER_INCH * 10) : 1);
  const shown = $derived(k === 1 ? { unit, step, digits } : { unit: unit.replace(/cm|mm/, 'in'), step: len === 'cm' ? 0.25 : 1 / 32, digits: len === 'cm' ? 2 : 3 });

  const show = (v: number) => (+((v * factor) / k).toFixed(shown.digits)).toString();
  let text = $state('');
  let focused = false;
  $effect(() => {
    const v = show(value);
    if (!focused) text = v;
  });

  /** Inches from 12.5, 12 1/2, 1' 0.5", 1′ 1/2″ ... */
  function inches(s: string): number {
    const m = s.trim().match(/^(-)?\s*(?:(\d+(?:\.\d*)?)\s*['′]\s*)?(?:(\d+(?:\.\d*)?)(?![\d./])\s*)?(?:(\d+)\/(\d+))?\s*(?:["″]|in)?$/);
    if (!m || !(m[2] || m[3] || m[4])) return NaN;
    const v = 12 * Number(m[2] ?? 0) + Number(m[3] ?? 0) + (m[4] ? Number(m[4]) / Number(m[5]) : 0);
    return m[1] ? -v : v;
  }

  function input() {
    const typed = text.replace(',', '.');
    const v = (k === 1 ? Number(typed) : inches(typed)) * k;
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
        const d = (e.shiftKey ? 10 : 1) * shown.step * (e.key === 'ArrowUp' ? 1 : -1);
        const v = Math.min(max, Math.max(min, +((value * factor) / k + d).toFixed(5) * k));
        value = v / factor;
        text = show(value);
        onchange?.(value);
      } else if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
    }}
    style:width
    {title}
    {disabled}
  />{#if shown.unit}<span class="unit">{shown.unit}</span>{/if}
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
