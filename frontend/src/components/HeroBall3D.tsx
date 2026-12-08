import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export default function HeroBall3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !mountRef.current) {
      setFallback(true);
      return;
    }

    let renderer: THREE.WebGLRenderer | null = null;
    let animId = 0;

    try {
      const container = mountRef.current;
      const width = container.clientWidth || 340;
      const height = container.clientHeight || 340;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
      camera.position.z = 5.0;

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      // 1. Dominant Football (White + Navy + Lime panels)
      const fbCanvas = document.createElement('canvas');
      fbCanvas.width = 512;
      fbCanvas.height = 256;
      const ctx = fbCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, 512, 256);
        ctx.strokeStyle = '#172A36';
        ctx.lineWidth = 7;
        for (let i = 0; i < 6; i++) {
          ctx.beginPath();
          ctx.arc(45 + i * 85, 128, 36, 0, Math.PI * 2);
          ctx.fillStyle = i % 2 === 0 ? '#172A36' : '#DFFF00';
          ctx.fill();
          ctx.stroke();
        }
      }
      const fbTex = new THREE.CanvasTexture(fbCanvas);
      const football = new THREE.Mesh(
        new THREE.SphereGeometry(1.18, 40, 40),
        new THREE.MeshStandardMaterial({ map: fbTex, roughness: 0.3, metalness: 0.08 })
      );
      scene.add(football);

      // 2. Orbiting Basketball
      const basketball = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 28, 28),
        new THREE.MeshStandardMaterial({ color: 0xe86f2c, roughness: 0.55 })
      );
      basketball.position.set(1.85, 0.95, -0.4);
      scene.add(basketball);

      // 3. Orbiting Tennis Ball (Electric Lime)
      const tennisBall = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 24, 24),
        new THREE.MeshStandardMaterial({ color: 0xdfff00, roughness: 0.65 })
      );
      tennisBall.position.set(-1.75, 0.85, 0.35);
      scene.add(tennisBall);

      // 4. Orbiting Cricket Ball (Crimson)
      const cricketBall = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 24, 24),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.35, metalness: 0.15 })
      );
      cricketBall.position.set(-1.45, -1.15, 0.55);
      scene.add(cricketBall);

      // Subtle Orbital Ring
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.75, 0.022, 16, 80),
        new THREE.MeshBasicMaterial({ color: 0xdfff00, transparent: true, opacity: 0.5 })
      );
      ring.rotation.x = Math.PI / 2.5;
      ring.rotation.y = 0.3;
      scene.add(ring);

      const sunLight = new THREE.DirectionalLight(0xffffff, 2.3);
      sunLight.position.set(4, 5, 6);
      scene.add(sunLight);
      scene.add(new THREE.HemisphereLight(0x87ceeb, 0x23833d, 1.2));

      let targetX = 0;
      let targetY = 0;
      const onPointerMove = (e: MouseEvent) => {
        const nx = (e.clientX / window.innerWidth) * 2 - 1;
        const ny = (e.clientY / window.innerHeight) * 2 - 1;
        targetX = ny * 0.4;
        targetY = nx * 0.55;
      };
      window.addEventListener('mousemove', onPointerMove, { passive: true });

      let t = 0;
      const animate = () => {
        animId = requestAnimationFrame(animate);
        t += 0.015;
        football.rotation.y += 0.008;
        football.rotation.x += (targetX - football.rotation.x) * 0.04;
        football.rotation.z += (targetY * 0.2 - football.rotation.z) * 0.04;

        basketball.position.y = 0.95 + Math.sin(t) * 0.18;
        basketball.rotation.y += 0.014;
        tennisBall.position.y = 0.85 + Math.cos(t * 1.2) * 0.16;
        cricketBall.position.y = -1.15 + Math.sin(t * 1.4) * 0.12;
        ring.rotation.z += 0.004;
        renderer?.render(scene, camera);
      };
      animate();

      return () => {
        window.removeEventListener('mousemove', onPointerMove);
        cancelAnimationFrame(animId);
        fbTex.dispose();
        renderer?.dispose();
      };
    } catch {
      setFallback(true);
    }
  }, []);

  if (fallback) {
    return (
      <div className="animate-float-slow flex h-64 w-64 items-center justify-center rounded-full bg-gradient-to-br from-white via-slate-100 to-[#8BCF65] shadow-2xl ring-4 ring-[#DFFF00]/60 sm:h-72 sm:w-72">
        <div className="h-44 w-44 rounded-full border-4 border-dashed border-[#172A36]/40 bg-[#DFFF00]/25" />
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className="animate-float-slow pointer-events-none h-72 w-72 drop-shadow-[0_28px_35px_rgba(23,42,54,0.38)] sm:h-88 sm:w-88"
      aria-hidden="true"
    />
  );
}
