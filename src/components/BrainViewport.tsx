import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { BRAIN_NODES, DIRECTED_TRACTS, NODE_MAP } from '../sim/connectome';
import type { NodeId, SimulationStep } from '../sim/types';
import { YEARS } from '../sim/engine';
import {
  buildBrainPointCloudGeometry,
  buildBrainstemGeometry,
  buildCerebellumGeometry,
  buildHemisphereGeometry,
  buildTumorCoreGeometry,
  createSoftGlowTexture,
  createStereotacticBaseTexture,
  createTractCurve,
} from './brainGeometry';

interface BrainViewportProps {
  currentStep: SimulationStep;
  selectedNodeId: NodeId;
  onSelectNode: (id: NodeId) => void;
  year: number;
  isPlaying: boolean;
  onYearChange: (y: number) => void;
  onTogglePlay: () => void;
  tumorEnabled: boolean;
  tumorSeedNode: NodeId;
}

const COLOR_CYAN = new THREE.Color('#06b6d4');
const COLOR_AMBER = new THREE.Color('#f59e0b');
const COLOR_CORAL = new THREE.Color('#e11d48');
const COLOR_MAGENTA = new THREE.Color('#c026d3');
const COLOR_CRIMSON = new THREE.Color('#be123c');
const COLOR_TRACT_BASE = new THREE.Color('#1e4e68');
const _tmpColor = new THREE.Color();
const _tmpVec = new THREE.Vector3();
const _tmpMatrix = new THREE.Matrix4();
const _tmpScale = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _camGoalPos = new THREE.Vector3(5.6, 2.5, 5.2);
const _camGoalTarget = new THREE.Vector3(0, 0.05, 0.05);

export function BrainViewport({
  currentStep,
  selectedNodeId,
  onSelectNode,
  year,
  isPlaying,
  onYearChange,
  onTogglePlay,
  tumorEnabled,
  tumorSeedNode,
}: BrainViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const stateRef = useRef({
    currentStep,
    selectedNodeId,
    tumorEnabled,
    tumorSeedNode,
    onSelectNode,
  });

  stateRef.current = {
    currentStep,
    selectedNodeId,
    tumorEnabled,
    tumorSeedNode,
    onSelectNode,
  };

  const resetCamRef = useRef<(() => void) | null>(null);
  const [hoveredNode, setHoveredNode] = useState<{
    id: NodeId;
    x: number;
    y: number;
  } | null>(null);
  const hoveredIdRef = useRef<NodeId | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    // Detect software WebGL strictly from renderer string
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL rendering is unavailable in this browser context.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = false;
    renderer.setClearColor('#0b0f17', 1);
    const width = Math.max(1, mount.clientWidth);
    const height = Math.max(1, mount.clientHeight);
    renderer.setSize(width, height);
    renderer.domElement.setAttribute('data-testid', 'neurodrift-canvas');
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b0f17');
    scene.fog = new THREE.FogExp2('#0b0f17', 0.042);

    // Studio environment map for crisp Fresnel / clearcoat glass highlights
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 60);
    camera.position.copy(_camGoalPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(_camGoalTarget);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.minDistance = 3.8;
    controls.maxDistance = 12.5;
    controls.maxPolarAngle = Math.PI * 0.88;
    controls.update();

    let camAnimating = false;
    resetCamRef.current = () => {
      camAnimating = true;
    };
    controls.addEventListener('start', () => {
      camAnimating = false;
    });

    // Warm/cool balanced 3-point rig
    const hemiLight = new THREE.HemisphereLight('#7dd3fc', '#0f172a', 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff1e0', 1.65);
    keyLight.position.set(6, 7, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#22d3ee', 1.15);
    rimLight.position.set(-6, 4, -5);
    scene.add(rimLight);

    const underLight = new THREE.DirectionalLight('#3b82f6', 0.55);
    underLight.position.set(0, -6, 2);
    scene.add(underLight);

    // Root brain assembly
    const brainGroup = new THREE.Group();
    scene.add(brainGroup);

    // 1. Translucent dual-hemisphere glass shell + cerebellum + brainstem
    const leftHemiGeo = buildHemisphereGeometry(-1);
    const rightHemiGeo = buildHemisphereGeometry(1);
    const leftCbGeo = buildCerebellumGeometry(-1);
    const rightCbGeo = buildCerebellumGeometry(1);
    const stemGeo = buildBrainstemGeometry();

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#38bdf8',
      metalness: 0.08,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    const wireMat = new THREE.LineBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.095,
      depthWrite: false,
    });

    const shellGeos = [leftHemiGeo, rightHemiGeo, leftCbGeo, rightCbGeo, stemGeo];
    const shellMeshes: THREE.Mesh[] = [];
    const wireMeshes: THREE.LineSegments[] = [];
    const edgeGeos: THREE.WireframeGeometry[] = [];

    shellGeos.forEach((geo, idx) => {
      const m = new THREE.Mesh(geo, glassMat);
      m.renderOrder = idx === 4 ? 1 : 2;
      brainGroup.add(m);
      shellMeshes.push(m);

      // Subtle cortical wireframe silhouette on cerebral hemispheres & cerebellum
      if (idx < 4) {
        const wf = new THREE.WireframeGeometry(geo);
        edgeGeos.push(wf);
        const lines = new THREE.LineSegments(wf, wireMat);
        lines.renderOrder = 3;
        brainGroup.add(lines);
        wireMeshes.push(lines);
      }
    });

    // 2. Cortical point-cloud silhouette
    const glowTex = createSoftGlowTexture();
    const pointCloudGeo = buildBrainPointCloudGeometry(shellGeos, 2100);
    const pointCloudMat = new THREE.PointsMaterial({
      size: 0.048,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const pointCloud = new THREE.Points(pointCloudGeo, pointCloudMat);
    pointCloud.renderOrder = 4;
    brainGroup.add(pointCloud);

    // 3. Stereotactic reference base disc
    const baseTex = createStereotacticBaseTexture(renderer.capabilities.getMaxAnisotropy());
    const baseGeo = new THREE.PlaneGeometry(6.6, 6.6);
    const baseMat = new THREE.MeshBasicMaterial({
      map: baseTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const baseDisc = new THREE.Mesh(baseGeo, baseMat);
    baseDisc.rotation.x = -Math.PI / 2;
    baseDisc.position.y = -1.96;
    brainGroup.add(baseDisc);

    // 4. Directed white-matter tracts
    const tractData = DIRECTED_TRACTS.map((t) => {
      const curve = createTractCurve(
        NODE_MAP[t.from].position,
        NODE_MAP[t.to].position
      );
      const pts = curve.getPoints(20);
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: COLOR_TRACT_BASE.clone(),
        transparent: true,
        opacity: 0.28 + t.weight * 0.22,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 5;
      brainGroup.add(line);
      return { def: t, curve, geo, mat, line };
    });

    // 5. Animated directional pulse particles along tracts (InstancedMesh)
    const PARTICLES_PER_TRACT = 3;
    const totalParticles = tractData.length * PARTICLES_PER_TRACT;
    const particleGeo = new THREE.SphereGeometry(0.017, 8, 8);
    const particleMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, totalParticles);
    particleMesh.frustumCulled = false;
    particleMesh.renderOrder = 8;
    const particleOffsets = new Float32Array(totalParticles);
    for (let i = 0; i < totalParticles; i++) {
      particleOffsets[i] = (i % PARTICLES_PER_TRACT) / PARTICLES_PER_TRACT + Math.random() * 0.18;
    }
    brainGroup.add(particleMesh);

    // 6. 14 Composite Multi-Part Connectome Nodes
    const coreGeo = new THREE.SphereGeometry(0.086, 20, 16);
    const ringGeo = new THREE.TorusGeometry(0.165, 0.011, 8, 32);
    const cageGeo = new THREE.IcosahedronGeometry(0.135, 0);
    const hitGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    const hitTargets: THREE.Mesh[] = [];
    const nodeVisuals = new Map<
      NodeId,
      {
        group: THREE.Group;
        core: THREE.Mesh;
        coreMat: THREE.MeshStandardMaterial;
        halo: THREE.Sprite;
        haloMat: THREE.SpriteMaterial;
        ring: THREE.Mesh;
        ringMat: THREE.MeshBasicMaterial;
        cage?: THREE.LineSegments;
        worldPos: THREE.Vector3;
      }
    >();

    const cageEdgesGeo = new THREE.EdgesGeometry(cageGeo);

    for (const def of BRAIN_NODES) {
      const group = new THREE.Group();
      group.position.set(def.position[0], def.position[1], def.position[2]);

      const coreMat = new THREE.MeshStandardMaterial({
        color: COLOR_CYAN.clone(),
        emissive: COLOR_CYAN.clone(),
        emissiveIntensity: 0.65,
        roughness: 0.24,
        metalness: 0.18,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.renderOrder = 10;
      group.add(core);

      const haloMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: COLOR_CYAN.clone(),
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.scale.setScalar(0.56);
      halo.renderOrder = 9;
      group.add(halo);

      const ringMat = new THREE.MeshBasicMaterial({
        color: COLOR_CYAN.clone(),
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.renderOrder = 11;
      group.add(ring);

      let cage: THREE.LineSegments | undefined;
      if (def.group === 'Neuromodulatory Hubs' || def.vulnerability >= 1.32) {
        const cageMat = new THREE.LineBasicMaterial({
          color: '#7dd3fc',
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
        });
        cage = new THREE.LineSegments(cageEdgesGeo, cageMat);
        group.add(cage);
      }

      // Dedicated forgiving hit proxy for raycasting
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.layers.set(1);
      hitMesh.userData.nodeId = def.id;
      group.add(hitMesh);
      hitTargets.push(hitMesh);

      brainGroup.add(group);
      nodeVisuals.set(def.id, {
        group,
        core,
        coreMat,
        halo,
        haloMat,
        ring,
        ringMat,
        cage,
        worldPos: new THREE.Vector3(def.position[0], def.position[1], def.position[2]),
      });
    }

    // 7. Tumor Mass Assembly + Invasion Tendrils
    const tumorGroup = new THREE.Group();
    tumorGroup.visible = false;
    brainGroup.add(tumorGroup);

    const tumorCoreGeo = buildTumorCoreGeometry();
    const tumorCoreMat = new THREE.MeshStandardMaterial({
      color: '#be123c',
      emissive: '#c026d3',
      emissiveIntensity: 0.92,
      roughness: 0.42,
      metalness: 0.14,
    });
    const tumorCoreMesh = new THREE.Mesh(tumorCoreGeo, tumorCoreMat);
    tumorCoreMesh.renderOrder = 14;
    tumorGroup.add(tumorCoreMesh);

    const tumorAuraMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: '#d946ef',
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tumorAuraMesh = new THREE.Sprite(tumorAuraMat);
    tumorAuraMesh.scale.setScalar(0.95);
    tumorAuraMesh.renderOrder = 13;
    tumorGroup.add(tumorAuraMesh);

    // 3 irregular satellite tumor buds
    const tumorBuds: THREE.Mesh[] = [];
    const budOffsets = [
      [0.14, 0.08, 0.09],
      [-0.12, 0.1, -0.07],
      [0.05, -0.13, 0.1],
    ];
    for (const [bx, by, bz] of budOffsets) {
      const bud = new THREE.Mesh(tumorCoreGeo, tumorCoreMat);
      bud.position.set(bx, by, bz);
      bud.scale.setScalar(0.45);
      bud.renderOrder = 14;
      tumorGroup.add(bud);
      tumorBuds.push(bud);
    }

    // Pre-allocate up to 4 dynamic invasion tendril meshes (tube + tip glow)
    const MAX_TENDRILS = 4;
    const tendrils: Array<{
      line: THREE.Line;
      geo: THREE.BufferGeometry;
      mat: THREE.LineBasicMaterial;
      tip: THREE.Mesh;
      tipMat: THREE.MeshBasicMaterial;
      pulse: THREE.Mesh;
      curve: THREE.CatmullRomCurve3 | null;
      lastKey: string;
    }> = [];
    const tipGeo = new THREE.ConeGeometry(0.045, 0.14, 10);
    tipGeo.rotateX(Math.PI / 2);
    const tendrilPulseGeo = new THREE.SphereGeometry(0.042, 10, 8);

    for (let i = 0; i < MAX_TENDRILS; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(25 * 3), 3)
      );
      const mat = new THREE.LineBasicMaterial({
        color: i === 0 ? '#f43f5e' : '#d946ef',
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.renderOrder = 12;
      brainGroup.add(line);

      const tipMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? '#f43f5e' : '#d946ef',
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const tip = new THREE.Mesh(tipGeo, tipMat);
      tip.visible = false;
      tip.renderOrder = 13;
      brainGroup.add(tip);

      const pulse = new THREE.Mesh(tendrilPulseGeo, tipMat);
      pulse.visible = false;
      pulse.renderOrder = 13;
      brainGroup.add(pulse);

      tendrils.push({
        line,
        geo,
        mat,
        tip,
        tipMat,
        pulse,
        curve: null,
        lastKey: '',
      });
    }

    // Raycasting
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2(-10, -10);
    let lastRaycast = 0;
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      return { localX: ev.clientX - rect.left, localY: ev.clientY - rect.top };
    };

    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastRaycast < 45) return;
      lastRaycast = now;
      const { localX, localY } = updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0) {
        const nid = hits[0].object.userData.nodeId as NodeId;
        hoveredIdRef.current = nid;
        renderer.domElement.style.cursor = 'pointer';
        setHoveredNode({ id: nid, x: localX, y: localY });
      } else if (hoveredIdRef.current !== null) {
        hoveredIdRef.current = null;
        renderer.domElement.style.cursor = 'grab';
        setHoveredNode(null);
      }
    };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      const dx = ev.clientX - pointerDownPos.x;
      const dy = ev.clientY - pointerDownPos.y;
      if (dx * dx + dy * dy > 36) return; // Drag orbit, not click
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0) {
        const nid = hits[0].object.userData.nodeId as NodeId;
        stateRef.current.onSelectNode(nid);
      }
    };

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglError('WebGL context lost — please refresh to restore the 3D viewport.');
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.style.cursor = 'grab';

    const onResize = () => {
      if (!mount) return;
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(mount);

    // Pre-warm shaders on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      if (camAnimating) {
        const k = 1 - Math.exp(-6 * dt);
        camera.position.lerp(_camGoalPos, k);
        controls.target.lerp(_camGoalTarget, k);
        if (camera.position.distanceTo(_camGoalPos) < 0.02) {
          camAnimating = false;
        }
      }
      controls.update();

      const {
        currentStep: step,
        selectedNodeId: selId,
        tumorEnabled: tOn,
        tumorSeedNode: tSeed,
      } = stateRef.current;

      // Subtle living breathing motion on outer cortical point cloud
      pointCloud.rotation.y = Math.sin(elapsed * 0.16) * 0.012;

      // Update 14 nodes based on current biophysical state
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      for (const def of BRAIN_NODES) {
        const vis = nodeVisuals.get(def.id);
        const snap = step.nodes[def.id];
        if (!vis || !snap) continue;

        const isSel = def.id === selId;
        const isHov = def.id === hoveredIdRef.current;
        const isTumorSeed = tOn && def.id === tSeed;

        if (isTumorSeed) {
          _tmpColor.copy(COLOR_CRIMSON).lerp(COLOR_MAGENTA, 0.35 + 0.25 * Math.sin(elapsed * 3.1));
        } else if (snap.state === 'degenerating') {
          _tmpColor.copy(COLOR_CORAL);
        } else if (snap.state === 'compensating') {
          _tmpColor.copy(COLOR_AMBER);
        } else {
          _tmpColor.copy(COLOR_CYAN);
        }

        vis.coreMat.color.copy(_tmpColor);
        vis.coreMat.emissive.copy(_tmpColor);
        vis.coreMat.emissiveIntensity =
          isSel || isHov ? 0.92 : snap.state === 'homeostatic' ? 0.56 : 0.78;

        const stressScale = 0.92 + (snap.stress / 100) * 0.26;
        const pulseScale = isSel ? 1.15 + Math.sin(elapsed * 3.5) * 0.04 : isHov ? 1.1 : 1;
        vis.core.scale.setScalar(stressScale * pulseScale);

        vis.haloMat.color.copy(_tmpColor);
        vis.haloMat.opacity =
          isSel ? 0.62 : isHov ? 0.55 : 0.3 + (snap.stress / 100) * 0.22;
        vis.halo.scale.setScalar(stressScale * (isSel ? 0.72 : 0.54));

        vis.ringMat.color.copy(_tmpColor);
        vis.ringMat.opacity = isSel ? 0.95 : isHov ? 0.78 : isTumorSeed ? 0.85 : 0.32;
        vis.ring.scale.setScalar(isSel ? 1.24 : isHov ? 1.15 : 1.0);
        vis.ring.rotation.z = elapsed * (isSel ? 1.1 : 0.32);

        if (vis.cage) {
          vis.cage.rotation.y = elapsed * 0.22;
          vis.cage.rotation.x = elapsed * 0.14;
        }

        // Project 3D node position to DOM overlay label directly (no React setState!)
        const labelEl = labelRefs.current[def.id];
        if (labelEl) {
          _tmpVec.copy(vis.worldPos).project(camera);
          const inFront = _tmpVec.z >= -1 && _tmpVec.z <= 1;
          const sx = ((_tmpVec.x + 1) * 0.5) * w;
          const sy = ((-_tmpVec.y + 1) * 0.5) * h;
          const visible = inFront && sx > 16 && sx < w - 16 && sy > 28 && sy < h - 72;
          labelEl.style.opacity = visible ? '1' : '0';
          labelEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${(sy - 21).toFixed(1)}px, 0) translate(-50%, -100%)`;
        }
      }

      // Update directed white-matter tracts & pulse particles
      let pIdx = 0;
      for (const tr of tractData) {
        const src = step.nodes[tr.def.from];
        const drive = src ? src.propagationDrive : 0;
        const speed = 0.2 + drive * 0.58;

        if (src?.state === 'degenerating') {
          _tmpColor.copy(COLOR_CORAL);
        } else if (src?.state === 'compensating') {
          _tmpColor.copy(COLOR_AMBER);
        } else {
          _tmpColor.copy(COLOR_TRACT_BASE).lerp(COLOR_CYAN, 0.22 + drive * 0.45);
        }

        tr.mat.color.copy(_tmpColor);
        tr.mat.opacity = 0.22 + tr.def.weight * 0.18 + drive * 0.46;

        for (let k = 0; k < PARTICLES_PER_TRACT; k++) {
          const u = (particleOffsets[pIdx] + elapsed * speed) % 1;
          tr.curve.getPointAt(u, _tmpVec);
          const pScale = 0.65 + drive * 0.85;
          _tmpScale.setScalar(pScale);
          _tmpMatrix.compose(_tmpVec, _tmpQuat, _tmpScale);
          particleMesh.setMatrixAt(pIdx, _tmpMatrix);
          particleMesh.setColorAt(pIdx, _tmpColor);
          pIdx++;
        }
      }
      particleMesh.instanceMatrix.needsUpdate = true;
      if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;

      // Update Tumor Mass & Directional Invasion Tendrils
      const tumor = step.tumor;
      if (tOn && tumor) {
        const seedPos = NODE_MAP[tumor.seedNode].position;
        tumorGroup.visible = true;
        tumorGroup.position.set(seedPos[0], seedPos[1], seedPos[2]);
        const massScale = 0.72 + Math.min(tumor.effectiveMass, 18) * 0.085;
        const breath = 1 + Math.sin(elapsed * 2.6) * 0.05;
        tumorCoreMesh.scale.setScalar(massScale * breath);
        tumorCoreMesh.rotation.y = elapsed * 0.35;
        tumorCoreMesh.rotation.x = Math.sin(elapsed * 0.42) * 0.25;
        tumorAuraMesh.scale.setScalar(massScale * (0.98 + Math.sin(elapsed * 1.9) * 0.06));
        tumorAuraMat.opacity = 0.5 + Math.min(0.28, tumor.volumeIndex * 0.0028);
        tumorBuds.forEach((b, i) => {
          b.scale.setScalar(massScale * (0.4 + 0.06 * Math.sin(elapsed * 2.1 + i * 2)));
        });

        // Tendrils pointing along top invasion vectors
        const top = tumor.vectors.slice(0, MAX_TENDRILS);
        const progress = THREE.MathUtils.clamp(0.28 + (step.year / YEARS) * 0.72, 0.28, 1.0);
        for (let i = 0; i < MAX_TENDRILS; i++) {
          const td = tendrils[i];
          const vec = top[i];
          if (!vec) {
            td.line.visible = false;
            td.tip.visible = false;
            td.pulse.visible = false;
            continue;
          }
          const key = `${vec.from}->${vec.to}`;
          if (td.lastKey !== key) {
            td.curve = createTractCurve(
              NODE_MAP[vec.from].position,
              NODE_MAP[vec.to].position,
              0.32
            );
            td.lastKey = key;
          }
          if (!td.curve) continue;

          // Grow tendril length dynamically from Year 0 -> 10 proportional to probability
          const reach = THREE.MathUtils.clamp(
            progress * (0.48 + (vec.probability / 100) * 0.5),
            0.22,
            0.96
          );
          const posAttr = td.geo.attributes.position as THREE.BufferAttribute;
          const segs = 24;
          for (let s = 0; s <= segs; s++) {
            const u = (s / segs) * reach;
            td.curve.getPointAt(u, _tmpVec);
            // Subtle organic sinusoidal wiggle along tendril
            _tmpVec.x += Math.sin(u * 14 + elapsed * 2 + i) * 0.022;
            _tmpVec.y += Math.cos(u * 12 + elapsed * 1.8 + i) * 0.022;
            posAttr.setXYZ(s, _tmpVec.x, _tmpVec.y, _tmpVec.z);
          }
          posAttr.needsUpdate = true;
          td.line.visible = true;
          td.mat.opacity = 0.45 + (vec.probability / 100) * 0.52;

          // Orient tip arrow along invasion heading
          const tipPos = td.curve.getPointAt(reach);
          const tipPrev = td.curve.getPointAt(Math.max(0, reach - 0.06));
          td.tip.position.copy(tipPos);
          td.tip.lookAt(
            tipPos.x + (tipPos.x - tipPrev.x),
            tipPos.y + (tipPos.y - tipPrev.y),
            tipPos.z + (tipPos.z - tipPrev.z)
          );
          td.tip.visible = true;

          // Traveling invasion pulse along tendril
          const pu = ((elapsed * (0.35 + vec.probability * 0.004) + i * 0.31) % 1) * reach;
          td.curve.getPointAt(pu, td.pulse.position);
          td.pulse.visible = true;
        }
      } else {
        tumorGroup.visible = false;
        for (const td of tendrils) {
          td.line.visible = false;
          td.tip.visible = false;
          td.pulse.visible = false;
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    const onKeyDown = (ev: KeyboardEvent) => {
      if (
        ev.target instanceof HTMLInputElement ||
        ev.target instanceof HTMLTextAreaElement ||
        ev.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (ev.key === 'r' || ev.key === 'R') {
        camAnimating = true;
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      shellGeos.forEach((g) => g.dispose());
      edgeGeos.forEach((g) => g.dispose());
      pointCloudGeo.dispose();
      baseGeo.dispose();
      baseTex.dispose();
      glowTex.dispose();
      glassMat.dispose();
      wireMat.dispose();
      pointCloudMat.dispose();
      baseMat.dispose();
      tractData.forEach((t) => {
        t.geo.dispose();
        t.mat.dispose();
      });
      particleGeo.dispose();
      particleMat.dispose();
      coreGeo.dispose();
      ringGeo.dispose();
      cageGeo.dispose();
      cageEdgesGeo.dispose();
      hitGeo.dispose();
      hitMat.dispose();
      nodeVisuals.forEach((v) => {
        v.coreMat.dispose();
        v.haloMat.dispose();
        v.ringMat.dispose();
        if (v.cage) (v.cage.material as THREE.Material).dispose();
      });
      tumorCoreGeo.dispose();
      tumorCoreMat.dispose();
      tumorAuraMat.dispose();
      tipGeo.dispose();
      tendrilPulseGeo.dispose();
      tendrils.forEach((td) => {
        td.geo.dispose();
        td.mat.dispose();
        td.tipMat.dispose();
      });
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  const hoveredSnap = hoveredNode ? currentStep.nodes[hoveredNode.id] : null;
  const hoveredMeta = hoveredNode ? NODE_MAP[hoveredNode.id] : null;

  return (
    <section
      aria-label="3D Glass Brain Connectome Viewport"
      className="relative h-[400px] shrink-0 lg:flex-1 lg:h-full overflow-hidden bg-[#0b0f17] select-none"
    >
      {/* Dedicated isolated WebGL mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {webglError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0b0f17] p-6 text-center">
          <p className="max-w-sm text-sm text-slate-300">{webglError}</p>
        </div>
      )}

      {/* Minimal top-left brand lockup & global homeostasis readout */}
      <div className="pointer-events-none absolute top-4 left-5 z-10 flex flex-col gap-1">
        <div className="flex items-baseline gap-3">
          <h1 className="text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap">
            NeuroDrift
          </h1>
          <span className="text-xs font-mono text-slate-400 whitespace-nowrap">
            14-node connectome
          </span>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400 tabular-nums">
          <span className="text-slate-300">
            Homeostasis {currentStep.globalHomeostasis.toFixed(1)}%
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Year {year.toFixed(1)} / {YEARS}
          </span>
          <span aria-hidden="true">·</span>
          <span
            className={
              currentStep.predictedOnset.score >= 55
                ? 'text-[#f43f5e]'
                : currentStep.predictedOnset.score >= 30
                ? 'text-[#f59e0b]'
                : 'text-[#22d3ee]'
            }
          >
            {currentStep.predictedOnset.shortName} {currentStep.predictedOnset.score}%
          </span>
        </div>
      </div>

      {/* Top-right subtle camera reset button */}
      <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
        <button
          type="button"
          onClick={() => resetCamRef.current?.()}
          aria-label="Reset camera view"
          title="Reset camera (R)"
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/70 bg-[#0f1522]/90 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-cyan-300 focus-visible:outline-2 focus-visible:outline-cyan-400"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="whitespace-nowrap">Reset View</span>
        </button>
      </div>

      {/* Subtle semantic color key (top-left under title, compact unboxed typography) */}
      <div className="pointer-events-none absolute top-16 left-5 z-10 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
        <span className="whitespace-nowrap text-[#22d3ee]">■ Homeostasis</span>
        <span className="whitespace-nowrap text-[#f59e0b]">▲ Compensating</span>
        <span className="whitespace-nowrap text-[#f43f5e]">◆ Degenerating</span>
        {tumorEnabled && (
          <span className="whitespace-nowrap text-[#d946ef]">● Tumor / Vector</span>
        )}
      </div>

      {/* Projected 3D node label buttons (positions updated directly via refs in render loop) */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {BRAIN_NODES.map((node) => {
          const snap = currentStep.nodes[node.id];
          const isSelected = node.id === selectedNodeId;
          const isSeed = tumorEnabled && node.id === tumorSeedNode;
          const textColor = isSeed
            ? 'text-[#f0abfc]'
            : snap.state === 'degenerating'
            ? 'text-[#fda4af]'
            : snap.state === 'compensating'
            ? 'text-[#fcd34d]'
            : isSelected
            ? 'text-[#67e8f9]'
            : 'text-slate-300/90';

          return (
            <button
              key={node.id}
              type="button"
              ref={(el) => {
                labelRefs.current[node.id] = el;
              }}
              onClick={() => onSelectNode(node.id)}
              aria-label={`Select node ${node.name}`}
              style={{ left: 0, top: 0, opacity: 0 }}
              className={`pointer-events-auto absolute rounded bg-[#0b0f17]/82 px-1.5 py-0.5 font-mono text-[10px] leading-none tracking-tight border transition-colors duration-150 focus-visible:outline-1 focus-visible:outline-cyan-400 ${textColor} ${
                isSelected
                  ? 'border-cyan-400/70 font-semibold'
                  : 'border-slate-700/40 font-medium hover:border-slate-500 hover:text-white'
              }`}
            >
              {node.shortName}
            </button>
          );
        })}
      </div>

      {/* Hover node tooltip */}
      {hoveredNode && hoveredMeta && hoveredSnap && (
        <div
          role="tooltip"
          style={{
            left: Math.min(Math.max(12, hoveredNode.x + 14), 520),
            top: Math.max(12, hoveredNode.y - 12),
          }}
          className="pointer-events-none absolute z-30 w-56 rounded-md border border-slate-700/80 bg-[#0f1522]/95 px-3 py-2.5 shadow-lg"
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-100 truncate">
              {hoveredMeta.name}
            </span>
            <span className="font-mono text-[10px] text-slate-400 shrink-0">
              {hoveredMeta.id}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-slate-400">
            {hoveredMeta.role}
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-800 pt-1.5 font-mono text-[10px] tabular-nums">
            <div>
              <span className="block text-slate-500">Output</span>
              <span className="text-slate-100">{hoveredSnap.functionalOutput.toFixed(0)}%</span>
            </div>
            <div>
              <span className="block text-slate-500">Comp.</span>
              <span className="text-[#f59e0b]">{hoveredSnap.compensatoryLoad.toFixed(0)}%</span>
            </div>
            <div>
              <span className="block text-slate-500">E/I</span>
              <span className={hoveredSnap.nt.EI > 65 ? 'text-[#f43f5e]' : 'text-slate-100'}>
                {hoveredSnap.nt.EI.toFixed(0)}%
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Sleek bottom-center timeline scrubber (solid/rgba surface — no backdrop-blur over WebGL) */}
      <div className="absolute bottom-4 left-1/2 z-20 flex w-[min(560px,calc(100%-32px))] -translate-x-1/2 items-center gap-3 rounded-lg border border-slate-700/75 bg-[#0f1522]/95 px-3.5 py-2.5 shadow-xl">
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Pause simulation timeline' : 'Play simulation timeline'}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-cyan-400/40 bg-cyan-500/15 text-cyan-300 transition-colors hover:bg-cyan-500/25 focus-visible:outline-2 focus-visible:outline-cyan-400"
        >
          {isPlaying ? (
            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Play className="h-3.5 w-3.5 translate-x-[1px]" aria-hidden="true" />
          )}
        </button>

        <div className="flex flex-1 flex-col gap-1">
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
            <label htmlFor="timeline-scrubber" className="text-slate-400">
              Longitudinal Trajectory
            </label>
            <span className="font-semibold text-cyan-300">
              Year {year.toFixed(1)}
            </span>
          </div>
          <input
            id="timeline-scrubber"
            type="range"
            min={0}
            max={YEARS}
            step={0.1}
            value={year}
            onChange={(e) => onYearChange(Number(e.target.value))}
            className="nd-slider"
            style={{ ['--nd-thumb' as string]: '#22d3ee' }}
          />
          <div className="flex justify-between font-mono text-[9px] text-slate-500 tabular-nums">
            <span>Y0</span>
            <span>Y2</span>
            <span>Y4</span>
            <span>Y6</span>
            <span>Y8</span>
            <span>Y10</span>
          </div>
        </div>
      </div>
    </section>
  );
}
