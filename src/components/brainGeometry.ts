import * as THREE from 'three';

/**
 *Deterministic hash for organic gyri/sulci and tumor lobe surface variation.
 */
function organicWave(x: number, y: number, z: number): number {
  const f1 = Math.sin(x * 4.2 + z * 3.1) * Math.cos(y * 3.7 - z * 2.4);
  const f2 = Math.sin(y * 6.5 + x * 5.2) * Math.cos(z * 5.8 + y * 2.1);
  const f3 = Math.cos(z * 8.4 - x * 4.6) * Math.sin(x * 7.1 + y * 4.4);
  return f1 * 0.055 + f2 * 0.028 + f3 * 0.015;
}

/**
 * Deform a unit sphere into one stylized cerebral hemisphere.
 * side = -1 (left) or +1 (right)
 * +Z = anterior (frontal), -Z = posterior (occipital), +Y = superior (parietal)
 */
export function buildHemisphereGeometry(
  side: -1 | 1,
  widthSeg = 28,
  heightSeg = 20
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, widthSeg, heightSeg);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const nx = v.x;
    const ny = v.y;
    const nz = v.z;

    // Base cortical proportions
    let x = nx * 1.08;
    let y = ny * 1.38;
    let z = nz * 2.28;

    // Flatten medial wall cleanly to form the longitudinal fissure
    const isMedial = (side === 1 && nx < 0) || (side === -1 && nx > 0);
    if (isMedial) {
      x *= 0.28;
    }

    // Offset hemisphere laterally from midline
    x += side * 0.72;

    // Subtle frontal rounding & occipital narrowing
    if (nz > 0) {
      x *= 1 - nz * 0.14;
      y *= 1 - nz * 0.12;
      z *= 0.96;
    } else {
      x *= 1 + nz * 0.18;
      y *= 1 + nz * 0.16;
      z *= 1.02;
    }

    // Raise superior crown & sculpt gentle ventral concave base
    if (ny < 0) {
      y *= 0.62;
      // Temporal lobe bulge laterally & slightly downward
      const tempMask =
        Math.exp(-Math.pow((nz - 0.06) / 0.52, 2)) *
        Math.exp(-Math.pow((ny + 0.55) / 0.42, 2)) *
        (isMedial ? 0.1 : 1.0);
      x += side * tempMask * 0.28;
      y -= tempMask * 0.24;
    } else {
      // Gentle sagittal arching
      y += 0.14 * Math.cos(nz * Math.PI * 0.45);
    }

    // Subtle upward shift so brainstem & cerebellum sit neatly underneath
    y += 0.34;

    // Gyri / sulci relief on lateral and dorsal cortex
    const relief = organicWave(x, y, z) * (isMedial ? 0.25 : 1.0);
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    x += (nx / len) * relief;
    y += (ny / len) * relief * 0.9;
    z += (nz / len) * relief;

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/** Build a compact, ribbed dual-lobed cerebellum geometry sitting posteriorly below the occipital lobes */
export function buildCerebellumGeometry(side: -1 | 1): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 18, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * 0.56;
    let y = pos.getY(i) * 0.44;
    let z = pos.getZ(i) * 0.58;
    // Fine horizontal folia ridges
    const folia = Math.sin(y * 18.0) * 0.024;
    x += folia + side * 0.48;
    y -= 0.98;
    z -= 1.32;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Build a subtle tapered brainstem silhouette connecting midbrain down through pons */
export function buildBrainstemGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.35, -0.35),
    new THREE.Vector3(0, -0.82, -0.68),
    new THREE.Vector3(0, -1.35, -0.88),
    new THREE.Vector3(0, -1.78, -0.96),
  ]);
  const geo = new THREE.TubeGeometry(curve, 16, 0.28, 12, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    // Taper gently inferiorly
    const t = THREE.MathUtils.clamp((-0.35 - y) / 1.45, 0, 1);
    const scale = 1.0 - t * 0.36;
    const cx = 0;
    const cz = -0.35 - t * 0.61;
    pos.setX(i, cx + (pos.getX(i) - cx) * scale);
    pos.setZ(i, cz + (pos.getZ(i) - cz) * (scale * 1.1));
  }
  geo.computeVertexNormals();
  return geo;
}

/** Sample a crisp cortical + cerebellum + brainstem point cloud */
export function buildBrainPointCloudGeometry(
  geos: THREE.BufferGeometry[],
  sampleCount = 2200
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const totalVerts = geos.reduce((acc, g) => acc + g.attributes.position.count, 0);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const cBase = new THREE.Color('#38bdf8');
  const cMid = new THREE.Color('#64748b');
  const cTip = new THREE.Color('#22d3ee');
  const tmp = new THREE.Color();

  for (const g of geos) {
    const attr = g.attributes.position;
    const share = Math.max(80, Math.round((attr.count / totalVerts) * sampleCount));
    for (let i = 0; i < share; i++) {
      const idx = Math.floor(rand() * attr.count);
      const jitter = (rand() - 0.5) * 0.03;
      const x = attr.getX(idx) + jitter;
      const y = attr.getY(idx) + jitter;
      const z = attr.getZ(idx) + jitter;
      positions.push(x, y, z);

      // Subtle dorsal-to-ventral color gradient
      const h = THREE.MathUtils.clamp((y + 1.4) / 3.2, 0, 1);
      tmp.copy(cMid).lerp(cBase, h * 0.65);
      if (rand() > 0.86) tmp.lerp(cTip, 0.55);
      colors.push(tmp.r, tmp.g, tmp.b);
    }
  }

  // Add subtle interior sparse scaffolding points for depth
  for (let i = 0; i < 160; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const r = 0.35 + rand() * 0.65;
    const x = Math.sin(phi) * Math.cos(theta) * r * 1.15;
    const y = Math.cos(phi) * r * 0.72 + 0.1;
    const z = Math.sin(phi) * Math.sin(theta) * r * 1.45;
    positions.push(x, y, z);
    colors.push(0.24, 0.42, 0.55);
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return out;
}

/** Generate a soft radial glow dot texture for point clouds & particles */
export function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2
  );
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.28, 'rgba(235,250,255,0.72)');
  grad.addColorStop(0.62, 'rgba(120,215,255,0.2)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Build a stereotactic reference base disc texture (sharp concentric rings + AP/ML markings) */
export function createStereotacticBaseTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  // Faint radial wash
  const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, 240);
  bg.addColorStop(0, 'rgba(34, 211, 238, 0.08)');
  bg.addColorStop(0.65, 'rgba(34, 211, 238, 0.025)');
  bg.addColorStop(1, 'rgba(11, 15, 23, 0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Concentric stereotactic rings
  [76, 132, 188, 232].forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = idx === 3 ? 'rgba(148,163,184,0.24)' : 'rgba(56,189,248,0.14)';
    ctx.lineWidth = idx === 3 ? 1.5 : 1;
    ctx.stroke();
  });

  // Crosshair axes
  ctx.strokeStyle = 'rgba(148,163,184,0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 232, cy);
  ctx.lineTo(cx + 232, cy);
  ctx.moveTo(cx, cy - 232);
  ctx.lineTo(cx, cy + 232);
  ctx.stroke();

  // Subtle compass tick marks around outer ring
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const inner = i % 3 === 0 ? 222 : 227;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * 232, cy + Math.sin(a) * 232);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(34,211,238,0.42)' : 'rgba(148,163,184,0.22)';
    ctx.stroke();
  }

  // Subtle anatomical orientation labels
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.textAlign = 'center';
  ctx.fillText('ANT', cx, cy + 216);
  ctx.fillText('POST', cx, cy - 206);
  ctx.fillText('L', cx - 210, cy + 4);
  ctx.fillText('R', cx + 210, cy + 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/** Build an irregular, nodular tumor core geometry */
export function buildTumorCoreGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.18, 3);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const bump =
      1 +
      0.24 * Math.sin(x * 16 + y * 12) +
      0.18 * Math.cos(z * 19 - x * 14) +
      0.14 * Math.sin(y * 23 + z * 11);
    pos.setXYZ(i, x * bump, y * bump, z * bump);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Build a smooth organic curved tract between two 3D node positions */
export function createTractCurve(
  from: [number, number, number],
  to: [number, number, number],
  archBias = 0.24
): THREE.CatmullRomCurve3 {
  const start = new THREE.Vector3(from[0], from[1], from[2]);
  const end = new THREE.Vector3(to[0], to[1], to[2]);
  const mid = start.clone().add(end).multiplyScalar(0.5);
  // Gently bow away from the brain center so tracts arc along anatomical bundles
  const outward = mid.clone().sub(new THREE.Vector3(0, 0.1, 0));
  if (outward.lengthSq() < 0.01) outward.set(0, 1, 0);
  outward.normalize();
  const dist = start.distanceTo(end);
  mid.addScaledVector(outward, Math.min(0.42, dist * archBias));
  mid.y += Math.min(0.22, dist * 0.08);
  return new THREE.CatmullRomCurve3([start, mid, end]);
}
