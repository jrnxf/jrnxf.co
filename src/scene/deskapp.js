// The app around the voxel desk: the renderer and an orbit camera. `startDesk` returns a handle whose `destroy` undoes it all.

import {
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NoToneMapping,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShadowMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
  sRGBEncoding,
} from "three";
// only the parts of three the scene uses, so the bundler leaves out the rest; voxel.js takes them as THREE
const THREE = {
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NoToneMapping,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLRenderer,
  sRGBEncoding,
};
import { buildDesk } from "./voxel.js";
import { hitPicker } from "./picker.js";
// the voxels ride inside this chunk as a data URL: the CDN compresses the chunk (a .vox file alone goes out
// uncompressed, about 4 times larger), and the scene needs no second request after its code arrives
import VOX_URL from "./jrnxf.vox?inline";

export function startDesk({ stage, backdrop = "white" }) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const phone = () => innerWidth < 720;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  const pixelRatio = () => Math.min(devicePixelRatio || 1, phone() ? 1.5 : 2);
  // the monitor's canvas size, picked once at load. In the projects view the screen spans about 52-60% of the
  // canvas's width in device pixels (measured at 1920x1080@1x, 1440x900@2x, 1728x1117@2x and 2560x1440@2x). Past
  // 2500 device pixels the screen is over about 1300 pixels wide, more than a 1280x720 canvas holds, so it gets
  // 1920x1080 to match the 1920-wide clips. Phones and small windows stay at 1280x720.
  const screenScale = () => (innerWidth * pixelRatio() > 2500 ? 3 : 2);
  renderer.setPixelRatio(pixelRatio());
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  stage.append(renderer.domElement);
  // the canvas owns touch gestures: one finger turns the room, two fingers zoom it
  renderer.domElement.style.touchAction = "none";
  const scene = new THREE.Scene();
  // the voxels decode from the data URL, straight from its base64 rather than through fetch, which a page's
  // content security policy can refuse for a data: URL. They decode after this function returns, since the
  // camera code below must exist first; until then the stage stays empty
  let desk = null,
    dead = false,
    screen = null;
  Promise.resolve()
    .then(() => {
      if (dead) return;
      const bin = atob(VOX_URL.slice(VOX_URL.indexOf(",") + 1));
      const buf = Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer;
      desk = buildDesk(THREE, buf, { shadows: true, backdrop, screenScale: screenScale() });
      scene.add(desk.root);
      if (screen) desk.setScreen(screen);
      if (preset.r == null) goal.r = sph.r = distance();
      reframe(true);
      if (preset === PRESETS.B) startIntro();
    })
    .catch((e) => console.error(e));

  // ---------- camera ----------
  const R0 = 100;
  // the two views of the opening move: side on to the desk (D, where it starts) and over his shoulder at
  // the screen (B, where it rests). r and look are null where the screen size decides. center puts the
  // scene in the middle of the viewport; fit backs the camera off until the whole scene sits inside it
  // with a margin.
  const DESK_LOOK = [32.5, 13, 14];
  const PRESETS = {
    B: { th: 0.3, ph: 1.1, r: null, look: null, center: true, fit: true },
    D: { th: Math.PI / 2, ph: 1.45, r: 85, look: DESK_LOOK, center: true },
  };
  let preset = PRESETS.B;
  let sph = { r: R0, th: preset.th, ph: preset.ph },
    goal = { ...sph };
  // the camera frames the desk and the sitter alone
  const look = new THREE.Vector3(...DESK_LOOK),
    lookGoal = look.clone();
  const fit = 0.8;
  const FOV = 32;
  const cam = new THREE.PerspectiveCamera(FOV, 1, 1, 1800);
  // a pose may ask for a wider lens, so the camera can sit close and still take in the whole monitor
  let fovGoal = FOV;
  const LIM = { ph: [0.7, 1.55] };
  const aspect = () => stage.clientWidth / stage.clientHeight;
  // a tall screen backs the camera off so the whole desk fits, and looks a little higher
  const autoR = () => (aspect() < 1 ? Math.min(250, (R0 * fit) / aspect()) : R0);
  const autoY = () => (aspect() < 1 ? 15 : 13);
  // real zoom: the camera renders a smaller window of the view (setViewOffset), so every zoom level
  // is drawn at full resolution instead of the browser stretching a bitmap. v is the current window
  // (zoom factor + top-left corner as a fraction of the full view), g is where it is easing to
  const ZOOM = [1, 5];
  // home is where the window rests at zoom 1: it is chosen so the scene's box sits in the middle of the viewport
  const home = { x: 0, y: 0 };
  const v = { z: 1, x: 0, y: 0 },
    g = { z: 1, x: 0, y: 0 };
  const corner = new THREE.Vector3();
  // where the voxels land on screen (as -1..1 extents) from the pose the camera is heading for at distance r, with no window
  function measure(r) {
    cam.clearViewOffset();
    // the camera may still be easing out of a wide lens, so measure with the lens it is heading for
    const fov = cam.fov;
    cam.fov = fovGoal;
    cam.updateProjectionMatrix();
    const { th, ph } = goal;
    cam.position.set(
      lookGoal.x + r * Math.sin(ph) * Math.sin(th),
      lookGoal.y + r * Math.cos(ph),
      lookGoal.z + r * Math.sin(ph) * Math.cos(th),
    );
    cam.lookAt(lookGoal);
    cam.updateMatrixWorld();
    const ndc = [
      [Infinity, -Infinity],
      [Infinity, -Infinity],
    ];
    for (const p of desk.framing) {
      corner.copy(p).project(cam);
      ndc[0][0] = Math.min(ndc[0][0], corner.x);
      ndc[0][1] = Math.max(ndc[0][1], corner.x);
      ndc[1][0] = Math.min(ndc[1][0], corner.y);
      ndc[1][1] = Math.max(ndc[1][1], corner.y);
    }
    cam.fov = fov;
    cam.updateProjectionMatrix();
    return ndc;
  }
  // the distance at which the whole scene fits with a margin: perspective is close to 1/r, so a few corrections settle it
  function fitR() {
    if (!desk?.framing) return autoR();
    let r = goal.r || R0;
    for (let i = 0; i < 5; i++) {
      const [[x0, x1], [y0, y1]] = measure(r);
      r = clamp((r * Math.max((x1 - x0) / 2, (y1 - y0) / 2)) / 0.8, [30, 400]);
    }
    return r;
  }
  const distance = () => (preset.r != null ? preset.r : preset.fit ? fitR() : autoR());
  function computeHome() {
    home.x = home.y = 0;
    if (!desk?.framing || !preset.center) return;
    const ndc = measure(goal.r);
    // the window moves by the scene centre's offset from the middle: right to bring it left, down to bring it up
    home.x = (ndc[0][0] + ndc[0][1]) / 4;
    home.y = -(ndc[1][0] + ndc[1][1]) / 4;
  }
  // snap puts the window straight on its new home; otherwise it eases there
  function reframe(snap) {
    computeHome();
    if (g.z === 1) {
      g.x = home.x;
      g.y = home.y;
      if (snap) {
        v.x = g.x;
        v.y = g.y;
      }
    }
    // computing the home cleared the window, so put it back
    applyView();
  }
  // The opening move: the scene starts side on (D) and one slow eased move takes the camera to the
  // zoomed-out over-the-shoulder view (B), where the sway takes over. Touching the scene cancels it.
  let intro = null;
  const INTRO_MS = 5000;
  const poseNow = () => ({
    th: goal.th,
    ph: goal.ph,
    r: goal.r,
    look: lookGoal.clone(),
    hx: home.x,
    hy: home.y,
  });
  function usePose(q) {
    sph.th = goal.th = q.th;
    sph.ph = goal.ph = q.ph;
    sph.r = goal.r = q.r;
    look.copy(q.look);
    lookGoal.copy(q.look);
    g.z = v.z = 1;
    g.x = v.x = q.hx;
    g.y = v.y = q.hy;
    applyView();
  }
  function startIntro() {
    if (reduced || intro) return;
    setView("D");
    const a = poseNow();
    setView("B");
    const b = poseNow();
    usePose(a);
    intro = { a, b, t0: null };
  }
  function stepIntro(now) {
    intro.t0 ??= now;
    const u = Math.min(1, (now - intro.t0) / INTRO_MS),
      e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2;
    const { a, b } = intro,
      mix = (x, y) => x + (y - x) * e;
    usePose({
      th: mix(a.th, b.th),
      ph: mix(a.ph, b.ph),
      r: mix(a.r, b.r),
      look: a.look.clone().lerp(b.look, e),
      hx: mix(a.hx, b.hx),
      hy: mix(a.hy, b.hy),
    });
    if (u === 1) intro = null;
  }
  // A trip flies the camera along a curve through world-space waypoints (a pose's `via`), so it can go
  // around the sitter rather than through him. The way back retraces the last trip's waypoints.
  let trip = null,
    lastVia = null;
  const TRIP_MS = 1600;
  const camAt = (q) =>
    new THREE.Vector3(
      q.look.x + q.r * Math.sin(q.ph) * Math.sin(q.th),
      q.look.y + q.r * Math.cos(q.ph),
      q.look.z + q.r * Math.sin(q.ph) * Math.cos(q.th),
    );
  function startTrip(from, via) {
    const to = poseNow();
    const pts = [camAt(from), ...via.map((w) => new THREE.Vector3(...w)), camAt(to)];
    // a Catmull-Rom curve, sampled by arc length so the speed follows the easing, not the waypoint spacing
    const curve = new CatmullRomCurve3(pts, false, "centripetal");
    trip = { curve, from, to, f0: cam.fov, t0: null };
    usePose(from);
  }
  function stepTrip(now) {
    trip.t0 ??= now;
    // a sine ease: it leaves at once, where a cubic one sits still for the first quarter
    const u = Math.min(1, (now - trip.t0) / TRIP_MS),
      e = 0.5 - Math.cos(Math.PI * u) / 2;
    const { from, to } = trip,
      mix = (x, y) => x + (y - x) * e;
    const at = trip.curve.getPointAt(e),
      lk = from.look.clone().lerp(to.look, e),
      d = at.clone().sub(lk),
      r = d.length();
    usePose({
      th: Math.atan2(d.x, d.z),
      ph: Math.acos(clamp(d.y / r, [-1, 1])),
      r,
      look: lk,
      hx: mix(from.hx, to.hx),
      hy: mix(from.hy, to.hy),
    });
    cam.fov = mix(trip.f0, fovGoal);
    cam.updateProjectionMatrix();
    if (u === 1) {
      usePose(to);
      trip = null;
    }
  }
  function setView(name) {
    const p = typeof name === "string" ? PRESETS[name] : name;
    if (!p) return;
    // where the camera is now, for a trip to start from
    const from = {
      ...poseNow(),
      th: sph.th,
      ph: sph.ph,
      r: sph.r,
      look: look.clone(),
      hx: v.x,
      hy: v.y,
    };
    preset = p;
    intro = null;
    trip = null;
    goal.th = p.th;
    goal.ph = p.ph;
    fovGoal = p.fov ?? FOV;
    lookGoal.set(...(p.look ?? [DESK_LOOK[0], autoY(), DESK_LOOK[2]]));
    goal.r = distance();
    g.z = 1;
    reframe(false);
    // a pose with waypoints flies there along them, and the next view flies back the same way
    const via = p.via ?? (lastVia && [...lastVia].reverse());
    lastVia = p.via ?? null;
    // a short hop (another framing of the monitor) eases straight there
    if (via?.length && !reduced && camAt(from).distanceTo(camAt(poseNow())) > 8)
      startTrip(from, via);
  }
  function zoomAt(factor, u, w) {
    const z = clamp(g.z * factor, ZOOM);
    // keep the point under the cursor (u, w as 0..1 across the stage) fixed while the window shrinks
    const cx = g.x + u / g.z,
      cy = g.y + w / g.z;
    const [hx, hy] = [home.x / z, home.y / z];
    g.z = z;
    g.x = clamp(cx - u / z, [hx, 1 - 1 / z + hx]);
    g.y = clamp(cy - w / z, [hy, 1 - 1 / z + hy]);
  }
  function applyView() {
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h) return;
    if (v.z < 1.001 && Math.abs(v.x) < 1e-3 && Math.abs(v.y) < 1e-3) cam.clearViewOffset();
    else cam.setViewOffset(w, h, v.x * w, v.y * h, w / v.z, h / v.z);
  }
  function resize() {
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h) return;
    // re-read the pixel ratio so browser zoom (which changes it) redraws sharp
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    // a tall screen backs the camera off so the whole desk fits, and looks a little higher
    intro = null;
    // a trip keeps flying: opening the projects view can nudge the stage's size, and the trip's end is set
    if (trip) {
      cam.updateProjectionMatrix();
      return;
    }
    if (preset.r == null) {
      if (!preset.look) lookGoal.y = look.y = autoY();
      goal.r = sph.r = distance();
    }
    cam.updateProjectionMatrix();
    computeHome();
    if (g.z === 1) {
      g.x = v.x = home.x;
      g.y = v.y = home.y;
    }
    applyView();
  }
  const ro = new ResizeObserver(resize);
  addEventListener("resize", resize);
  const place = () => {
    const { r, th, ph } = sph;
    cam.position.set(
      look.x + r * Math.sin(ph) * Math.sin(th),
      look.y + r * Math.cos(ph),
      look.z + r * Math.sin(ph) * Math.cos(th),
    );
    cam.lookAt(look);
  };

  // ---------- input ----------
  const touches = new Map();
  let pinch = null,
    drag = null,
    lastMove = performance.now();
  const el = renderer.domElement;
  const stageUV = (cx, cy) => {
    const r = el.getBoundingClientRect();
    return [(cx - r.left) / r.width, (cy - r.top) / r.height];
  };
  // a locked scene ignores the wheel and drags, so the page can scroll over it
  let locked = false;
  el.addEventListener(
    "wheel",
    (e) => {
      if (locked) return;
      intro = trip = null;
      e.preventDefault();
      // pinch on a trackpad arrives as ctrl+wheel with small deltas; a plain wheel needs a gentler step
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const [u, w] = stageUV(e.clientX, e.clientY);
      zoomAt(Math.exp(-px * (e.ctrlKey ? 0.01 : 0.0015)), u, w);
    },
    { passive: false },
  );
  const pinchSpan = () => {
    const [a, b] = [...touches.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  el.addEventListener("pointerdown", (e) => {
    if (locked) return;
    intro = trip = null;
    if (e.pointerType === "touch") {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture(e.pointerId);
      if (touches.size === 2) {
        drag = null;
        pinched = true;
        pinch = pinchSpan();
        return;
      }
    }
    drag = {
      x: e.clientX,
      y: e.clientY,
      moved: 0,
      th: goal.th,
      ph: goal.ph,
      touch: e.pointerType !== "mouse",
    };
    if (!drag.touch) {
      el.setPointerCapture(e.pointerId);
      el.style.cursor = "grabbing";
    }
  });
  el.addEventListener("pointermove", (e) => {
    lastMove = performance.now();
    if (touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && touches.size >= 2) {
        const now = pinchSpan(),
          [u, w] = stageUV(now.x, now.y);
        zoomAt(now.d / pinch.d, u, w);
        pinch = now;
      }
      if (pinched) return;
    }
    if (drag) {
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      drag.moved = Math.hypot(dx, dy);
      goal.th = drag.th - dx * 0.005;
      goal.ph = clamp(drag.ph - dy * 0.004, LIM.ph);
    }
  });
  // a pinch ends with the drag shut, so lifting the fingers one after the other does not read as a drag
  let pinched = false;
  const endTouch = (e) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (!touches.size) pinched = false;
  };
  // the hand closes while a mouse drag holds the scene, and opens again on release
  const endDrag = (e) => {
    endTouch(e);
    drag = null;
    if (!locked) el.style.cursor = "grab";
  };
  el.addEventListener("pointerup", endDrag);
  // what a pointer at (cx, cy) on the page is over on the monitor: a row or a link of the picker, the screen
  // itself, or nothing when it misses the screen
  const ray = new Raycaster(),
    ndc = new Vector2();
  function screenHit(cx, cy) {
    if (!desk) return null;
    const r = el.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    cam.updateMatrixWorld();
    ray.setFromCamera(ndc, cam);
    const [at] = ray.intersectObject(desk.screenMesh);
    if (!at?.uv) return null;
    return hitPicker(at.uv.x * 640, (1 - at.uv.y) * 360) ?? { kind: "screen" };
  }
  el.addEventListener("pointercancel", endDrag);
  el.style.cursor = "grab";

  // ---------- loop ----------
  // the room only renders while it is on screen, so scrolling past it costs nothing
  let raf = 0,
    visible = true,
    sim = 0,
    lastNow = 0,
    swayOff = 0,
    swayClock = 0,
    swaying = false;
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf) raf = requestAnimationFrame(frame);
  });
  function frame(now) {
    raf = 0;
    if (!visible) return;
    // motion runs on its own clock so a pause freezes the sway, typing, steam and clock together
    const dt = lastNow ? now - lastNow : 0;
    sim += dt;
    lastNow = now;
    // the sway swings evenly around wherever the view rests: each time it starts, it starts from zero
    if (intro) stepIntro(now);
    if (trip) stepTrip(now);
    if (
      !intro &&
      !trip &&
      !reduced &&
      !locked &&
      preset.sway !== false &&
      !drag &&
      now - lastMove > 2500
    ) {
      if (!swaying) {
        swaying = true;
        swayClock = 0;
        swayOff = 0;
      }
      swayClock += dt;
      const off = Math.sin(swayClock / 6000) * 0.4;
      goal.th += off - swayOff;
      swayOff = off;
    } else swaying = false;
    const k = reduced ? 1 : 0.08;
    const ease = (v, g, eps) => (Math.abs(g - v) < eps ? g : v + (g - v) * k);
    sph.r = ease(sph.r, goal.r, 0.01);
    sph.th = ease(sph.th, goal.th, 0.0004);
    sph.ph = ease(sph.ph, goal.ph, 0.0004);
    look.lerp(lookGoal, k);
    if (!trip && Math.abs(cam.fov - fovGoal) > 0.01) {
      cam.fov = Math.abs(cam.fov - fovGoal) < 0.02 ? fovGoal : cam.fov + (fovGoal - cam.fov) * k;
      cam.updateProjectionMatrix();
    }
    const zk = reduced ? 1 : 0.18,
      moved =
        Math.abs(g.z - v.z) > 1e-4 || Math.abs(g.x - v.x) > 1e-4 || Math.abs(g.y - v.y) > 1e-4;
    if (moved) {
      v.z += (g.z - v.z) * zk;
      v.x += (g.x - v.x) * zk;
      v.y += (g.y - v.y) * zk;
      if (Math.abs(g.z - v.z) <= 1e-4) Object.assign(v, g);
      applyView();
    }
    place();
    desk?.update(sim, reduced);
    renderer.render(scene, cam);
    raf = requestAnimationFrame(frame);
  }
  resize();
  ro.observe(stage);
  io.observe(stage);
  place();
  raf = requestAnimationFrame(frame);

  function destroy() {
    cancelAnimationFrame(raf);
    raf = 0;
    visible = false;
    dead = true;
    ro.disconnect();
    io.disconnect();
    removeEventListener("resize", resize);
    desk?.root.traverse((o) => {
      o.geometry?.dispose();
      if (o.material)
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
          m.map?.dispose();
          m.dispose();
        });
    });
    renderer.dispose();
    renderer.forceContextLoss();
    el.remove();
  }
  return {
    destroy,
    // flies the camera to a pose ({ th, ph, r, look }), or home when none is given
    flyTo: (pose) => setView(pose ? { sway: false, center: false, ...pose } : "B"),
    setScreen: (s) => {
      screen = s;
      desk?.setScreen(s);
    },
    screenHit,
    press: (code) => desk?.press(code),
    setLocked: (v) => {
      locked = v;
      el.style.touchAction = v ? "pan-y" : "none";
      el.style.cursor = v ? "" : "grab";
    },
  };
}
const clamp = (v, [a, b]) => Math.max(a, Math.min(b, v));
