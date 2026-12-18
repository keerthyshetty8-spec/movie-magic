import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const _targetRot = new THREE.Vector2();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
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

export function Hero3DCanvas() {
  const mountRef = useRef<HTMLDivElement | null>(null);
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
        alpha: false,
      });
    } catch {
      setFallbackActive(true);
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || 560;

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#08070D');
    scene.fog = new THREE.FogExp2('#08070D', 0.055);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100);
    camera.position.set(0, 1.4, 11.5);

    // Three-point warm/cool cinema lighting rig
    const hemiLight = new THREE.HemisphereLight('#B56CFF', '#08070D', 0.55);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#D8B56A', 2.2);
    keyLight.position.set(6, 7, 5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#8B5CF6', 2.6);
    rimLight.position.set(-7, 3, -4);
    scene.add(rimLight);

    // Composite 3D Cinema Aperture & Projector Portal Group (7 parts)
    const portalGroup = new THREE.Group();
    portalGroup.position.set(2.4, 0.4, 0);
    scene.add(portalGroup);

    const goldMat = new THREE.MeshPhysicalMaterial({
      color: '#D8B56A',
      metalness: 0.92,
      roughness: 0.18,
      clearcoat: 0.6,
    });

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: '#120D20',
      metalness: 0.55,
      roughness: 0.65,
    });

    const violetEmissiveMat = new THREE.MeshStandardMaterial({
      color: '#8B5CF6',
      emissive: '#8B5CF6',
      emissiveIntensity: 1.4,
      roughness: 0.3,
      metalness: 0.2,
    });

    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.07, 18, 96), goldMat);
    portalGroup.add(outerRing);

    const innerCasing = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.14, 16, 80), obsidianMat);
    innerCasing.position.z = -0.25;
    portalGroup.add(innerCasing);

    const neonHalo = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.035, 12, 72), violetEmissiveMat);
    neonHalo.position.z = 0.2;
    portalGroup.add(neonHalo);

    // Floating cinema film frame panels
    const frameGeo = new THREE.BoxGeometry(1.15, 1.65, 0.06);
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#19132B',
      metalness: 0.4,
      roughness: 0.4,
    });
    const trimGeo = new THREE.BoxGeometry(1.22, 1.72, 0.03);
    const frameCoords: Array<[number, number, number, number]> = [
      [-1.8, 1.1, -1.2, -0.22],
      [1.8, -0.9, -0.8, 0.26],
      [0.2, 0.1, -1.8, 0.08],
    ];
    for (const [fx, fy, fz, rotY] of frameCoords) {
      const cardGroup = new THREE.Group();
      const body = new THREE.Mesh(frameGeo, frameMat);
      const border = new THREE.Mesh(trimGeo, goldMat);
      border.position.z = -0.025;
      cardGroup.add(body, border);
      cardGroup.position.set(fx, fy, fz);
      cardGroup.rotation.y = rotY;
      portalGroup.add(cardGroup);
    }

    // Subtle volumetric cone beam
    const beamGeo = new THREE.ConeGeometry(3.4, 9.5, 36, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#8B5CF6',
      transparent: true,
      opacity: 0.075,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.rotation.z = Math.PI / 2;
    beamMesh.position.set(-2.2, 0.1, -0.6);
    portalGroup.add(beamMesh);

    // Instanced floating dust motes (60 motes)
    const moteCount = 60;
    const moteGeo = new THREE.SphereGeometry(0.035, 8, 8);
    const moteMat = new THREE.MeshBasicMaterial({ color: '#D8B56A', transparent: true, opacity: 0.7 });
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    const dummy = new THREE.Object3D();
    const moteSeeds: Array<{ x: number; y: number; z: number; speed: number; scale: number }> = [];
    for (let i = 0; i < moteCount; i++) {
      const seed = {
        x: (Math.random() - 0.5) * 16,
        y: (Math.random() - 0.5) * 8,
        z: (Math.random() - 0.5) * 6 - 1,
        speed: 0.3 + Math.random() * 0.6,
        scale: 0.6 + Math.random() * 0.9,
      };
      moteSeeds.push(seed);
      dummy.position.set(seed.x, seed.y, seed.z);
      dummy.scale.setScalar(seed.scale);
      dummy.updateMatrix();
      motes.setMatrixAt(i, dummy.matrix);
    }
    motes.computeBoundingSphere();
    scene.add(motes);

    let disposed = false;
    let frameId = 0;
    const timer = new THREE.Timer();
    timer.connect(document);

    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      _targetRot.set(ny * 0.12, nx * 0.22);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || 560;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallbackActive(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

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

    function tick(timestamp?: number) {
      if (disposed) return;
      timer.update(timestamp);
      const dt = Math.min(timer.getDelta(), 0.1);
      const elapsed = timer.getElapsed();

      portalGroup.rotation.x = THREE.MathUtils.damp(portalGroup.rotation.x, _targetRot.x, 4, dt);
      portalGroup.rotation.y = THREE.MathUtils.damp(portalGroup.rotation.y, _targetRot.y - 0.25, 4, dt);
      outerRing.rotation.z = elapsed * 0.08;
      innerCasing.rotation.z = -elapsed * 0.12;
      neonHalo.rotation.y = Math.sin(elapsed * 0.5) * 0.18;

      for (let i = 0; i < moteCount; i++) {
        const s = moteSeeds[i];
        dummy.position.set(
          s.x + Math.sin(elapsed * s.speed + i) * 0.25,
          s.y + Math.cos(elapsed * s.speed * 0.8 + i) * 0.22,
          s.z,
        );
        dummy.scale.setScalar(s.scale);
        dummy.updateMatrix();
        motes.setMatrixAt(i, dummy.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      timer.dispose();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      outerRing.geometry.dispose();
      innerCasing.geometry.dispose();
      neonHalo.geometry.dispose();
      frameGeo.dispose();
      trimGeo.dispose();
      beamGeo.dispose();
      moteGeo.dispose();
      goldMat.dispose();
      obsidianMat.dispose();
      violetEmissiveMat.dispose();
      frameMat.dispose();
      beamMat.dispose();
      moteMat.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, []);

  if (fallbackActive) {
    return (
      <div
        className="absolute inset-0 bg-cover bg-center opacity-50"
        style={{ backgroundImage: 'url(/src/assets/images/hero_cinema_auditorium_1797261456883.jpg)' }}
        aria-hidden="true"
      />
    );
  }

  return <div ref={mountRef} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true" />;
}
