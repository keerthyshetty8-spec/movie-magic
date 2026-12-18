import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Accessibility, Compass, Eye, Info, Maximize2, RotateCcw, X } from 'lucide-react';
import type { SeatStatusInfo, SeatTier } from '../types';
import { formatINR } from '../lib/currency';

interface SeatPerspectivePreviewProps {
  isOpen: boolean;
  onClose: () => void;
  theatreName: string;
  screenName: string;
  format: string;
  movieTitle: string;
  seats: SeatStatusInfo[];
  selectedSeats: string[];
  pricing: Record<SeatTier, number>;
  currentUserId?: string;
  onToggleSeat: (seat: SeatStatusInfo) => void;
}

const ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;
const SCREEN_Z = -10.5;
const SCREEN_CENTER_Y = 3.9;
const SCREEN_WIDTH = 14.4;
const SCREEN_HEIGHT = 6.0;

export interface SeatGeometryMetrics {
  seatId: string;
  row: string;
  col: number;
  x: number;
  eyeY: number;
  z: number;
  distanceMeters: number;
  azimuthDeg: number;
  pitchDeg: number;
  screenFovDeg: number;
  zoneLabel: 'Front Row (Close Immersion)' | 'Middle Row (Optimal Sweet Spot)' | 'Rear Row (Elevated Panorama)';
  sideLabel: 'Left Wing' | 'Center Axis' | 'Right Wing';
}

export function computeSeatMetrics(seatId: string): SeatGeometryMetrics {
  const rowChar = (seatId[0] || 'E').toUpperCase();
  const rIdx = Math.max(0, ROWS.indexOf(rowChar as (typeof ROWS)[number]));
  const num = Math.max(1, Math.min(10, parseInt(seatId.slice(1), 10) || 5));
  const col = num - 1;

  const aisleOffset = col >= 5 ? 0.65 : -0.65;
  const x = (col - 4.5) * 1.05 + aisleOffset;
  const eyeY = rIdx * 0.48 + 1.28;
  const z = -6.0 + rIdx * 1.45;

  const distZ = Math.abs(z - SCREEN_Z);
  const directDist = Math.hypot(x, distZ);
  const azimuthDeg = (Math.atan2(-x, distZ) * 180) / Math.PI;
  const pitchDeg = (Math.atan2(SCREEN_CENTER_Y - eyeY, distZ) * 180) / Math.PI;
  const screenFovDeg = (2 * Math.atan2(SCREEN_WIDTH / 2, distZ) * 180) / Math.PI;

  let zoneLabel: SeatGeometryMetrics['zoneLabel'] = 'Middle Row (Optimal Sweet Spot)';
  if (rIdx <= 2) zoneLabel = 'Front Row (Close Immersion)';
  else if (rIdx >= 6) zoneLabel = 'Rear Row (Elevated Panorama)';

  let sideLabel: SeatGeometryMetrics['sideLabel'] = 'Center Axis';
  if (col <= 2) sideLabel = 'Left Wing';
  else if (col >= 7) sideLabel = 'Right Wing';

  return {
    seatId: `${ROWS[rIdx]}${num}`,
    row: ROWS[rIdx],
    col,
    x,
    eyeY,
    z,
    distanceMeters: Number(directDist.toFixed(1)),
    azimuthDeg: Number(azimuthDeg.toFixed(1)),
    pitchDeg: Number(pitchDeg.toFixed(1)),
    screenFovDeg: Number(screenFovDeg.toFixed(0)),
    zoneLabel,
    sideLabel,
  };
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

function createScreenProjectionTexture(movieTitle: string, format: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bg = ctx.createLinearGradient(0, 0, 1024, 512);
    bg.addColorStop(0, '#0B0816');
    bg.addColorStop(0.5, '#1D123A');
    bg.addColorStop(1, '#120C24');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 512);

    const glow = ctx.createRadialGradient(512, 230, 30, 512, 230, 440);
    glow.addColorStop(0, 'rgba(139, 92, 246, 0.45)');
    glow.addColorStop(0.55, 'rgba(216, 181, 106, 0.16)');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1024, 512);

    // Subtle widescreen letterbox & framing
    ctx.strokeStyle = 'rgba(216, 181, 106, 0.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, 984, 472);

    ctx.fillStyle = '#D8B56A';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`MOVIE MAGIC · ${format.toUpperCase()} PERSPECTIVE PREVIEW`, 512, 165);

    ctx.fillStyle = '#F5F2FA';
    ctx.font = 'bold 46px sans-serif';
    const titleUpper = movieTitle.length > 26 ? `${movieTitle.slice(0, 25)}…` : movieTitle;
    ctx.fillText(titleUpper, 512, 250);

    ctx.fillStyle = '#A9A1B5';
    ctx.font = '20px sans-serif';
    ctx.fillText('Simulated auditorium screen geometry & viewing angle', 512, 315);

    // Horizon guide reticle lines
    ctx.strokeStyle = 'rgba(181, 108, 255, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(140, 375);
    ctx.lineTo(884, 375);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function SeatPerspectivePreview({
  isOpen,
  onClose,
  theatreName,
  screenName,
  format,
  movieTitle,
  seats,
  selectedSeats,
  pricing,
  currentUserId,
  onToggleSeat,
}: SeatPerspectivePreviewProps) {
  const initialSeat = selectedSeats[0] || 'E5';
  const [previewSeatId, setPreviewSeatId] = useState<string>(initialSeat);
  const [headYawDeg, setHeadYawDeg] = useState(0);
  const [headPitchDeg, setHeadPitchDeg] = useState(0);
  const [fallbackActive, setFallbackActive] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const targetCameraRef = useRef<{ x: number; y: number; z: number; yawOffset: number; pitchOffset: number }>({
    x: 0,
    y: 3.2,
    z: -0.2,
    yawOffset: 0,
    pitchOffset: 0,
  });
  const triggerRenderRef = useRef<(() => void) | null>(null);
  const draggingRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    if (isOpen) {
      setPreviewSeatId(selectedSeats[0] || 'E5');
      setHeadYawDeg(0);
      setHeadPitchDeg(0);
    }
  }, [isOpen, selectedSeats]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const metrics = useMemo(() => computeSeatMetrics(previewSeatId), [previewSeatId]);

  useEffect(() => {
    targetCameraRef.current = {
      x: metrics.x,
      y: metrics.eyeY,
      z: metrics.z,
      yawOffset: (headYawDeg * Math.PI) / 180,
      pitchOffset: (headPitchDeg * Math.PI) / 180,
    };
    triggerRenderRef.current?.();
  }, [metrics, headYawDeg, headPitchDeg]);

  useEffect(() => {
    if (!isOpen) return;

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

    const width = container.clientWidth || 960;
    const height = container.clientHeight || 520;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07060C');
    scene.fog = new THREE.FogExp2('#07060C', 0.022);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 80);
    const initM = computeSeatMetrics(previewSeatId);
    camera.position.set(initM.x, initM.eyeY, initM.z);

    // Cinema auditorium lighting
    const hemi = new THREE.HemisphereLight('#B56CFF', '#0B0814', 0.55);
    const screenGlow = new THREE.PointLight('#8B5CF6', 6.5, 28, 1.3);
    screenGlow.position.set(0, SCREEN_CENTER_Y, SCREEN_Z + 2.2);
    const goldKey = new THREE.DirectionalLight('#D8B56A', 1.2);
    goldKey.position.set(5, 9, 6);
    scene.add(hemi, screenGlow, goldKey);

    // Auditorium floor & side acoustic walls
    const floorMat = new THREE.MeshStandardMaterial({ color: '#0E0A18', roughness: 0.85, metalness: 0.1 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(22, 0.4, 28), floorMat);
    floor.position.set(0, -0.2, -1);
    scene.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: '#110C1F', roughness: 0.7, metalness: 0.25 });
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 10, 28), wallMat);
    leftWall.position.set(-9.6, 4.5, -1);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 10, 28), wallMat);
    rightWall.position.set(9.6, 4.5, -1);
    scene.add(leftWall, rightWall);

    // Acoustic wall ribs & warm aisle sconces
    const ribMat = new THREE.MeshStandardMaterial({ color: '#1F1638', roughness: 0.5, metalness: 0.35 });
    const sconceMat = new THREE.MeshStandardMaterial({
      color: '#D8B56A',
      emissive: '#D8B56A',
      emissiveIntensity: 1.2,
    });
    const ribGeo = new THREE.BoxGeometry(0.35, 9.2, 0.45);
    const sconceGeo = new THREE.BoxGeometry(0.12, 0.55, 0.18);
    const ribMeshes: THREE.Mesh[] = [];
    for (let i = -4; i <= 4; i++) {
      const zPos = i * 2.6 - 1.0;
      const rL = new THREE.Mesh(ribGeo, ribMat);
      rL.position.set(-9.2, 4.3, zPos);
      const rR = new THREE.Mesh(ribGeo, ribMat);
      rR.position.set(9.2, 4.3, zPos);
      const sL = new THREE.Mesh(sconceGeo, sconceMat);
      sL.position.set(-8.95, 3.2, zPos);
      const sR = new THREE.Mesh(sconceGeo, sconceMat);
      sR.position.set(8.95, 3.2, zPos);
      scene.add(rL, rR, sL, sR);
      ribMeshes.push(rL, rR, sL, sR);
    }

    // Main Silver Cinema Screen at the front (curved slightly toward auditorium)
    const screenTex = createScreenProjectionTexture(movieTitle, format);
    const screenGeo = new THREE.PlaneGeometry(SCREEN_WIDTH, SCREEN_HEIGHT, 24, 1);
    const posAttr = screenGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const curveZ = (vx * vx) * 0.014;
      posAttr.setZ(i, curveZ);
    }
    screenGeo.computeVertexNormals();

    const screenMat = new THREE.MeshStandardMaterial({
      map: screenTex,
      emissive: '#4C2B99',
      emissiveMap: screenTex,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, SCREEN_CENTER_Y, SCREEN_Z);
    scene.add(screenMesh);

    // Stage apron & gold frame lip under the screen
    const goldMat = new THREE.MeshPhysicalMaterial({ color: '#D8B56A', metalness: 0.88, roughness: 0.22 });
    const stageApron = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.45, 1.5), goldMat);
    stageApron.position.set(0, 0.25, SCREEN_Z + 0.5);
    scene.add(stageApron);

    // Center aisle LED path strips
    const aisleMat = new THREE.MeshBasicMaterial({ color: '#8B5CF6', transparent: true, opacity: 0.55 });
    const aisleStripL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 13.5), aisleMat);
    aisleStripL.position.set(-0.48, 0.04, -1.2);
    const aisleStripR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 13.5), aisleMat);
    aisleStripR.position.set(0.48, 0.04, -1.2);
    scene.add(aisleStripL, aisleStripR);

    // Tiered seat platforms + 80 seats (Rows A–H)
    const stepMat = new THREE.MeshStandardMaterial({ color: '#140F24', roughness: 0.8 });
    const stepGeo = new THREE.BoxGeometry(15.2, 0.48, 1.38);
    const stepMeshes: THREE.Mesh[] = [];
    for (let r = 0; r < ROWS.length; r++) {
      const step = new THREE.Mesh(stepGeo, stepMat);
      step.position.set(0, r * 0.48 + 0.24, -6.0 + r * 1.45);
      scene.add(step);
      stepMeshes.push(step);
    }

    const seatBackGeo = new THREE.BoxGeometry(0.74, 0.82, 0.24);
    const seatBaseGeo = new THREE.BoxGeometry(0.74, 0.28, 0.62);
    const seatBackMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0.2 });
    const seatBaseMat = new THREE.MeshStandardMaterial({ color: '#1D1433', roughness: 0.65 });

    const backInstanced = new THREE.InstancedMesh(seatBackGeo, seatBackMat, 80);
    const baseInstanced = new THREE.InstancedMesh(seatBaseGeo, seatBaseMat, 80);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const selectedSet = new Set(selectedSeats);

    let idx = 0;
    for (let r = 0; r < ROWS.length; r++) {
      for (let c = 0; c < 10; c++) {
        const sid = `${ROWS[r]}${c + 1}`;
        const m = computeSeatMetrics(sid);
        const seatFloorY = r * 0.48 + 0.48;
        dummy.position.set(m.x, seatFloorY + 0.45, m.z + 0.14);
        dummy.updateMatrix();
        backInstanced.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(m.x, seatFloorY + 0.16, m.z - 0.05);
        dummy.updateMatrix();
        baseInstanced.setMatrixAt(idx, dummy.matrix);

        if (sid === previewSeatId) {
          color.set('#D8B56A');
        } else if (selectedSet.has(sid)) {
          color.set('#B56CFF');
        } else if (r >= 6) {
          color.set('#5E3FA3');
        } else {
          color.set('#2B1D4D');
        }
        backInstanced.setColorAt(idx, color);
        idx++;
      }
    }
    backInstanced.instanceMatrix.needsUpdate = true;
    baseInstanced.instanceMatrix.needsUpdate = true;
    if (backInstanced.instanceColor) backInstanced.instanceColor.needsUpdate = true;
    scene.add(backInstanced, baseInstanced);

    let disposed = false;
    let frameId = 0;
    let currentCamX = initM.x;
    let currentCamY = initM.eyeY;
    let currentCamZ = initM.z;
    let currentYaw = 0;
    let currentPitch = 0;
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

    function renderLoop(timestamp?: number) {
      if (disposed) return;
      timer.update(timestamp);
      const dt = Math.min(timer.getDelta(), 0.1);
      const tgt = targetCameraRef.current;

      currentCamX = THREE.MathUtils.damp(currentCamX, tgt.x, 6.5, dt);
      currentCamY = THREE.MathUtils.damp(currentCamY, tgt.y, 6.5, dt);
      currentCamZ = THREE.MathUtils.damp(currentCamZ, tgt.z, 6.5, dt);
      currentYaw = THREE.MathUtils.damp(currentYaw, tgt.yawOffset, 8, dt);
      currentPitch = THREE.MathUtils.damp(currentPitch, tgt.pitchOffset, 8, dt);

      camera.position.set(currentCamX, currentCamY, currentCamZ);

      // Look directly toward the screen center, rotated by user head-turn offset
      const baseDir = new THREE.Vector3(0 - currentCamX, SCREEN_CENTER_Y - currentCamY, SCREEN_Z - currentCamZ).normalize();
      const dist = Math.hypot(currentCamX, SCREEN_Z - currentCamZ);
      const euler = new THREE.Euler(currentPitch, currentYaw, 0, 'YXZ');
      baseDir.applyEuler(euler);
      camera.lookAt(
        currentCamX + baseDir.x * dist,
        currentCamY + baseDir.y * dist,
        currentCamZ + baseDir.z * dist,
      );

      renderer.render(scene, camera);

      const settled =
        Math.abs(currentCamX - tgt.x) < 0.008 &&
        Math.abs(currentCamY - tgt.y) < 0.008 &&
        Math.abs(currentCamZ - tgt.z) < 0.008 &&
        Math.abs(currentYaw - tgt.yawOffset) < 0.005 &&
        Math.abs(currentPitch - tgt.pitchOffset) < 0.005;

      if (!settled) {
        if (isSoftwareGl) afterDraw(renderLoop);
        else frameId = requestAnimationFrame(renderLoop);
      }
    }

    triggerRenderRef.current = () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      timer.dispose();
      timer.update();
      frameId = requestAnimationFrame(renderLoop);
    };

    const onResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      triggerRenderRef.current?.();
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
    triggerRenderRef.current();

    return () => {
      disposed = true;
      triggerRenderRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      envTex.dispose();
      screenTex.dispose();
      floor.geometry.dispose();
      leftWall.geometry.dispose();
      rightWall.geometry.dispose();
      ribGeo.dispose();
      sconceGeo.dispose();
      screenGeo.dispose();
      stageApron.geometry.dispose();
      aisleStripL.geometry.dispose();
      aisleStripR.geometry.dispose();
      stepGeo.dispose();
      seatBackGeo.dispose();
      seatBaseGeo.dispose();
      floorMat.dispose();
      wallMat.dispose();
      ribMat.dispose();
      sconceMat.dispose();
      screenMat.dispose();
      goldMat.dispose();
      aisleMat.dispose();
      stepMat.dispose();
      seatBackMat.dispose();
      seatBaseMat.dispose();
      renderer.dispose();
    };
  }, [isOpen, movieTitle, format, selectedSeats, previewSeatId]);

  if (!isOpen) return null;

  const activeSeatObj = seats.find((s) => s.seatId === previewSeatId);
  const isPreviewSelected = selectedSeats.includes(previewSeatId);
  const canTogglePreviewSeat =
    activeSeatObj &&
    activeSeatObj.bookingState !== 'booked' &&
    activeSeatObj.bookingState !== 'maintenance' &&
    !(activeSeatObj.bookingState === 'locked' && activeSeatObj.lockedByUserId !== currentUserId);

  // CSS 3D fallback values derived cleanly from physical seat metrics
  const cssScale = Math.max(0.56, Math.min(1.36, 10.2 / metrics.distanceMeters));
  const cssRotateY = Math.max(-24, Math.min(24, metrics.azimuthDeg * 0.72 + headYawDeg * 0.6));
  const cssRotateX = Math.max(-18, Math.min(18, -metrics.pitchDeg * 0.65 + headPitchDeg * 0.5));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`View from seat ${previewSeatId}`}
      className="fixed inset-0 z-50 bg-[#08070D]/95 backdrop-blur-md flex flex-col animate-in fade-in duration-200"
    >
      {/* Top Preview Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-white/10 bg-[#120D20]/95">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#D8B56A] font-semibold">
              <Eye className="w-3.5 h-3.5" />
              <span>View From Seat {previewSeatId}</span>
            </span>
            <span aria-hidden="true" className="text-[#A9A1B5]">·</span>
            <span className="text-[#B56CFF] font-medium">{metrics.zoneLabel}</span>
          </div>
          <p className="text-xs text-[#A9A1B5]">
            {theatreName} · {screenName} ({format}) · {movieTitle}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] text-[#A9A1B5] bg-[#08070D] border border-white/10 rounded-lg px-3 py-1.5">
            <Info className="w-3.5 h-3.5 text-[#D8B56A]" />
            <span>Mathematical 3D perspective simulation (not a real photograph)</span>
          </span>

          <button
            type="button"
            onClick={() => {
              setHeadYawDeg(0);
              setHeadPitchDeg(0);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#08070D] border border-white/15 text-[#F5F2FA] hover:border-[#8B5CF6]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Re-center Screen</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#D8B56A] hover:bg-[#e7c77f] text-[#08070D]"
          >
            <X className="w-4 h-4" />
            <span>Close Preview</span>
          </button>
        </div>
      </div>

      {/* Main Responsive Split: Full Auditorium Perspective Viewport + Live Seat Switcher */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
        {/* Perspective Viewport */}
        <div className="lg:col-span-8 relative min-h-[340px] sm:min-h-[420px] bg-[#07060C] flex flex-col">
          {fallbackActive ? (
            <div
              className="flex-1 relative overflow-hidden flex items-center justify-center p-6"
              style={{ perspective: '900px' }}
              onPointerDown={(e) => {
                draggingRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current.active) return;
                const dx = e.clientX - draggingRef.current.lastX;
                const dy = e.clientY - draggingRef.current.lastY;
                draggingRef.current.lastX = e.clientX;
                draggingRef.current.lastY = e.clientY;
                setHeadYawDeg((v) => Math.max(-30, Math.min(30, v + dx * 0.15)));
                setHeadPitchDeg((v) => Math.max(-18, Math.min(18, v + dy * 0.12)));
              }}
              onPointerUp={() => {
                draggingRef.current.active = false;
              }}
            >
              <div
                className="w-[82%] max-w-[640px] aspect-[16/9] rounded-lg border-2 border-[#D8B56A]/70 bg-gradient-to-br from-[#120D20] via-[#26184B] to-[#0B0814] shadow-[0_0_60px_rgba(139,92,246,0.45)] flex flex-col items-center justify-center text-center p-6 transition-transform duration-300"
                style={{
                  transform: `scale(${cssScale}) rotateY(${cssRotateY}deg) rotateX(${cssRotateX}deg)`,
                }}
              >
                <p className="text-[11px] uppercase tracking-widest text-[#D8B56A] font-semibold">
                  {format} Silver Screen
                </p>
                <p className="font-display text-2xl sm:text-3xl font-bold text-[#F5F2FA] mt-2">{movieTitle}</p>
                <p className="text-xs text-[#A9A1B5] mt-2">
                  Seat {previewSeatId} · {metrics.distanceMeters}m from screen · {metrics.screenFovDeg}° FOV
                </p>
              </div>
              <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#120D20] to-transparent pointer-events-none" />
            </div>
          ) : (
            <div
              ref={mountRef}
              onPointerDown={(e) => {
                draggingRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current.active) return;
                const dx = e.clientX - draggingRef.current.lastX;
                const dy = e.clientY - draggingRef.current.lastY;
                draggingRef.current.lastX = e.clientX;
                draggingRef.current.lastY = e.clientY;
                setHeadYawDeg((v) => Math.max(-35, Math.min(35, v + dx * 0.16)));
                setHeadPitchDeg((v) => Math.max(-18, Math.min(20, v + dy * 0.14)));
              }}
              onPointerUp={() => {
                draggingRef.current.active = false;
              }}
              onPointerLeave={() => {
                draggingRef.current.active = false;
              }}
              className="flex-1 w-full h-full cursor-grab active:cursor-grabbing touch-none"
            />
          )}

          {/* Viewing Telemetry Overlay */}
          <div className="p-4 border-t border-white/10 bg-[#120D20]/95 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-[#08070D] border border-white/10 px-3 py-2">
              <p className="text-[11px] text-[#A9A1B5]">Screen Distance</p>
              <p className="font-mono-tabular font-bold text-[#F5F2FA]">{metrics.distanceMeters} m</p>
            </div>
            <div className="rounded-lg bg-[#08070D] border border-white/10 px-3 py-2">
              <p className="text-[11px] text-[#A9A1B5]">Horizontal Angle</p>
              <p className="font-mono-tabular font-bold text-[#B56CFF]">
                {metrics.azimuthDeg === 0
                  ? '0° Centered'
                  : `${Math.abs(metrics.azimuthDeg)}° ${metrics.azimuthDeg > 0 ? 'Right' : 'Left'}`}
              </p>
            </div>
            <div className="rounded-lg bg-[#08070D] border border-white/10 px-3 py-2">
              <p className="text-[11px] text-[#A9A1B5]">Vertical Gaze Pitch</p>
              <p className="font-mono-tabular font-bold text-[#D8B56A]">
                {metrics.pitchDeg > 0 ? `+${metrics.pitchDeg}° Looking Up` : `${metrics.pitchDeg}° Level/Down`}
              </p>
            </div>
            <div className="rounded-lg bg-[#08070D] border border-white/10 px-3 py-2">
              <p className="text-[11px] text-[#A9A1B5]">Screen Coverage</p>
              <p className="font-mono-tabular font-bold text-emerald-300">{metrics.screenFovDeg}° FOV</p>
            </div>
          </div>
        </div>

        {/* Right Interactive Seat Switcher & Perspective Presets */}
        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#120D20] p-5 flex flex-col justify-between gap-5 overflow-y-auto">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[#F5F2FA] flex items-center gap-2">
                <Compass className="w-4 h-4 text-[#D8B56A]" />
                <span>Test Any Seat Perspective</span>
              </h2>
              <span className="text-[11px] text-[#A9A1B5]">Drag view to look around</span>
            </div>

            {/* Quick Row Comparison Presets (Front / Middle / Rear) */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Front (A5)', id: 'A5' },
                { label: 'Middle (E5)', id: 'E5' },
                { label: 'Rear VIP (H5)', id: 'H5' },
              ].map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setPreviewSeatId(preset.id);
                    setHeadYawDeg(0);
                    setHeadPitchDeg(0);
                  }}
                  className={`px-2.5 py-2 rounded-lg text-[11px] font-semibold border transition-colors ${
                    previewSeatId === preset.id
                      ? 'bg-[#8B5CF6] border-[#B56CFF] text-[#F5F2FA]'
                      : 'bg-[#08070D] border-white/10 text-[#A9A1B5] hover:text-[#F5F2FA]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Selected Seats Pills (when user has multiple seats chosen) */}
            {selectedSeats.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] text-[#A9A1B5]">Your Selected Seats:</p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedSeats.map((sid) => (
                    <button
                      key={sid}
                      type="button"
                      onClick={() => setPreviewSeatId(sid)}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono-tabular font-semibold border ${
                        previewSeatId === sid
                          ? 'bg-[#D8B56A] text-[#08070D] border-[#D8B56A]'
                          : 'bg-[#08070D] text-[#B56CFF] border-[#8B5CF6]/50'
                      }`}
                    >
                      {sid}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Compact Interactive Auditorium Map */}
            <div className="rounded-xl border border-white/10 bg-[#08070D] p-3.5 space-y-2">
              <div className="text-center pb-2">
                <div className="h-1.5 w-3/4 mx-auto rounded-full bg-gradient-to-r from-[#8B5CF6]/40 via-[#F5F2FA]/85 to-[#8B5CF6]/40" />
                <p className="text-[10px] uppercase tracking-widest text-[#A9A1B5] mt-1">Screen</p>
              </div>

              <div className="space-y-1.5">
                {ROWS.map((row) => {
                  const rowSeats = seats.filter((s) => s.row === row);
                  return (
                    <div key={row} className="flex items-center justify-between gap-1">
                      <span className="w-4 text-[10px] font-mono-tabular text-[#A9A1B5]">{row}</span>
                      <div className="flex items-center gap-1">
                        {(rowSeats.length > 0
                          ? rowSeats
                          : Array.from({ length: 10 }, (_, idx) => ({
                              seatId: `${row}${idx + 1}`,
                              row,
                              number: idx + 1,
                              tier: (row >= 'G' ? 'VIP Recliner' : row >= 'D' ? 'Executive' : 'Standard') as SeatTier,
                              accessible: false,
                              condition: 'Clean' as const,
                              bookingState: 'available' as const,
                            }))
                        ).map((seat, idx) => {
                          const isPreviewing = previewSeatId === seat.seatId;
                          const isSel = selectedSeats.includes(seat.seatId);
                          const isUnavail =
                            seat.bookingState === 'booked' ||
                            seat.bookingState === 'maintenance' ||
                            (seat.bookingState === 'locked' && seat.lockedByUserId !== currentUserId);

                          return (
                            <div key={seat.seatId} className={idx === 5 ? 'ml-2' : ''}>
                              <button
                                type="button"
                                onClick={() => setPreviewSeatId(seat.seatId)}
                                title={`Preview Seat ${seat.seatId} (${seat.tier})`}
                                className={`w-6 h-6 rounded text-[10px] font-mono-tabular border flex items-center justify-center transition-all ${
                                  isPreviewing
                                    ? 'bg-[#D8B56A] border-[#F5F2FA] text-[#08070D] font-bold scale-110'
                                    : isSel
                                    ? 'bg-[#8B5CF6] border-[#B56CFF] text-[#F5F2FA]'
                                    : isUnavail
                                    ? 'bg-white/10 border-white/5 text-white/30'
                                    : 'bg-[#120D20] border-white/15 text-[#A9A1B5] hover:border-[#8B5CF6]'
                                }`}
                              >
                                {seat.accessible && !isPreviewing ? (
                                  <Accessibility className="w-3 h-3" />
                                ) : (
                                  seat.number
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Active Seat Detail + Toggle Action */}
          <div className="rounded-xl border border-[#8B5CF6]/40 bg-[#08070D] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-[#F5F2FA]">
                  Seat {previewSeatId} · {activeSeatObj?.tier || (metrics.row >= 'G' ? 'VIP Recliner' : metrics.row >= 'D' ? 'Executive' : 'Standard')}
                </p>
                <p className="text-[11px] text-[#A9A1B5]">{metrics.sideLabel} · {metrics.zoneLabel}</p>
              </div>
              <span className="font-mono-tabular text-base font-bold text-[#D8B56A]">
                {formatINR(pricing[activeSeatObj?.tier || (metrics.row >= 'G' ? 'VIP Recliner' : metrics.row >= 'D' ? 'Executive' : 'Standard')])}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {activeSeatObj && (
                <button
                  type="button"
                  disabled={!canTogglePreviewSeat}
                  onClick={() => onToggleSeat(activeSeatObj)}
                  className={`flex-1 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                    isPreviewSelected
                      ? 'bg-rose-500/20 border border-rose-400/50 text-rose-200 hover:bg-rose-500/30'
                      : 'bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] disabled:opacity-40'
                  }`}
                >
                  {!canTogglePreviewSeat
                    ? `Unavailable (${activeSeatObj.bookingState})`
                    : isPreviewSelected
                    ? `Deselect Seat ${previewSeatId}`
                    : `Select Seat ${previewSeatId} for Booking`}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-lg text-xs font-semibold border border-white/15 text-[#F5F2FA] hover:border-[#D8B56A]"
              >
                <Maximize2 className="w-3.5 h-3.5 inline mr-1" />
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
