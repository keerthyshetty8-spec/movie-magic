import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Compass, Eye, MapPin, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';

interface Auditorium3DExplorerProps {
  theatreName: string;
  screenName?: string;
  highlightedSeats?: string[];
  fallbackImageUrl?: string;
}

type ExplorerMode = 'model_3d' | 'panorama_360';
type CameraPresetKey = 'stage' | 'entrance' | 'vip' | 'wheelchair' | 'side';
type PanoramaZoneKey = 'auditorium' | 'lobby' | 'vip_lounge';

interface HotspotConfig {
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
  detail: string;
}

const CAMERA_PRESETS: Record<CameraPresetKey, HotspotConfig> = {
  stage: {
    label: 'Cinema Screen',
    pos: [0, 5.2, 13.5],
    target: [0, 2.4, -6.5],
    detail: '72-ft curved silver screen with dual 4K laser projection and recessed gold stage apron.',
  },
  entrance: {
    label: 'Auditorium Entrance',
    pos: [-8.2, 3.2, 6.2],
    target: [0, 2.2, -3.5],
    detail: 'Step-free acoustic vestibule entrance with tactile floor guidance into Rows A–H.',
  },
  vip: {
    label: 'VIP Balcony',
    pos: [0, 7.6, 10.6],
    target: [0, 2.2, -7.0],
    detail: 'Upper-tier heated VIP leather recliners (Rows G–H) with uninterrupted acoustic sweet spot.',
  },
  wheelchair: {
    label: 'Wheelchair Row A',
    pos: [-5.5, 2.1, -1.6],
    target: [0, 2.2, -7.5],
    detail: 'Front & mid-terrace companion bays (A1–A2, A9–A10, F1, F10) highlighted in blue.',
  },
  side: {
    label: '360° Cutaway',
    pos: [13.2, 6.0, 4.5],
    target: [0, 1.8, -1.5],
    detail: 'Side cross-section displaying 46-inch row elevation pitch and Dolby Atmos baffle ribs.',
  },
};

const PANORAMA_ZONES: Record<PanoramaZoneKey, { label: string; detail: string; accent: string; bgTop: string; bgMid: string; floor: string }> = {
  auditorium: {
    label: 'Auditorium 360° View',
    detail: 'Look around 360° horizontally and vertically across the IMAX curved screen, side acoustic baffles, and tiered velvet seating.',
    accent: '#8B5CF6',
    bgTop: '#08070D',
    bgMid: '#1C1333',
    floor: '#120C22',
  },
  lobby: {
    label: 'Grand Lobby 360°',
    detail: '360° panoramic view of the sculpted basalt concourse, ticket QR kiosks, golden chandelier coffers, and concession bar.',
    accent: '#D8B56A',
    bgTop: '#120D20',
    bgMid: '#241835',
    floor: '#16111F',
  },
  vip_lounge: {
    label: 'VIP Terrace 360°',
    detail: 'Elevated panoramic perspective over Rows G–H recliners, acoustic ceiling array, and panoramic glass lounge balustrade.',
    accent: '#B56CFF',
    bgTop: '#0B0917',
    bgMid: '#21153B',
    floor: '#140E26',
  },
};

function createProceduralEquirectTexture(zone: PanoramaZoneKey): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const cfg = PANORAMA_ZONES[zone];

  if (ctx) {
    // Ceiling -> horizon -> floor gradient
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, cfg.bgTop);
    grad.addColorStop(0.45, cfg.bgMid);
    grad.addColorStop(0.55, cfg.floor);
    grad.addColorStop(1, '#07060B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Horizon radial spotlight glow
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.45, w * 0.4);
    glow.addColorStop(0, `${cfg.accent}66`);
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Architectural columns & acoustic ribs around 360 degrees
    for (let i = 0; i < 16; i++) {
      const x = (i / 16) * w;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(216,181,106,0.10)';
      ctx.fillRect(x, h * 0.16, 10, h * 0.62);
      // Ceiling luminaire dot
      ctx.beginPath();
      ctx.arc(x + 5, h * 0.14, 4, 0, Math.PI * 2);
      ctx.fillStyle = cfg.accent;
      ctx.fill();
    }

    // Center curved cinema screen or lobby marquee wall
    ctx.fillStyle = zone === 'lobby' ? '#1E1533' : '#14102B';
    ctx.strokeStyle = '#D8B56A';
    ctx.lineWidth = 3;
    ctx.fillRect(w * 0.34, h * 0.25, w * 0.32, h * 0.3);
    ctx.strokeRect(w * 0.34, h * 0.25, w * 0.32, h * 0.3);

    // Feature label on screen / marquee
    ctx.fillStyle = '#F5F2FA';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      zone === 'lobby' ? 'MOVIE MAGIC GRAND ATRIUM' : zone === 'vip_lounge' ? 'VIP BALCONY TERRACE' : 'IMAX LASER PROJECTION',
      w * 0.5,
      h * 0.41,
    );
    ctx.fillStyle = '#D8B56A';
    ctx.font = '14px sans-serif';
    ctx.fillText('DRAG TO LOOK 360° · SCROLL OR PINCH TO ZOOM', w * 0.5, h * 0.47);

    // Floor perspective aisle guides
    ctx.strokeStyle = `${cfg.accent}55`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.lineTo(w, h * 0.72);
    ctx.moveTo(0, h * 0.84);
    ctx.lineTo(w, h * 0.84);
    ctx.stroke();

    // Seat tier silhouettes on lower hemisphere for auditorium / vip
    if (zone !== 'lobby') {
      ctx.fillStyle = '#2B1B4D';
      for (let row = 0; row < 4; row++) {
        const ry = h * (0.60 + row * 0.07);
        for (let sx = 60; sx < w - 60; sx += 44) {
          if (sx > w * 0.46 && sx < w * 0.54) continue;
          ctx.fillRect(sx, ry, 28, 18);
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function detectSoftwareWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function Auditorium3DExplorer({
  theatreName,
  screenName = 'IMAX Laser Hall 1',
  highlightedSeats = [],
  fallbackImageUrl = '/src/assets/images/hero_cinema_auditorium_1797261456883.jpg',
}: Auditorium3DExplorerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const presetTargetRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);

  const [mode, setMode] = useState<ExplorerMode>('model_3d');
  const [activePreset, setActivePreset] = useState<CameraPresetKey>('stage');
  const [activePanoZone, setActivePanoZone] = useState<PanoramaZoneKey>('auditorium');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [fallbackActive, setFallbackActive] = useState(false);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setFallbackActive(true);
      return;
    }

    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallbackActive(true);
      return;
    }

    const width = container.clientWidth || 900;
    const height = container.clientHeight || 480;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#08070D');

    const camera = new THREE.PerspectiveCamera(mode === 'panorama_360' ? 68 : 46, width / height, 0.1, 150);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controlsRef.current = controls;

    const disposables: Array<{ dispose: () => void }> = [];

    if (mode === 'panorama_360') {
      camera.position.set(0, 0, 0.1);
      controls.target.set(0, 0, 0);
      controls.enableZoom = false; // FOV zoom handled cleanly via wheel + buttons
      controls.rotateSpeed = -0.45;
      controls.update();

      const sphereGeo = new THREE.SphereGeometry(50, 48, 32);
      sphereGeo.scale(-1, 1, 1);
      const panoTex = createProceduralEquirectTexture(activePanoZone);
      const sphereMat = new THREE.MeshBasicMaterial({ map: panoTex });
      const sphere = new THREE.Mesh(sphereGeo, sphereMat);
      scene.add(sphere);
      disposables.push(sphereGeo, panoTex, sphereMat);
    } else {
      scene.fog = new THREE.FogExp2('#08070D', 0.025);
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();
      disposables.push(envTex);

      camera.position.set(0, 5.2, 13.5);
      controls.minDistance = 4;
      controls.maxDistance = 24;
      controls.maxPolarAngle = Math.PI / 2.05;
      controls.target.set(0, 2.4, -6.5);
      controls.update();

      const hemi = new THREE.HemisphereLight('#B56CFF', '#0C0914', 0.65);
      scene.add(hemi);
      const key = new THREE.DirectionalLight('#D8B56A', 1.8);
      key.position.set(6, 10, 6);
      scene.add(key);
      const screenGlow = new THREE.PointLight('#8B5CF6', 4.5, 22, 1.5);
      screenGlow.position.set(0, 3.2, -6.5);
      scene.add(screenGlow);

      const floorMat = new THREE.MeshStandardMaterial({ color: '#100C1A', roughness: 0.75, metalness: 0.15 });
      const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.3, 22), floorMat);
      floor.position.set(0, -0.15, 0);
      scene.add(floor);

      const screenGroup = new THREE.Group();
      const screenGeo = new THREE.CylinderGeometry(14, 14, 5.2, 32, 1, true, Math.PI * 0.84, Math.PI * 0.32);
      const screenMat = new THREE.MeshStandardMaterial({
        color: '#1E1B3A',
        emissive: '#6D42D8',
        emissiveIntensity: 0.85,
        roughness: 0.25,
        side: THREE.DoubleSide,
      });
      const screenMesh = new THREE.Mesh(screenGeo, screenMat);
      screenMesh.position.set(0, 3.2, 5.8);
      screenGroup.add(screenMesh);

      const frameGoldMat = new THREE.MeshPhysicalMaterial({ color: '#D8B56A', metalness: 0.9, roughness: 0.2 });
      const stageLip = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.35, 1.4), frameGoldMat);
      stageLip.position.set(0, 0.2, -7.8);
      screenGroup.add(stageLip);
      scene.add(screenGroup);

      const archGeo = new THREE.BoxGeometry(0.4, 3.2, 2.2);
      const archMat = new THREE.MeshStandardMaterial({ color: '#271C42', emissive: '#D8B56A', emissiveIntensity: 0.25 });
      const archMesh = new THREE.Mesh(archGeo, archMat);
      archMesh.position.set(-8.6, 1.6, 4.5);
      scene.add(archMesh);

      const ribMat = new THREE.MeshStandardMaterial({ color: '#171129', roughness: 0.6, metalness: 0.3 });
      const ribGeo = new THREE.BoxGeometry(0.25, 6.2, 0.55);
      for (let i = -3; i <= 3; i++) {
        const ribL = new THREE.Mesh(ribGeo, ribMat);
        ribL.position.set(-8.6, 3.1, i * 2.4);
        const ribR = new THREE.Mesh(ribGeo, ribMat);
        ribR.position.set(8.6, 3.1, i * 2.4);
        scene.add(ribL, ribR);
      }

      const rows = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
      const stepGeo = new THREE.BoxGeometry(13.5, 0.38, 1.25);
      rows.forEach((_, rIdx) => {
        const step = new THREE.Mesh(stepGeo, floorMat);
        step.position.set(0, rIdx * 0.38 + 0.19, -3.2 + rIdx * 1.32);
        scene.add(step);
      });

      const seatGeo = new THREE.BoxGeometry(0.68, 0.72, 0.65);
      const seatMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0.2 });
      const seatInstanced = new THREE.InstancedMesh(seatGeo, seatMat, 80);
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();
      const highlighted = new Set(highlightedSeats);

      let idx = 0;
      for (let r = 0; r < rows.length; r++) {
        for (let c = 0; c < 10; c++) {
          const seatId = `${rows[r]}${c + 1}`;
          const aisleOffset = c >= 5 ? 0.55 : -0.55;
          const x = (c - 4.5) * 1.02 + aisleOffset;
          const y = r * 0.38 + 0.72;
          const z = -3.2 + r * 1.32;
          dummy.position.set(x, y, z);
          dummy.updateMatrix();
          seatInstanced.setMatrixAt(idx, dummy.matrix);

          const isWheelchair =
            (rows[r] === 'A' && (c === 0 || c === 1 || c === 8 || c === 9)) ||
            (rows[r] === 'F' && (c === 0 || c === 9));

          if (highlighted.has(seatId)) {
            color.set('#D8B56A');
          } else if (isWheelchair) {
            color.set('#38BDF8');
          } else if (r >= 6) {
            color.set('#B56CFF');
          } else {
            color.set('#4C3488');
          }
          seatInstanced.setColorAt(idx, color);
          idx++;
        }
      }
      seatInstanced.instanceMatrix.needsUpdate = true;
      if (seatInstanced.instanceColor) seatInstanced.instanceColor.needsUpdate = true;
      seatInstanced.computeBoundingSphere();
      scene.add(seatInstanced);

      disposables.push(
        floor.geometry,
        screenGeo,
        stageLip.geometry,
        archGeo,
        ribGeo,
        stepGeo,
        seatGeo,
        floorMat,
        screenMat,
        frameGoldMat,
        archMat,
        ribMat,
        seatMat,
      );
    }

    let disposed = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    const timer = new THREE.Timer();
    timer.connect(document);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      timer.update();
      frameId = requestAnimationFrame((timestamp) => {
        if (disposed) return;
        renderDirty = false;
        timer.update(timestamp);
        const dt = Math.min(timer.getDelta(), 0.1);
        let animating = false;

        if (mode === 'model_3d' && presetTargetRef.current) {
          const { pos, target } = presetTargetRef.current;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, pos.x, 6, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, pos.y, 6, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, pos.z, 6, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, target.x, 6, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, target.y, 6, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, target.z, 6, dt);
          if (camera.position.distanceTo(pos) > 0.05) {
            animating = true;
          } else {
            presetTargetRef.current = null;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || animating) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    requestRenderRef.current = requestRender;

    const onWheel = (e: WheelEvent) => {
      if (mode !== 'panorama_360') return;
      e.preventDefault();
      camera.fov = Math.min(85, Math.max(35, camera.fov + e.deltaY * 0.04));
      camera.updateProjectionMatrix();
      requestRender();
    };
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const onControlsStart = () => {
      presetTargetRef.current = null;
    };
    const onControlsChange = () => requestRender();
    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('change', onControlsChange);

    const onResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 900;
      const h = container.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallbackActive(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      disposed = true;
      cameraRef.current = null;
      controlsRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      timer.dispose();
      renderer.domElement.removeEventListener('wheel', onWheel);
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('change', onControlsChange);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, [highlightedSeats, mode, activePanoZone]);

  const handleSelectPreset = (key: CameraPresetKey) => {
    setActivePreset(key);
    const p = CAMERA_PRESETS[key];
    presetTargetRef.current = {
      pos: new THREE.Vector3(...p.pos),
      target: new THREE.Vector3(...p.target),
    };
    requestRenderRef.current?.();
  };

  const handleZoom = (direction: 'in' | 'out') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    if (mode === 'panorama_360') {
      cam.fov = Math.min(85, Math.max(35, cam.fov + (direction === 'in' ? -10 : 10)));
      cam.updateProjectionMatrix();
      requestRenderRef.current?.();
      return;
    }
    presetTargetRef.current = null;
    const offset = cam.position.clone().sub(ctrl.target);
    const factor = direction === 'in' ? 0.8 : 1.25;
    const nextDist = Math.min(24, Math.max(4, offset.length() * factor));
    offset.setLength(nextDist);
    cam.position.copy(ctrl.target.clone().add(offset));
    ctrl.update();
    requestRenderRef.current?.();
  };

  const handleReset = () => {
    if (mode === 'panorama_360') {
      const cam = cameraRef.current;
      const ctrl = controlsRef.current;
      if (cam && ctrl) {
        cam.fov = 68;
        cam.updateProjectionMatrix();
        cam.position.set(0, 0, 0.1);
        ctrl.target.set(0, 0, 0);
        ctrl.update();
        requestRenderRef.current?.();
      }
      return;
    }
    handleSelectPreset('stage');
  };

  const currentHotspot = CAMERA_PRESETS[activePreset];
  const currentPano = PANORAMA_ZONES[activePanoZone];

  return (
    <div className="relative w-full h-[460px] md:h-[540px] rounded-xl overflow-hidden border border-white/10 bg-[#08070D]">
      {fallbackActive ? (
        <div className="relative w-full h-full">
          <img
            src={fallbackImageUrl}
            alt={`${theatreName} auditorium preview`}
            className="w-full h-full object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#08070D] via-transparent to-transparent" />
        </div>
      ) : (
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing touch-none" />
      )}

      {/* Minimal Top-Left Label + Mode Toggle */}
      <div className="absolute top-4 left-4 z-10 flex flex-col gap-2">
        <div className="pointer-events-none bg-[#120D20]/95 border border-white/10 rounded-lg px-3.5 py-2">
          <p className="text-xs font-medium text-[#D8B56A]">{theatreName}</p>
          <p className="text-xs text-[#A9A1B5]">
            {screenName} · {mode === 'panorama_360' ? '360° WebGL Panorama Sphere' : 'Interactive 3D Architectural Model'}
          </p>
        </div>

        {!fallbackActive && (
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#120D20]/95 border border-white/10 w-fit">
            <button
              type="button"
              onClick={() => setMode('model_3d')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium ${
                mode === 'model_3d' ? 'bg-[#8B5CF6] text-[#F5F2FA]' : 'text-[#A9A1B5] hover:text-[#F5F2FA]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>3D Auditorium</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('panorama_360')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium ${
                mode === 'panorama_360' ? 'bg-[#D8B56A] text-[#08070D]' : 'text-[#A9A1B5] hover:text-[#F5F2FA]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>360° Panorama</span>
            </button>
          </div>
        )}
      </div>

      {/* Top-Right Zoom & Reset Toolbar */}
      {!fallbackActive && (
        <div className="absolute top-4 right-4 z-10 flex items-center gap-1.5 bg-[#120D20]/95 border border-white/10 rounded-lg p-1">
          <button
            type="button"
            aria-label="Zoom in view"
            onClick={() => handleZoom('in')}
            className="p-2 rounded-md text-[#A9A1B5] hover:text-[#F5F2FA] hover:bg-white/10 transition-colors"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Zoom out view"
            onClick={() => handleZoom('out')}
            className="p-2 rounded-md text-[#A9A1B5] hover:text-[#F5F2FA] hover:bg-white/10 transition-colors"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Reset camera"
            onClick={handleReset}
            className="p-2 rounded-md text-[#A9A1B5] hover:text-[#D8B56A] hover:bg-white/10 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Collapsible Bottom Hotspot & Camera Control Dock */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-[min(780px,94%)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium bg-[#120D20]/95 border border-white/10 text-[#A9A1B5] hover:text-[#F5F2FA] transition-colors"
        >
          <Compass className="w-3.5 h-3.5 text-[#8B5CF6]" />
          <span>{dockCollapsed ? 'Show 360° Hotspots & Camera' : 'Hide Controls'}</span>
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {!dockCollapsed && (
          <div className="w-full bg-[#120D20]/95 border border-white/10 rounded-xl p-3 space-y-2.5">
            {mode === 'panorama_360' ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(Object.keys(PANORAMA_ZONES) as PanoramaZoneKey[]).map((zKey) => (
                      <button
                        key={zKey}
                        type="button"
                        onClick={() => setActivePanoZone(zKey)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                          activePanoZone === zKey
                            ? 'bg-[#D8B56A] text-[#08070D]'
                            : 'bg-white/5 text-[#A9A1B5] hover:text-[#F5F2FA] hover:bg-white/10'
                        }`}
                      >
                        <MapPin className="w-3 h-3" />
                        <span>{PANORAMA_ZONES[zKey].label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="hidden md:flex items-center gap-2.5 px-1 text-[11px] text-[#A9A1B5]">
                    <span>Mouse / Touch drag 360°</span>
                    <span aria-hidden="true">·</span>
                    <span>Scroll / + - to zoom</span>
                  </div>
                </div>
                <div className="border-t border-white/10 pt-2 text-xs">
                  <span className="text-[#D8B56A] font-semibold">360° Zone · {currentPano.label}: </span>
                  <span className="text-[#A9A1B5]">{currentPano.detail}</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(Object.keys(CAMERA_PRESETS) as CameraPresetKey[]).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectPreset(key)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                          activePreset === key
                            ? 'bg-[#8B5CF6] text-[#F5F2FA]'
                            : 'bg-white/5 text-[#A9A1B5] hover:text-[#F5F2FA] hover:bg-white/10'
                        }`}
                      >
                        <MapPin className="w-3 h-3" />
                        <span>{CAMERA_PRESETS[key].label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="hidden md:flex items-center gap-2.5 px-1 text-[11px] text-[#A9A1B5]">
                    <span>Drag to orbit 360°</span>
                    <span aria-hidden="true">·</span>
                    <span>Scroll / + - to zoom</span>
                  </div>
                </div>
                <div className="border-t border-white/10 pt-2 text-xs">
                  <span className="text-[#D8B56A] font-semibold">Hotspot · {currentHotspot.label}: </span>
                  <span className="text-[#A9A1B5]">{currentHotspot.detail}</span>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
