"use client";

import { useEffect, useRef, useState } from "react";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const WIDE_SCREEN = "(min-width: 1280px)";
const ENTRANCE_MS = 1800;

/** Matching static silhouette rendered for SSR, reduced motion, narrow screens, or missing WebGL. */
function BridgeStaticFallback() {
  return (
    <svg
      viewBox="0 0 180 56"
      fill="none"
      aria-hidden="true"
      className="h-14 w-[180px]"
    >
      <path
        d="M8 38h164"
        stroke="var(--bridge-ink)"
        strokeOpacity="0.24"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M46 12v32M134 12v32"
        stroke="var(--bridge-primary)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M12 31Q32 27 46 14Q90 39 134 14Q148 27 168 31"
        stroke="var(--bridge-primary)"
        strokeOpacity="0.82"
        strokeWidth="2.25"
        strokeLinecap="round"
      />
      <circle cx="64" cy="34.5" r="3.5" fill="var(--bridge-primary)" />
      <circle cx="96" cy="34.5" r="3.5" fill="var(--bridge-accent)" />
      <circle cx="122" cy="34.5" r="3.5" fill="var(--bridge-sage)" />
    </svg>
  );
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Compact decorative Three.js suspension bridge beside the Overview header on wide screens.
 * Plays a short 1.8s crossing-marker entrance animation and then stops rendering completely.
 */
export function BridgeMarkScene() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof window === "undefined" || typeof window.matchMedia !== "function") {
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
      canvas.className = "h-14 w-[180px]";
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

        const width = 180;
        const height = 56;
        const renderer = new THREE.WebGLRenderer({
          canvas,
          context: gl as WebGLRenderingContext,
          alpha: true,
          antialias: true,
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height, false);
        renderer.setClearColor(0x000000, 0);

        const scene = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(-90, 90, 28, -28, 0.1, 100);
        camera.position.set(0, 0, 20);

        const geometries: Array<{ dispose: () => void }> = [];
        const materials: Array<{ dispose: () => void }> = [];

        const primaryMat = new THREE.MeshBasicMaterial({ color: 0xe65747 });
        const inkMat = new THREE.MeshBasicMaterial({
          color: 0x241615,
          transparent: true,
          opacity: 0.24,
        });
        const cableMat = new THREE.LineBasicMaterial({
          color: 0xe65747,
          transparent: true,
          opacity: 0.85,
        });
        const markerColors = [0xe65747, 0xf5c46b, 0x90dcca];
        materials.push(primaryMat, inkMat, cableMat);

        // Deck
        const deckGeo = new THREE.BoxGeometry(164, 2.4, 2);
        const deck = new THREE.Mesh(deckGeo, inkMat);
        deck.position.set(0, -10, 0);
        scene.add(deck);
        geometries.push(deckGeo);

        // Towers
        const towerGeo = new THREE.BoxGeometry(3.2, 32, 2);
        for (const tx of [-44, 44]) {
          const tower = new THREE.Mesh(towerGeo, primaryMat);
          tower.position.set(tx, 0, 0);
          scene.add(tower);
        }
        geometries.push(towerGeo);

        // Parabolic suspension cables
        const leftCurve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(-78, -3, 0),
          new THREE.Vector3(-56, 2, 0),
          new THREE.Vector3(-44, 14, 0),
        );
        const midCurve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(-44, 14, 0),
          new THREE.Vector3(0, -11, 0),
          new THREE.Vector3(44, 14, 0),
        );
        const rightCurve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(44, 14, 0),
          new THREE.Vector3(56, 2, 0),
          new THREE.Vector3(78, -3, 0),
        );
        for (const curve of [leftCurve, midCurve, rightCurve]) {
          const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(24));
          const line = new THREE.Line(lineGeo, cableMat);
          scene.add(line);
          geometries.push(lineGeo);
        }

        // Three crossing markers that settle along the deck
        const dotGeo = new THREE.SphereGeometry(3.6, 16, 16);
        geometries.push(dotGeo);
        const targetXs = [-26, 6, 32];
        const startXs = [-78, -72, -66];
        const dots = targetXs.map((_, index) => {
          const mat = new THREE.MeshBasicMaterial({ color: markerColors[index] });
          materials.push(mat);
          const dot = new THREE.Mesh(dotGeo, mat);
          dot.position.set(startXs[index], -6.5, 2);
          scene.add(dot);
          return dot;
        });

        const handleContextLost = (event: Event) => {
          event.preventDefault();
          stop();
        };

        const stop = () => {
          if (disposed) return;
          disposed = true;
          window.cancelAnimationFrame(rafId);
          canvas.removeEventListener("webglcontextlost", handleContextLost);
          motionQuery.removeEventListener("change", handlePreferenceChange);
          wideQuery.removeEventListener("change", handlePreferenceChange);
          for (const g of geometries) g.dispose();
          for (const m of materials) m.dispose();
          renderer.dispose();
          canvas.remove();
          setLive(false);
        };

        const handlePreferenceChange = () => {
          if (motionQuery.matches || !wideQuery.matches) {
            stop();
          }
        };

        canvas.addEventListener("webglcontextlost", handleContextLost);
        motionQuery.addEventListener("change", handlePreferenceChange);
        wideQuery.addEventListener("change", handlePreferenceChange);
        container.appendChild(canvas);
        setLive(true);

        const startedAt = performance.now();
        const renderFrame = (now: number) => {
          if (disposed) return;
          const elapsed = now - startedAt;
          const progress = Math.min(Math.max(elapsed / ENTRANCE_MS, 0), 1);

          dots.forEach((dot, idx) => {
            const localStart = idx * 0.14;
            const local = Math.min(
              Math.max((progress - localStart) / (1 - localStart), 0),
              1,
            );
            const eased = easeOutCubic(local);
            dot.position.x = startXs[idx] + (targetXs[idx] - startXs[idx]) * eased;
          });

          renderer.render(scene, camera);

          if (progress < 1) {
            rafId = window.requestAnimationFrame(renderFrame);
          }
          // Intentionally stops scheduling frames once progress reaches 1.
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
      className="relative hidden h-14 w-[180px] shrink-0 items-center justify-center xl:flex"
    >
      {live ? null : <BridgeStaticFallback />}
    </div>
  );
}
