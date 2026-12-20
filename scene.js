// 3D "signal mesh": a wireframe core with region nodes on a sphere,
// packets travelling along arcs between them (multi-region WebRTC relay).
// On first load the globe assembles itself: points fly in from a scattered cloud.
import * as THREE from 'three';

const canvas = document.getElementById('scene');
const root = document.documentElement;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
} catch (e) {
  canvas.remove(); // no WebGL: page still works with the CSS background
}

function cssColor(name) {
  return new THREE.Color(getComputedStyle(root).getPropertyValue(name).trim() || '#ffffff');
}
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function init() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  const CAM_Z = 9;
  camera.position.set(0, 0, CAM_Z);

  const rig = new THREE.Group();
  scene.add(rig);

  // Core: icosahedron wireframe + inner solid
  const coreGeo = new THREE.IcosahedronGeometry(1.25, 1);
  const core = new THREE.Group();
  const coreLines = new THREE.LineSegments(
    new THREE.EdgesGeometry(coreGeo),
    new THREE.LineBasicMaterial({ transparent: true, opacity: 0.85 })
  );
  const coreSolid = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.08 }));
  core.add(coreLines, coreSolid);
  rig.add(core);

  // Dotted globe (fibonacci sphere) + scattered start cloud for the intro
  const R = 2.7;
  const N = 900;
  const target = new Float32Array(N * 3);
  const start = new Float32Array(N * 3);
  const delay = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = Math.PI * (3 - Math.sqrt(5)) * i;
    target.set([Math.cos(th) * r * R, y * R, Math.sin(th) * r * R], i * 3);

    const dir = new THREE.Vector3().randomDirection().multiplyScalar(7 + Math.random() * 9);
    start.set([dir.x, dir.y, dir.z], i * 3);
    delay[i] = Math.random() * 0.45 + (1 - Math.abs(y)) * 0.2; // equator lands a bit later
  }
  const pos = new Float32Array(start);
  const dotsGeo = new THREE.BufferGeometry();
  dotsGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dots = new THREE.Points(dotsGeo, new THREE.PointsMaterial({ size: 0.028, transparent: true, opacity: 0.7, sizeAttenuation: true }));
  rig.add(dots);

  // Network: region nodes, halos, arcs, packets
  const network = new THREE.Group();
  rig.add(network);
  const regions = [[40, -74], [37, -122], [51, 0], [1, 104], [35, 139], [21, 106], [-33, 151], [50, 8]];
  const toVec = ([lat, lon], r = R) => {
    const phi = (90 - lat) * Math.PI / 180;
    const th = (lon + 180) * Math.PI / 180;
    return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
  };
  const nodeMat = new THREE.MeshBasicMaterial();
  const nodes = regions.map((rg) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 12), nodeMat);
    m.position.copy(toVec(rg));
    network.add(m);
    return m;
  });
  const halos = nodes.map((n) => {
    const h = new THREE.Mesh(
      new THREE.RingGeometry(0.1, 0.13, 32),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, side: THREE.DoubleSide })
    );
    h.position.copy(n.position);
    h.lookAt(n.position.clone().multiplyScalar(2));
    network.add(h);
    return h;
  });

  const pairs = [[0, 2], [1, 4], [2, 5], [5, 3], [3, 6], [0, 1], [7, 5], [4, 5], [2, 7], [1, 6]];
  const arcMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.35 });
  const packetMat = new THREE.MeshBasicMaterial();
  const packets = [];
  const arcs = [];
  pairs.forEach(([a, b], i) => {
    const pa = nodes[a].position, pb = nodes[b].position;
    const mid = pa.clone().add(pb).multiplyScalar(0.5);
    mid.setLength(R + pa.distanceTo(pb) * 0.45);
    const curve = new THREE.QuadraticBezierCurve3(pa.clone(), mid, pb.clone());
    const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(60));
    const line = new THREE.Line(geo, arcMat);
    network.add(line);
    arcs.push(geo);
    for (let k = 0; k < 2; k++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), packetMat);
      network.add(p);
      packets.push({ mesh: p, curve, t: (i * 0.13 + k * 0.5) % 1, speed: 0.12 + (i % 4) * 0.03 });
    }
  });

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(3.2, 0.006, 8, 200),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.25 })
  );
  ring.rotation.x = Math.PI / 2.4;
  rig.add(ring);

  // Theme colours from CSS tokens
  function applyTheme() {
    const c = cssColor('--scene-core');
    const d = cssColor('--scene-dot');
    const s = cssColor('--signal');
    coreLines.material.color.copy(c);
    coreSolid.material.color.copy(c);
    dots.material.color.copy(d);
    nodeMat.color.copy(s);
    halos.forEach((h) => h.material.color.copy(s));
    arcMat.color.copy(c);
    packetMat.color.copy(s);
    ring.material.color.copy(d);
  }
  applyTheme();
  new MutationObserver(applyTheme).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  // Layout: globe sits right on desktop, centred and smaller on mobile
  // Layout. Desktop: centre the globe on the hero photo card and make it larger than the card,
  // so the network rings the photo instead of hiding behind it.
  // Stacked layouts (< 960px): park it in the top-right corner, faded, clear of the headline.
  let baseOpacity = 1;
  let scrollP = 0;
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const halfH = Math.tan((camera.fov / 2) * Math.PI / 180) * CAM_Z;
    const halfW = halfH * camera.aspect;
    const card = document.querySelector('.hero__card');
    if (w >= 960 && card) {
      const r = card.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + window.scrollY + r.height / 2;
      rig.position.x = (cx / w * 2 - 1) * halfW;
      rig.position.y = -(Math.min(cy, h * 0.62) / h * 2 - 1) * halfH;
      rig.scale.setScalar(1.2);
      baseOpacity = 1;
    } else {
      rig.position.x = halfW * 0.78;
      rig.position.y = halfH * 0.72;
      rig.scale.setScalar(w < 640 ? 0.62 : 0.8);
      baseOpacity = 0.5;
    }
    if (typeof onScroll === 'function') onScroll();
  }
  resize();
  window.addEventListener('resize', resize);
  // the card's size settles after fonts and the entrance animation
  window.addEventListener('load', resize);
  window.addEventListener('intro:reveal', () => setTimeout(resize, 1300), { once: true });

  // Pointer parallax + scroll
  const pointer = { x: 0, y: 0 };
  window.addEventListener('pointermove', (e) => {
    pointer.x = (e.clientX / window.innerWidth - 0.5) * 0.6;
    pointer.y = (e.clientY / window.innerHeight - 0.5) * 0.4;
  }, { passive: true });

  function onScroll() {
    scrollP = Math.min(window.scrollY / window.innerHeight, 3);
    canvas.style.opacity = String(baseOpacity * Math.max(0.18, 1 - scrollP * 0.7));
  }
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  // ---- Intro assembly ----
  // assembleT: -1 = waiting for the intro overlay, 0..ASSEMBLE = animating, >= ASSEMBLE = done
  const ASSEMBLE = 3.0;
  let assembleT = -1;
  let assembled = false;

  function setAssembly(t) {
    // points fly in from the cloud
    const attr = dotsGeo.attributes.position;
    for (let i = 0; i < N; i++) {
      const p = easeOutCubic(clamp01((t - delay[i]) / 1.6));
      const j = i * 3;
      attr.array[j] = start[j] + (target[j] - start[j]) * p;
      attr.array[j + 1] = start[j + 1] + (target[j + 1] - start[j + 1]) * p;
      attr.array[j + 2] = start[j + 2] + (target[j + 2] - start[j + 2]) * p;
    }
    attr.needsUpdate = true;
    dots.material.opacity = 0.7 * clamp01(t / 0.5);

    // core grows out with an overshoot
    core.scale.setScalar(Math.max(0.001, easeOutBack(clamp01((t - 0.3) / 1.0))));

    // arcs draw along their length, then nodes/packets pop in
    const arcP = easeInOutCubic(clamp01((t - 1.3) / 1.1));
    arcs.forEach((g) => g.setDrawRange(0, Math.ceil(61 * arcP)));
    const netP = clamp01((t - 1.9) / 0.8);
    nodes.forEach((n) => n.scale.setScalar(Math.max(0.001, easeOutBack(netP))));
    packets.forEach((p) => { p.mesh.visible = netP > 0.3; });
    halos.forEach((h) => { h.visible = netP > 0.5; });

    ring.scale.setScalar(Math.max(0.001, easeOutCubic(clamp01((t - 0.8) / 1.4))));
    ring.material.opacity = 0.25 * clamp01((t - 0.8) / 1.0);
  }

  function finishAssembly() {
    setAssembly(ASSEMBLE + 1);
    assembled = true;
  }

  if (reduceMotion || !root.classList.contains('intro-pending')) {
    // no overlay (reduced motion, or the intro already ended before this module loaded)
    if (reduceMotion) finishAssembly(); else assembleT = 0;
  } else {
    setAssembly(0);
    window.addEventListener('intro:reveal', () => { assembleT = 0; }, { once: true });
  }
  window.addEventListener('intro:skip-all', () => { if (!assembled) finishAssembly(); }, { once: true });

  // ---- Loop ----
  const clock = new THREE.Clock();
  let running = true;
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running && !reduceMotion) { clock.getDelta(); loop(); }
  });

  let spin = 0;
  let yaw = 0, yawTarget = 0, focus = 0, focusTarget = 0;
  window.addEventListener('panel:change', (e) => {
    const i = e.detail.index;
    yawTarget = i < 0 ? 0 : (i + 1) * 1.1;
    focusTarget = i < 0 ? 0 : 1;
    if (reduceMotion) { yaw = yawTarget; focus = focusTarget; frame(0, 0); }
  });
  function frame(dt, t) {
    if (!assembled && assembleT >= 0) {
      assembleT += dt;
      setAssembly(assembleT);
      if (assembleT >= ASSEMBLE) assembled = true;
    }
    const introP = assembled ? 1 : clamp01(assembleT / ASSEMBLE);
    // extra spin during assembly that eases out
    spin += dt * (0.08 + (1 - easeOutCubic(introP)) * 1.6);
    yaw += (yawTarget - yaw) * 0.05;
    focus += (focusTarget - focus) * 0.06;
    rig.rotation.y = spin + yaw;
    rig.rotation.x += ((pointer.y + scrollP * 0.25) - rig.rotation.x) * 0.04;
    rig.rotation.z += (-pointer.x * 0.3 - rig.rotation.z) * 0.04;
    // camera dolly-in from far away
    const dolly = assembleT < 0 ? 0 : easeOutCubic(introP);
    camera.position.z = (CAM_Z + 9 * (1 - dolly)) + scrollP * 1.2 - focus * 1.5;

    coreLines.rotation.x -= dt * 0.25;
    coreLines.rotation.y -= dt * 0.18;
    coreSolid.rotation.copy(coreLines.rotation);
    if (assembled) core.scale.setScalar(1 + Math.sin(t * 1.6) * 0.03);

    packets.forEach((p) => {
      p.t = (p.t + dt * p.speed) % 1;
      p.mesh.position.copy(p.curve.getPoint(p.t));
    });
    halos.forEach((h, i) => {
      const s = 1 + ((t * 0.6 + i * 0.17) % 1) * 1.8;
      h.scale.setScalar(s);
      h.material.opacity = 0.55 * (1 - (s - 1) / 1.8);
    });
    renderer.render(scene, camera);
  }

  function loop() {
    if (!running) return;
    frame(Math.min(clock.getDelta(), 0.05), clock.elapsedTime);
    requestAnimationFrame(loop);
  }

  if (reduceMotion) {
    frame(0, 0);
    window.addEventListener('resize', () => frame(0, 0));
    window.addEventListener('scroll', () => frame(0, 0), { passive: true });
  } else {
    loop();
  }
}

if (renderer) init();
