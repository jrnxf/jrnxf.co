// The app around the voxel desk: the renderer and an orbit camera. `startDesk` returns a handle whose `destroy` undoes it all.

import {
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CubicBezierCurve3,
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

export function startDesk({ stage, backdrop = "white", onFirstFrame = null }) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const phone = () => innerWidth < 720;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  const pixelRatio = () => Math.min(devicePixelRatio || 1, phone() ? 1.5 : 2);
  // the monitor's canvas size, picked once at load. In the projects view the screen spans about 60% of the
  // canvas's width in device pixels (20 of the 34 units the camera frames). Past 2500 device pixels the screen
  // is over about 1500 pixels wide, more than a 1280x720 canvas holds, so it gets 1920x1080 and the picker's
  // type stays sharp. Phones and small windows stay at 1280x720.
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
  // Every camera move is one timed, eased tween: the opening move from side on (D) to over his shoulder (B),
  // and each flyTo. The cubic ease-in-out starts and ends at rest, so the first frames creep instead of
  // jumping, and the move takes the same time at any frame rate. A move that starts during another one
  // keeps the speed the camera has, and turns it toward the new target, so nothing stops dead. Touching
  // the scene cancels it where it is.
  // A pose is a flat list: [th, ph, r, look x, look y, look z, window x, window y, zoom, lens]
  let tween = null;
  const INTRO_MS = 5000,
    FLY_MS = 900;
  // the pose the camera is heading for, and the pose it is in right now
  const poseNow = () => [
    goal.th,
    goal.ph,
    goal.r,
    ...lookGoal.toArray(),
    home.x,
    home.y,
    1,
    fovGoal,
  ];
  const poseSeen = () => [sph.th, sph.ph, sph.r, ...look.toArray(), v.x, v.y, v.z, cam.fov];
  function usePose([th, ph, r, lx, ly, lz, hx, hy, z, fov]) {
    sph.th = goal.th = th;
    sph.ph = goal.ph = ph;
    sph.r = goal.r = r;
    look.set(lx, ly, lz);
    lookGoal.set(lx, ly, lz);
    g.z = v.z = z;
    g.x = v.x = hx;
    g.y = v.y = hy;
    cam.fov = fov;
    cam.updateProjectionMatrix();
    applyView();
  }
  // the ease, its slope, and the Hermite curve that adds a start speed m0 and still ends at rest
  const inOut = (u) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2),
    inOutSlope = (u) => (u < 0.5 ? 12 * u ** 2 : 12 * (1 - u) ** 2),
    h10 = (u) => u ** 3 - 2 * u ** 2 + u,
    h10Slope = (u) => 3 * u ** 2 - 4 * u + 1,
    // a trip's sine ease leaves at once, where the cubic one sits still for its first quarter
    sine = (u) => 0.5 - Math.cos(Math.PI * u) / 2,
    // a dive into the screen closes its distance to the screen by the same share each moment (so a far
    // start does not sit still and then rush), after a short soft start, and is still moving when it arrives
    diveW = (u) => (u < 0.2 ? (u * u) / 0.4 : u - 0.1) / 0.9,
    diveEase = (d0, d1) => (u) => (d0 - d0 * (d1 / d0) ** diveW(u)) / (d0 - d1);
  const progress = (t, now) => (t.t0 == null ? 0 : Math.min(1, (now - t.t0) / t.ms));
  // how fast each part of the pose moves now, per millisecond
  function speedNow() {
    // a trip's camera rides its curve, not the straight mix of poses this measures
    if (!tween || tween.curve) return null;
    const { a, b, m0, ms } = tween,
      u = progress(tween, performance.now());
    if (u === 1) return null;
    return a.map((x, i) => ((b[i] - x) * inOutSlope(u) + m0[i] * h10Slope(u)) / ms);
  }
  function startTween(a, view, ms, speed = null) {
    setView(view);
    const b = poseNow();
    // turn the short way round: a drag can leave th any number of turns away
    b[0] = a[0] + Math.atan2(Math.sin(b[0] - a[0]), Math.cos(b[0] - a[0]));
    usePose(a);
    // the clock starts at the frame now on screen, so the next frame already moves: a move that took over
    // from another one would otherwise stand still for a frame. Before any frame it starts on the first one
    const t0 = performance.now() - lastNow < 100 ? lastNow : null;
    tween = { a, b, ms, t0, m0: a.map((_, i) => (speed ? speed[i] * ms : 0)) };
  }
  function startIntro() {
    if (reduced) return;
    setView("D");
    startTween(poseNow(), "B", INTRO_MS);
    tween.intro = true;
  }
  // where a pose puts the camera
  const camAt = ([th, ph, r, lx, ly, lz]) =>
    new THREE.Vector3(
      lx + r * Math.sin(ph) * Math.sin(th),
      ly + r * Math.cos(ph),
      lz + r * Math.sin(ph) * Math.cos(th),
    );
  // A trip flies the camera along a curve to a pose that sits close in by the sitter (one with an `arrive`
  // handle), so it goes around him rather than through him. The curve starts from wherever the camera is:
  // it carries straight on toward the pose, then curls in from the handle's side, mirrored to the side of
  // him the camera starts on. So the path follows from where the camera is, not a fixed route. It must keep
  // 1.2 units off every voxel until the last stretch into the pose, which sits in a tight pocket; a tighter
  // curl is tried next, then the pose's `via` waypoints. The way back retraces the same kind of curve.
  let lastTrip = null;
  const TRIP_MS = 1600;
  // the curve from a far point to a pose's camera spot (near), or null when no clear one is found
  function planTrip(far, near, { arrive, via }) {
    const side = far.x >= near.x ? 1 : -1;
    const clear = (c) => {
      for (let i = 0; i <= 60; i++) {
        const q = c.getPointAt(i / 60);
        if (q.distanceTo(near) > 1.6 && desk.clearance(q) < 1.2) return false;
      }
      return true;
    };
    for (const k of [1, 0.75, 0.5]) {
      const handle = new THREE.Vector3(arrive[0] * side, arrive[1], arrive[2])
        .multiplyScalar(k)
        .add(near);
      const c = new CubicBezierCurve3(far, far.clone().lerp(near, 0.4), handle, near);
      if (clear(c)) return c;
    }
    // a Catmull-Rom curve through the waypoints, sampled by arc length so the speed follows the ease
    if (via?.length) {
      const pts = [far, ...via.map((w) => new THREE.Vector3(...w)), near];
      return new CatmullRomCurve3(pts, false, "centripetal");
    }
    return null;
  }
  // fly from wherever the camera is now, so a second move during the first one carries on without a jump
  function flyTo(view) {
    // the camera is in that view or on its way there already: a new move would cut the opening move short
    if (PRESETS[view] === preset) return;
    const p = typeof view === "string" ? PRESETS[view] : view;
    const out = p?.arrive ? p : null,
      back = out ? null : lastTrip;
    lastTrip = out;
    if (reduced || !desk) return setView(view);
    startTween(poseSeen(), view, FLY_MS, speedNow());
    // a short hop (another framing of the monitor) eases straight there
    const from = camAt(tween.a),
      to = camAt(tween.b);
    if (!(out || back) || from.distanceTo(to) <= 8) return;
    // the way back is the way out, flown backward
    const trip = out ? planTrip(from, to, out) : planTrip(to, from, back);
    if (!trip) return;
    tween.curve = out ? trip : { getPointAt: (u) => trip.getPointAt(1 - u) };
    const end = trip.points ? trip.points.at(out ? -1 : 0) : out ? trip.v3 : trip.v0;
    tween.moveEnd = (p) => {
      end.copy(p);
      trip.updateArcLengths();
    };
    const dv = out ?? back;
    if (dv.dive) {
      const at = new THREE.Vector3(...dv.look),
        near = out ? to : from,
        far = out ? from : to;
      const e = diveEase(far.distanceTo(at), near.distanceTo(at));
      tween.ease = out ? e : (u) => 1 - e(1 - u);
      // the lens widens in step with the distance closing, so the screen only ever grows on the way in (a
      // plain mix widened the lens before the camera had come much closer: it looked like a zoom out)
      tween.lensAt = out ? diveW : (u) => 1 - diveW(1 - u);
    }
    tween.ms = TRIP_MS;
    tween.m0.fill(0);
  }
  // stop the tween and let the camera ease on to its target, for when the target moves (a resize)
  function settleTween() {
    if (!tween) return;
    const [th, ph, r, lx, ly, lz, hx, hy] = tween.b;
    tween = null;
    Object.assign(goal, { th, ph, r });
    lookGoal.set(lx, ly, lz);
    Object.assign(g, { x: hx, y: hy, z: 1 });
  }
  function stepTween(now) {
    tween.t0 ??= now;
    const { a, b, m0, curve } = tween,
      u = progress(tween, now),
      e = tween.ease ? tween.ease(u) : curve ? sine(u) : inOut(u),
      h = h10(u);
    const q = a.map((x, i) => x + (b[i] - x) * e + m0[i] * h);
    if (tween.lensAt) {
      const t0 = Math.tan((a[9] * Math.PI) / 360),
        t1 = Math.tan((b[9] * Math.PI) / 360);
      q[9] = (Math.atan(t0 * (t1 / t0) ** tween.lensAt(u)) * 360) / Math.PI;
    }
    // on a trip the camera rides the curve: th, ph and r follow from where it is and where it looks
    if (curve) {
      const d = curve.getPointAt(e).sub(new THREE.Vector3(q[3], q[4], q[5])),
        r = d.length();
      q.splice(0, 3, Math.atan2(d.x, d.z), Math.acos(clamp(d.y / r, [-1, 1])), r);
    }
    usePose(u === 1 ? b : q);
    if (u === 1) tween = null;
  }
  function setView(name) {
    const p = typeof name === "string" ? PRESETS[name] : name;
    if (!p) return;
    preset = p;
    tween = null;
    goal.th = p.th;
    goal.ph = p.ph;
    fovGoal = p.fov ?? FOV;
    lookGoal.set(...(p.look ?? [DESK_LOOK[0], autoY(), DESK_LOOK[2]]));
    goal.r = distance();
    g.z = 1;
    reframe(false);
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
  let sized = "";
  function resize() {
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h) return;
    // a call with nothing changed does nothing. The observer always reports once when it starts, and Safari
    // sends that report after the first frame is drawn: it would stop the opening move one frame in
    const size = `${w} ${h} ${pixelRatio()}`;
    if (size === sized) return;
    sized = size;
    // re-read the pixel ratio so browser zoom (which changes it) redraws sharp
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    if (preset.refit) preset = { ...preset, ...preset.refit(w / h) };
    // the opening move carries on through a resize, from the same moment, between the two views as they
    // are at the new size. A phone browser resizes the page as it settles its toolbars, about a second in
    if (tween?.intro) {
      const { t0 } = tween;
      startIntro();
      tween.t0 = t0;
      if (t0 != null) stepTween(lastNow);
      draw();
      return;
    }
    // a trip flies on through a resize (opening the projects view can nudge the stage's size), to where its
    // view sits at the new size: its end moves, and the curve's end with it
    if (tween?.curve) {
      const trip = tween;
      setView(preset);
      tween = trip;
      const b = poseNow();
      b[0] = trip.a[0] + Math.atan2(Math.sin(b[0] - trip.a[0]), Math.cos(b[0] - trip.a[0]));
      trip.b = b;
      trip.moveEnd(camAt(b));
      draw();
      return;
    }
    // a tall screen backs the camera off so the whole desk fits, and looks a little higher
    settleTween();
    if (preset.r == null) {
      if (!preset.look) lookGoal.y = look.y = autoY();
      goal.r = sph.r = distance();
    } else if (preset.refit) {
      goal.r = preset.r;
      fovGoal = preset.fov;
    }
    cam.updateProjectionMatrix();
    computeHome();
    if (g.z === 1) {
      g.x = v.x = home.x;
      g.y = v.y = home.y;
    }
    applyView();
    draw();
  }
  // a new size clears the canvas, and the next frame comes after the browser paints: draw now, so no
  // empty frame shows
  function draw() {
    if (!desk) return;
    place();
    renderer.render(scene, cam);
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
      tween = null;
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
    tween = null;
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
    // anything solid in front of the screen (his head, from over his shoulder) takes the pointer instead
    ray.far = at.distance - 0.05;
    const hidden = ray
      .intersectObject(desk.root, true)
      .some((h) => h.object !== desk.screenMesh && !h.object.material.transparent);
    ray.far = Infinity;
    if (hidden) return null;
    return hitPicker(at.uv.x * 640, (1 - at.uv.y) * 360) ?? { kind: "screen" };
  }
  el.addEventListener("pointercancel", endDrag);
  el.style.cursor = "grab";

  // ---------- loop ----------
  // the room only renders while it is on screen, so scrolling past it costs nothing
  let raf = 0,
    visible = true,
    sim = 0,
    started = false,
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
    // the clock starts on the first frame that has the voxels, so that frame looks the same on every load:
    // it is the frame the page's still picture shows (demos/still.ts)
    const dt = lastNow && started ? now - lastNow : 0;
    started ||= !!desk;
    sim += dt;
    lastNow = now;
    // the sway swings evenly around wherever the view rests: each time it starts, it starts from zero
    if (tween) stepTween(now);
    if (!tween && !reduced && !locked && preset.sway !== false && !drag && now - lastMove > 2500) {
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
    if (!tween && Math.abs(cam.fov - fovGoal) > 0.01) {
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
    // the first frame with the voxels in it: the still picture under the canvas goes in this same frame
    if (desk && onFirstFrame) {
      onFirstFrame();
      onFirstFrame = null;
    }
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
    flyTo: (pose) => flyTo(pose ? { sway: false, center: false, ...pose } : "B"),
    setScreen: (s) => {
      screen = s;
      desk?.setScreen(s);
    },
    screenHit,
    setLocked: (v) => {
      locked = v;
      el.style.touchAction = v ? "pan-y" : "none";
      el.style.cursor = v ? "" : "grab";
    },
  };
}
const clamp = (v, [a, b]) => Math.max(a, Math.min(b, v));
