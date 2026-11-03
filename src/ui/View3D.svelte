<!-- The room in 3D: drag to turn around, scroll to zoom, right-drag (or Shift-drag) to
     move. Walls between the camera and the room hide themselves, so the inside is always
     in view. With a surface in focus, "Only <surface>" shows it alone, face on. -->
<script lang="ts">
  import { onMount } from 'svelte';
  import * as THREE from 'three';
  import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
  import type { Room, Tile } from '../core/model';
  import { t } from './i18n.svelte';
  import { buildRoom, disposeGroup, type SurfaceObject } from './scene3d';

  interface Props {
    room: Room;
    tiles: Tile[];
    /** Zones not drawn: their area shows as plaster. */
    hidden: ReadonlySet<string>;
    /** Surface to show alone on request, and to look at first. */
    focusId?: string;
    focusName?: string;
  }
  let { room, tiles, hidden, focusId = '', focusName = '' }: Props = $props();

  let host: HTMLDivElement;
  let isolate = $state(false);
  let busy = $state(true);

  let renderer: THREE.WebGLRenderer;
  let camera: THREE.PerspectiveCamera;
  let controls: OrbitControls;
  let sun: THREE.DirectionalLight;
  const scene = new THREE.Scene();
  let objects: SurfaceObject[] = [];
  let framed = false;

  function background() {
    const c = getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim() || '#e9e8e4';
    scene.background = new THREE.Color(c);
  }

  function rebuild(r: Room, t: Tile[], h: Set<string>) {
    for (const o of objects) {
      scene.remove(o.group);
      disposeGroup(o.group);
    }
    objects = buildRoom(r, t, h);
    for (const o of objects) scene.add(o.group);
    const box = roomBox();
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const reach = Math.max(size.x, size.y, size.z, 100);
    sun.position.set(c.x + reach * 0.6, c.y + reach * 1.5, c.z + reach * 0.9);
    sun.target.position.copy(c);
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -reach;
    cam.right = cam.top = reach;
    cam.far = reach * 4;
    cam.updateProjectionMatrix();
    if (!framed) {
      frame();
      framed = true;
    }
    busy = false;
  }

  function roomBox(): THREE.Box3 {
    const box = new THREE.Box3();
    for (const o of objects) box.expandByObject(o.group);
    return box;
  }

  /** Looks at the whole room from above a corner, or at the focused surface face on. */
  export function frame() {
    const focus = objects.find((o) => o.id === focusId);
    if (isolate && focus) {
      const n = new THREE.Vector3(...focus.frame.n);
      const dist = focus.size * 1.15;
      controls.target.copy(focus.centre);
      // Face on, a little from above so the floor is not seen edge-on.
      const from = n.y > 0.5 ? new THREE.Vector3(0, 1, 0.35) : n.clone().add(new THREE.Vector3(0, 0.15, 0));
      camera.position.copy(focus.centre).addScaledVector(from.normalize(), dist);
    } else {
      const box = roomBox();
      const c = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3()).length();
      controls.target.copy(c);
      camera.position.copy(c).add(new THREE.Vector3(0.55, 0.85, 0.75).normalize().multiplyScalar(size * 1.05));
    }
    controls.update();
  }

  /** Hides the walls on the camera's side, and with "solo" everything but the focus. */
  function visibility() {
    for (const o of objects) {
      if (isolate && focusId) {
        o.group.visible = o.id === focusId;
        continue;
      }
      const n = new THREE.Vector3(...o.frame.n);
      const toCam = camera.position.clone().sub(o.centre);
      o.group.visible = n.dot(toCam) > 0;
    }
  }

  onMount(() => {
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);

    camera = new THREE.PerspectiveCamera(45, 1, 1, 50000);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.screenSpacePanning = true;

    scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9488, 1.6));
    sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.radius = 4;
    scene.add(sun, sun.target);
    background();

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    const theme = new MutationObserver(background);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    let raf = 0;
    const loop = () => {
      controls.update();
      visibility();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      theme.disconnect();
      controls.dispose();
      for (const o of objects) disposeGroup(o.group);
      renderer.dispose();
    };
  });

  // Rebuilt after a pause when the room or the tiles change.
  $effect(() => {
    const r = $state.snapshot(room) as Room;
    const t = $state.snapshot(tiles) as Tile[];
    const h = new Set(hidden);
    busy = true;
    const timer = setTimeout(() => renderer && rebuild(r, t, h), 120);
    return () => clearTimeout(timer);
  });
</script>

<div class="wrap">
  <div class="host" bind:this={host}></div>
  <div class="bar">
    {#if focusId}
      <button class:on={!isolate} onclick={() => { isolate = false; frame(); }}>{t('view3d.whole')}</button>
      <button class:on={isolate} onclick={() => { isolate = true; frame(); }}>{t('view3d.only', { name: focusName || t('view3d.thisSurface') })}</button>
    {/if}
    <button title={t('view3d.frame')} onclick={() => frame()}>⤢</button>
  </div>
  <div class="help hint">{t('view3d.help')}{busy ? t('view3d.updating') : ''}</div>
</div>

<style>
  .wrap {
    position: absolute;
    inset: 0;
  }
  .host {
    position: absolute;
    inset: 0;
  }
  .host :global(canvas) {
    display: block;
  }
  .bar {
    position: absolute;
    top: 10px;
    right: 10px;
    display: flex;
    gap: 4px;
  }
  .bar button.on {
    background: var(--tint);
    border-color: var(--tint-line);
  }
  .bar button {
    background: var(--bg);
  }
  .help {
    position: absolute;
    left: 10px;
    bottom: 8px;
    pointer-events: none;
  }
</style>
