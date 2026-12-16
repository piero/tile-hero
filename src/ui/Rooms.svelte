<!-- The rooms: list on the left with each room's surfaces; the room's outline or a
     surface's layout on the right. -->
<script lang="ts">
  import { newRoom, uid, type Room } from '../core/model';
  import { roomArea, surfaces, type SurfaceInfo } from '../core/rooms';
  import { activeVariant, addVariant, removeVariant, renameSurfaces, switchVariant } from '../core/variants';
  import { surfaceName, t, tn } from './i18n.svelte';
  import Help from './Help.svelte';
  import RoomEditor from './RoomEditor.svelte';
  import { app } from './state.svelte';
  import SurfaceEditor from './SurfaceEditor.svelte';
  import { area } from './view.svelte';

  const room = $derived(app.room);
  const all = $derived(room ? surfaces(room) : []);
  const list = $derived(all.filter((s) => s.surface.enabled));
  const addable = $derived(all.filter((s) => !s.surface.enabled));
  const current = $derived(list.find((s) => s.surface.id === app.surfaceId));

  function addRoom() {
    const r = newRoom(t('sample.newRoom', { n: app.project.rooms.length + 1 }), 400, 300, t('variant.prefix'));
    app.project.rooms.push(r);
    app.roomId = r.id;
    app.surfaceId = '';
  }

  /** A deep copy with fresh ids, keeping each wall tied to its side. */
  function duplicate(r: Room) {
    const copy: Room = JSON.parse(JSON.stringify($state.snapshot(r)));
    copy.id = uid('r');
    copy.name = t('rooms.copy', { name: r.name });
    const ids = new Map<string, string>();
    for (const p of copy.points) ids.set(p.id, (p.id = uid('v')));
    const surfaceIds = new Map<string, string>();
    for (const s of [copy.floor, ...copy.walls]) {
      surfaceIds.set(s.id, (s.id = uid('s')));
      for (const z of s.zones) z.id = uid('z');
      for (const h of s.holes) h.id = uid('h');
    }
    for (const w of copy.walls) w.edge = ids.get(w.edge) ?? w.edge;
    renameSurfaces(copy, surfaceIds);
    app.project.rooms.splice(app.project.rooms.indexOf(r) + 1, 0, copy);
    app.roomId = copy.id;
    app.surfaceId = '';
  }

  function remove(r: Room) {
    if (!confirm(t('rooms.confirmDelete', { name: r.name }))) return;
    const i = app.project.rooms.indexOf(r);
    app.project.rooms.splice(i, 1);
    app.roomId = app.project.rooms[Math.max(0, i - 1)]?.id ?? '';
    app.surfaceId = '';
  }

  function addSurface(id: string) {
    const s = all.find((x) => x.surface.id === id);
    if (!s) return;
    s.surface.enabled = true;
    app.surfaceId = id;
  }

  function removeSurface(s: SurfaceInfo) {
    const zones = s.surface.zones.length;
    if (zones && !confirm(tn('rooms.confirmRemoveSurface', zones, { name: surfaceName(s) }))) return;
    s.surface.enabled = false;
    s.surface.zones = [];
    if (app.surfaceId === s.surface.id) app.surfaceId = '';
  }

  /** Switches variant, staying on the same surface if the variant tiles it too. */
  function pickVariant(r: Room, id: string) {
    switchVariant(r, id);
    if (!all.some((s) => s.surface.id === app.surfaceId && s.surface.enabled)) app.surfaceId = '';
  }

  function newVariant(r: Room, copy: boolean) {
    addVariant(r, copy, t('variant.prefix'));
    if (!copy) app.surfaceId = '';
  }

  function dropVariant(r: Room) {
    const v = activeVariant(r);
    if (!confirm(t('rooms.confirmVariantDelete', { variant: v.name, room: r.name }))) return;
    removeVariant(r, v.id);
    if (!all.some((s) => s.surface.id === app.surfaceId && s.surface.enabled)) app.surfaceId = '';
  }

  /** Variant whose name is being edited (double-click on it). */
  let renaming = $state('');

  function select(r: Room, surfaceId = '') {
    app.roomId = r.id;
    app.surfaceId = surfaceId;
  }
</script>

<div class="rooms">
  <nav data-tour="rooms">
    <div class="head">
      <h2>{t('rooms.title')} <Help text={t('rooms.how')} /></h2>
      <button class="icon" title={t('rooms.new')} onclick={addRoom}>＋</button>
    </div>
    {#each app.project.rooms as r (r.id)}
      {@const open = r.id === room?.id}
      <div class="room" class:open>
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div class="item" onclick={() => select(r)}>
          <span class="name">{r.name}</span>
          <span class="muted small">{area(roomArea(r))}</span>
          {#if open}
            <button class="icon" title={t('rooms.duplicate')} onclick={(e) => { e.stopPropagation(); duplicate(r); }}>⧉</button>
            <button class="icon" title={t('rooms.delete')} onclick={(e) => { e.stopPropagation(); remove(r); }}>✕</button>
          {/if}
        </div>
        {#if open}
          {@const active = activeVariant(r)}
          <!-- The room's own, shared by its variants: apart from the surfaces. -->
          <div class="own">
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
            <div class="item sub" class:sel={!app.surfaceId} onclick={() => select(r)}>
              <span class="ico">⬠</span>
              <span class="name">{t('rooms.shape')}</span>
            </div>
          </div>
          <div class="section" data-tour="variants">
            <div class="label">
              <span>{t('rooms.variants')} <Help text={t('rooms.variantsHelp')} /></span>
              <span class="tools">
                <button class="icon" title={t('rooms.variantCopy')} onclick={() => newVariant(r, true)}>⧉</button>
                <button class="icon" title={t('rooms.variantEmpty')} onclick={() => newVariant(r, false)}>＋</button>
                {#if r.variants.length > 1}
                  <button class="icon" title={t('rooms.variantDelete', { name: active.name })} onclick={() => dropVariant(r)}>✕</button>
                {/if}
              </span>
            </div>
            <div class="chips">
              {#each r.variants as v (v.id)}
                {#if renaming === v.id}
                  <!-- svelte-ignore a11y_autofocus -->
                  <input
                    class="chip-input"
                    bind:value={v.name}
                    title={t('rooms.variantName')}
                    autofocus
                    onblur={() => (renaming = '')}
                    onkeydown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()}
                  />
                {:else}
                  <button class="chip" class:on={v.id === active.id} title={t('rooms.variantRename', { name: v.name })} onclick={() => pickVariant(r, v.id)} ondblclick={() => (renaming = v.id)}>{v.name}</button>
                {/if}
              {/each}
            </div>
          </div>
          <div class="section" data-tour="surfaces">
            <div class="label"><span>{t('rooms.surfaces')}</span></div>
            {#each list as s (s.surface.id)}
              <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
              <div class="item sub" class:sel={s.surface.id === app.surfaceId} onclick={() => select(r, s.surface.id)}>
                <span class="ico">{s.kind === 'floor' ? '▦' : '▥'}</span>
                <span class="name">{surfaceName(s)}</span>
                <button class="icon rm" title={t('rooms.removeSurface')} onclick={(e) => { e.stopPropagation(); removeSurface(s); }}>✕</button>
              </div>
            {/each}
            {#if addable.length}
              <select
                class="add"
                value=""
                onchange={(e) => {
                  addSurface(e.currentTarget.value);
                  e.currentTarget.value = '';
                }}
              >
                <option value="" disabled>{t('rooms.addSurface')}</option>
                {#each addable as s (s.surface.id)}<option value={s.surface.id}>{surfaceName(s)}</option>{/each}
              </select>
            {/if}
          </div>
        {/if}
      </div>
    {:else}
      <p class="hint">{t('rooms.none')}</p>
    {/each}
  </nav>

  <section>
    {#if room && current}
      {#key current.surface.id}
        <SurfaceEditor {room} surfaceId={current.surface.id} />
      {/key}
    {:else if room}
      {#key room.id}
        <RoomEditor {room} />
      {/key}
    {:else}
      <div class="empty">
        <p>{t('rooms.none')}</p>
        <button class="primary" onclick={addRoom}>{t('rooms.add')}</button>
      </div>
    {/if}
  </section>
</div>

<style>
  .rooms {
    display: flex;
    height: 100%;
  }
  nav {
    width: 240px;
    flex: none;
    background: var(--sidebar);
    border-right: 1px solid var(--line);
    overflow: auto;
    padding: 14px 10px;
    box-sizing: border-box;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 8px 10px;
  }
  .head h2 {
    margin: 0;
  }
  .head button {
    font-size: 16px;
  }
  .room {
    margin-bottom: 4px;
  }
  .room.open {
    margin-bottom: 14px;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 8px;
    border-radius: 6px;
    cursor: pointer;
  }
  .item:hover {
    background: var(--chip-hover);
  }
  .item.sel {
    background: var(--tint);
    box-shadow: inset 0 0 0 1px var(--tint-line);
  }
  .room.open > .item:first-child .name {
    font-weight: 600;
  }
  .item.sub {
    font-size: 13px;
  }
  .ico {
    width: 14px;
    color: var(--muted);
    text-align: center;
  }
  .rm {
    visibility: hidden;
  }
  .item:hover .rm {
    visibility: visible;
  }
  .own {
    margin: 2px 0 0 12px;
  }
  .section {
    margin: 14px 0 0 12px;
  }
  .label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 22px;
    padding: 0 0 4px 8px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .tools {
    display: flex;
    gap: 2px;
    text-transform: none;
  }
  .tools button {
    font-size: 13px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 2px 0 0 8px;
  }
  .chip {
    font-size: 12px;
    padding: 3px 10px;
    border-radius: 12px;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chip.on {
    background: var(--tint);
    border-color: var(--tint-line);
    font-weight: 600;
  }
  .chip-input {
    font-size: 12px;
    width: 100%;
    box-sizing: border-box;
  }
  select.add {
    margin: 8px 0 4px;
    width: 100%;
    color: var(--accent);
    border-style: dashed;
  }
  .name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .small {
    font-size: 11px;
  }
  section {
    flex: 1;
    min-width: 0;
    position: relative;
  }
  .empty {
    padding: 40px;
    text-align: center;
  }
</style>
