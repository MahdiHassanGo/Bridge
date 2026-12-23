"use client";

import { useEffect, useRef, useState } from "react";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const WIDE_SCREEN = "(min-width: 1280px)";

const SCENE_WIDTH = 264;
const SCENE_HEIGHT = 96;

/** Matching static silhouette rendered for SSR, reduced motion, narrow screens, or missing WebGL. */
function BridgeStaticFallback() {
  return (
    <svg
      viewBox="0 0 300 104"
      fill="none"
      aria-hidden="true"
      className="h-[96px] w-[264px]"
    >
      <path
        d="M14 72h272"
        stroke="var(--bridge-ink)"
        strokeOpacity="0.22"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M84 18v66M216 18v66"
        stroke="var(--bridge-primary)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M18 62Q54 50 84 22Q150 70 216 22Q246 50 282 62"
        stroke="var(--bridge-primary)"
        strokeOpacity="0.88"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="112" cy="68" r="4" fill="var(--bridge-primary)" />
      <circle cx="152" cy="68" r="4" fill="var(--bridge-accent)" />
      <circle cx="192" cy="68" r="4" fill="var(--bridge-sage)" />
    </svg>
  );
}

/**
 * Interactive 3D Three.js suspension bridge rendered in the Overview banner on desktop.
 * Features angled perspective pylons, catenary cables, vertical hangers, traveling lead/deal
 * signal pulses, subtle ambient floating nodes, and smooth pointer-driven parallax orbit.
 * Automatically pauses when offscreen or when the tab is hidden.
 */
export function BridgeMarkScene() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (
      !host ||
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const container = host;
    const motionQuery = window.matchMedia(REDUCED_MOTION);
    const wideQuery = window.matchMedia(WIDE_SCREEN);
    if (motionQuery.matches || !wideQuery.matches) {
      return;
    }

    let disposed = false;
    let rafId = 0;
    let cleanup: (() => void) | null = null;

    async function mount() {
      const canvas = document.createElement("canvas");
      canvas.className = "h-[96px] w-[264px]";
      canvas.setAttribute("aria-hidden", "true");
      const gl =
        canvas.getContext("webgl2", { alpha: true, antialias: true }) ??
        canvas.getContext("webgl", { alpha: true, antialias: true });
      if (!gl || disposed) {
        return;
      }

      try {
        const THREE = await import("three");
        if (disposed) {
          return;
        }

        const renderer = new THREE.WebGLRenderer({
          canvas,
          context: gl as WebGLRenderingContext,
          alpha: true,
          antialias: true,
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(SCENE_WIDTH, SCENE_HEIGHT, false);
        renderer.setClearColor(0x000000, 0);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(
          30,
          SCENE_WIDTH / SCENE_HEIGHT,
          0.1,
          400,
        );
        camera.position.set(0, 18, 172);
        camera.lookAt(0, -2, 0);

        const bridgeGroup = new THREE.Group();
        scene.add(bridgeGroup);

        const geometries: Array<{ dispose: () => void }> = [];
        const materials: Array<{ dispose: () => void }> = [];

        const primaryMat = new THREE.MeshStandardMaterial({
          color: 0xe65747,
          roughness: 0.35,
          metalness: 0.15,
        });
        const inkMat = new THREE.MeshStandardMaterial({
          color: 0x241615,
          transparent: true,
          opacity: 0.24,
          roughness: 0.6,
        });
        const deckAccentMat = new THREE.MeshBasicMaterial({
          color: 0xf5c46b,
          transparent: true,
          opacity: 0.38,
        });
        const cableMat = new THREE.LineBasicMaterial({
          color: 0xe65747,
          transparent: true,
          opacity: 0.9,
        });
        const backCableMat = new THREE.LineBasicMaterial({
          color: 0xe65747,
          transparent: true,
          opacity: 0.36,
        });
        const hangerMat = new THREE.LineBasicMaterial({
          color: 0x241615,
          transparent: true,
          opacity: 0.16,
        });
        materials.push(
          primaryMat,
          inkMat,
          deckAccentMat,
          cableMat,
          backCableMat,
          hangerMat,
        );

        // Warm studio lighting for subtle 3D depth on pylons and pulse spheres.
        const ambient = new THREE.AmbientLight(0xfff7ec, 1.3);
        const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
        keyLight.position.set(60, 80, 100);
        const rimLight = new THREE.DirectionalLight(0xf5c46b, 0.7);
        rimLight.position.set(-70, 20, -40);
        scene.add(ambient, keyLight, rimLight);

        // Main deck slab + thin warm highlight strip.
        const deckGeo = new THREE.BoxGeometry(236, 3.2, 16);
        const deck = new THREE.Mesh(deckGeo, inkMat);
        deck.position.set(0, -14, 0);
        bridgeGroup.add(deck);
        geometries.push(deckGeo);

        const stripGeo = new THREE.BoxGeometry(232, 0.9, 2);
        const strip = new THREE.Mesh(stripGeo, deckAccentMat);
        strip.position.set(0, -12.1, 7);
        bridgeGroup.add(strip);
        geometries.push(stripGeo);

        // Twin architectural H-frame towers (front + back legs + cross beams).
        const legGeo = new THREE.BoxGeometry(4.2, 52, 4.2);
        const beamGeo = new THREE.BoxGeometry(4, 2.8, 18);
        const capGeo = new THREE.BoxGeometry(6, 2.2, 6);
        geometries.push(legGeo, beamGeo, capGeo);

        for (const tx of [-58, 58]) {
          for (const tz of [-6.5, 6.5]) {
            const leg = new THREE.Mesh(legGeo, primaryMat);
            leg.position.set(tx, 1, tz);
            bridgeGroup.add(leg);

            const cap = new THREE.Mesh(capGeo, primaryMat);
            cap.position.set(tx, 27.6, tz);
            bridgeGroup.add(cap);
          }
          for (const by of [6, 22]) {
            const beam = new THREE.Mesh(beamGeo, primaryMat);
            beam.position.set(tx, by, 0);
            bridgeGroup.add(beam);
          }
        }

        // Front and back catenary suspension cables + vertical suspender hangers.
        const makeCurves = (z: number) => [
          new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(-114, -10, z),
            new THREE.Vector3(-82, -2, z),
            new THREE.Vector3(-58, 26, z),
          ),
          new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(-58, 26, z),
            new THREE.Vector3(0, -24, z),
            new THREE.Vector3(58, 26, z),
          ),
          new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(58, 26, z),
            new THREE.Vector3(82, -2, z),
            new THREE.Vector3(114, -10, z),
          ),
        ];

        const frontCurves = makeCurves(6.5);
        const backCurves = makeCurves(-6.5);

        for (const curve of frontCurves) {
          const geo = new THREE.BufferGeometry().setFromPoints(
            curve.getPoints(28),
          );
          bridgeGroup.add(new THREE.Line(geo, cableMat));
          geometries.push(geo);
        }
        for (const curve of backCurves) {
          const geo = new THREE.BufferGeometry().setFromPoints(
            curve.getPoints(28),
          );
          bridgeGroup.add(new THREE.Line(geo, backCableMat));
          geometries.push(geo);
        }

        // Vertical hangers along the front span connecting cable to deck.
        const hangerPoints: Array<{ x: number; y: number; z: number }> = [];
        for (const t of [0.14, 0.28, 0.42, 0.56, 0.7, 0.84]) {
          const p = frontCurves[1].getPoint(t);
          hangerPoints.push(p, new THREE.Vector3(p.x, -12.4, 6.5));
        }
        for (const curve of [frontCurves[0], frontCurves[2]]) {
          for (const t of [0.35, 0.65]) {
            const p = curve.getPoint(t);
            hangerPoints.push(p, new THREE.Vector3(p.x, -12.4, 6.5));
          }
        }
        const hangerGeo = new THREE.BufferGeometry().setFromPoints(
          hangerPoints.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
        );
        bridgeGroup.add(new THREE.LineSegments(hangerGeo, hangerMat));
        geometries.push(hangerGeo);

        // Continuous traveling signal pulses along the deck (leads/deals in motion).
        const pulseGeo = new THREE.SphereGeometry(3.4, 18, 18);
        const haloGeo = new THREE.SphereGeometry(5.6, 16, 16);
        geometries.push(pulseGeo, haloGeo);

        const pulseSpecs = [
          { color: 0xe65747, speed: 0.14, offset: 0.0, z: 4.5 },
          { color: 0xf5c46b, speed: 0.11, offset: 0.36, z: 1.5 },
          { color: 0x90dcca, speed: 0.16, offset: 0.68, z: -2.0 },
        ];
        const pulses = pulseSpecs.map((spec) => {
          const coreMat = new THREE.MeshBasicMaterial({ color: spec.color });
          const glowMat = new THREE.MeshBasicMaterial({
            color: spec.color,
            transparent: true,
            opacity: 0.22,
          });
          materials.push(coreMat, glowMat);
          const group = new THREE.Group();
          group.add(new THREE.Mesh(pulseGeo, coreMat));
          group.add(new THREE.Mesh(haloGeo, glowMat));
          group.position.set(0, -10.2, spec.z);
          bridgeGroup.add(group);
          return { group, ...spec };
        });

        // Restrained floating ambient nodes around the bridge arch.
        const nodeCount = 14;
        const nodePositions = new Float32Array(nodeCount * 3);
        const nodeSeeds = Array.from({ length: nodeCount }, (_, idx) => {
          const angle = (idx / nodeCount) * Math.PI * 2;
          const x = ((idx * 37) % 210) - 105;
          const y = 4 + Math.sin(angle * 2) * 18;
          const z = Math.cos(angle * 3) * 18;
          nodePositions[idx * 3] = x;
          nodePositions[idx * 3 + 1] = y;
          nodePositions[idx * 3 + 2] = z;
          return { baseY: y, phase: idx * 0.7 };
        });
        const nodeGeo = new THREE.BufferGeometry();
        nodeGeo.setAttribute(
          "position",
          new THREE.BufferAttribute(nodePositions, 3),
        );
        const nodeMat = new THREE.PointsMaterial({
          color: 0xe65747,
          size: 3.1,
          transparent: true,
          opacity: 0.42,
        });
        const nodes = new THREE.Points(nodeGeo, nodeMat);
        bridgeGroup.add(nodes);
        geometries.push(nodeGeo);
        materials.push(nodeMat);

        // Pointer parallax targets (smoothly eased inside loop).
        let targetRotY = -0.14;
        let targetRotX = 0.08;
        let currentRotY = targetRotY;
        let currentRotX = targetRotX;
        let visible = true;
        let pageVisible = !document.hidden;

        const handlePointerMove = (event: PointerEvent) => {
          const x = event.clientX / window.innerWidth - 0.5;
          const y = event.clientY / window.innerHeight - 0.5;
          targetRotY = -0.14 + x * 0.42;
          targetRotX = 0.08 + y * 0.16;
        };

        const handleVisibility = () => {
          pageVisible = !document.hidden;
        };

        const observer = new IntersectionObserver(([entry]) => {
          visible = entry?.isIntersecting ?? true;
        });
        observer.observe(container);

        const handleContextLost = (event: Event) => {
          event.preventDefault();
          stop();
        };

        const handlePreferenceChange = () => {
          if (motionQuery.matches || !wideQuery.matches) {
            stop();
          }
        };

        const stop = () => {
          if (disposed) return;
          disposed = true;
          window.cancelAnimationFrame(rafId);
          window.removeEventListener("pointermove", handlePointerMove);
          document.removeEventListener("visibilitychange", handleVisibility);
          canvas.removeEventListener("webglcontextlost", handleContextLost);
          motionQuery.removeEventListener("change", handlePreferenceChange);
          wideQuery.removeEventListener("change", handlePreferenceChange);
          observer.disconnect();
          for (const g of geometries) g.dispose();
          for (const m of materials) m.dispose();
          renderer.dispose();
          canvas.remove();
          setLive(false);
        };

        window.addEventListener("pointermove", handlePointerMove, {
          passive: true,
        });
        document.addEventListener("visibilitychange", handleVisibility);
        canvas.addEventListener("webglcontextlost", handleContextLost);
        motionQuery.addEventListener("change", handlePreferenceChange);
        wideQuery.addEventListener("change", handlePreferenceChange);
        container.appendChild(canvas);
        setLive(true);

        const startedAt = performance.now();
        const renderFrame = (now: number) => {
          if (disposed) return;
          rafId = window.requestAnimationFrame(renderFrame);
          if (!visible || !pageVisible) return;

          const t = (now - startedAt) / 1000;
          const swayY = Math.sin(t * 0.45) * 0.05;
          currentRotY += (targetRotY + swayY - currentRotY) * 0.06;
          currentRotX += (targetRotX - currentRotX) * 0.06;
          bridgeGroup.rotation.y = currentRotY;
          bridgeGroup.rotation.x = currentRotX;

          // Smooth crossing pulses along the bridge deck.
          for (const p of pulses) {
            const u = (t * p.speed + p.offset) % 1;
            const eased = u < 0.08 ? u / 0.08 : u > 0.92 ? (1 - u) / 0.08 : 1;
            p.group.position.x = -112 + u * 224;
            p.group.scale.setScalar(0.55 + eased * 0.45);
          }

          // Gentle floating ambient nodes.
          const posAttr = nodeGeo.getAttribute("position");
          for (let i = 0; i < nodeCount; i++) {
            const y =
              nodeSeeds[i].baseY + Math.sin(t * 0.9 + nodeSeeds[i].phase) * 2.4;
            posAttr.setY(i, y);
          }
          posAttr.needsUpdate = true;

          renderer.render(scene, camera);
        };

        rafId = window.requestAnimationFrame(renderFrame);
        cleanup = stop;
      } catch {
        setLive(false);
      }
    }

    void mount();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      cleanup?.();
    };
  }, []);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      data-scene={live ? "live" : "static"}
      className="relative hidden h-[96px] w-[264px] shrink-0 items-center justify-center xl:flex"
    >
      {live ? null : <BridgeStaticFallback />}
    </div>
  );
}
