import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

interface CinematicLandingSceneProps {
  animationPhase: 'playing' | 'docked';
  replayKey: number;
}

/**
 * Three.js 3D Cinematic Financial Scene:
 * - Floating metallic gold coins and emerald-gold currency notes
 * - Stylized 3D leather wallet opening its top flap
 * - Articulated stylized hand motif lifting a luxury obsidian-gold card out of the wallet
 * - Card moves toward the camera, rotates & flips, and aligns smoothly into the live login panel
 */
export const CinematicLandingScene: React.FC<CinematicLandingSceneProps> = ({
  animationPhase,
  replayKey,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef(animationPhase);
  phaseRef.current = animationPhase;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050a08, 0.045);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.6, 8.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    // Cinematic lighting: Emerald ambient + Gold rim + Warm key light
    const ambient = new THREE.AmbientLight(0x103b2c, 1.3);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff1d0, 2.4);
    keyLight.position.set(4, 6, 6);
    scene.add(keyLight);

    const emeraldRim = new THREE.PointLight(0x10b981, 4.5, 18);
    emeraldRim.position.set(-4, 2, 3);
    scene.add(emeraldRim);

    const goldAccent = new THREE.PointLight(0xd4af37, 3.8, 16);
    goldAccent.position.set(3.5, -1.5, 4);
    scene.add(goldAccent);

    // Subtle floating gold dust particles
    const particleCount = 140;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 18;
      pPos[i * 3 + 1] = (Math.random() - 0.5) * 11;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 10 - 1;
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({ color: 0xf5d782, size: 0.045, transparent: true, opacity: 0.55 });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    // Floating currency coins & currency notes
    const coins: Array<{ mesh: THREE.Mesh; speed: number; offset: number; baseY: number }> = [];
    const coinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.045, 28);
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.88,
      roughness: 0.22,
    });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(coinGeo, coinMat);
      const baseY = (Math.random() - 0.5) * 5.2;
      m.position.set((Math.random() - 0.5) * 11, baseY, (Math.random() - 0.5) * 5 - 1.5);
      m.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      scene.add(m);
      coins.push({ mesh: m, speed: 0.6 + Math.random() * 0.8, offset: Math.random() * Math.PI * 2, baseY });
    }

    const notes: Array<{ mesh: THREE.Mesh; speed: number; offset: number; baseY: number }> = [];
    const noteGeo = new THREE.BoxGeometry(0.85, 0.42, 0.012);
    const noteMat = new THREE.MeshStandardMaterial({
      color: 0x0d4f3c,
      emissive: 0x052e22,
      metalness: 0.35,
      roughness: 0.45,
    });
    for (let i = 0; i < 10; i++) {
      const n = new THREE.Mesh(noteGeo, noteMat);
      const baseY = (Math.random() - 0.5) * 4.8;
      n.position.set((Math.random() - 0.5) * 11, baseY, (Math.random() - 0.5) * 4 - 2);
      n.rotation.set(Math.random() * 0.8, Math.random() * Math.PI, Math.random() * 0.5);
      scene.add(n);
      notes.push({ mesh: n, speed: 0.4 + Math.random() * 0.6, offset: Math.random() * Math.PI * 2, baseY });
    }

    // Wallet + Hand + Card Rig (shifted right on desktop to showcase beside hero copy)
    const rig = new THREE.Group();
    const isWide = width >= 960;
    rig.position.set(isWide ? 2.1 : 0, -0.35, 0);
    scene.add(rig);

    // Wallet body
    const walletGroup = new THREE.Group();
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x0c1915, roughness: 0.65, metalness: 0.15 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.85 });

    const walletBase = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.7, 0.36), leatherMat);
    walletGroup.add(walletBase);
    const walletTrim = new THREE.Mesh(new THREE.BoxGeometry(2.84, 0.06, 0.39), trimMat);
    walletTrim.position.y = -0.82;
    walletGroup.add(walletTrim);

    // Wallet hinged flap
    const flapPivot = new THREE.Group();
    flapPivot.position.set(0, 0.85, 0.16);
    const flapMesh = new THREE.Mesh(new THREE.BoxGeometry(2.76, 0.72, 0.07), leatherMat);
    flapMesh.position.set(0, -0.36, 0.03);
    flapPivot.add(flapMesh);
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.1), trimMat);
    clasp.position.set(0, -0.66, 0.05);
    flapPivot.add(clasp);
    walletGroup.add(flapPivot);
    rig.add(walletGroup);

    // Stylized sculpted hand silhouette holding/pulling card
    const handGroup = new THREE.Group();
    const handMat = new THREE.MeshStandardMaterial({
      color: 0x1e3a32,
      roughness: 0.4,
      metalness: 0.25,
    });
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 0.24), handMat);
    handGroup.add(palm);
    for (let f = 0; f < 4; f++) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.42, 6, 12), handMat);
      finger.position.set(-0.32 + f * 0.21, 0.56, 0.04);
      finger.rotation.x = 0.22;
      handGroup.add(finger);
    }
    handGroup.position.set(1.8, 1.3, 0.35);
    rig.add(handGroup);

    // Luxury FINORA Financial Card
    const cardGroup = new THREE.Group();
    const cardBodyMat = new THREE.MeshStandardMaterial({
      color: 0x081310,
      metalness: 0.75,
      roughness: 0.22,
    });
    const cardBody = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.48, 0.05), cardBodyMat);
    cardGroup.add(cardBody);

    // Gold border & EMV chip on card front
    const cardBorder = new THREE.Mesh(new THREE.BoxGeometry(2.38, 1.51, 0.03), trimMat);
    cardGroup.add(cardBorder);
    const chip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.06), trimMat);
    chip.position.set(-0.75, 0.12, 0.01);
    cardGroup.add(chip);
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.26, 0.055),
      new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x064e3b, metalness: 0.5, roughness: 0.3 })
    );
    stripe.position.set(0, -0.35, -0.005);
    cardGroup.add(stripe);

    cardGroup.position.set(0, 0.1, 0.04);
    rig.add(cardGroup);

    const startTime = performance.now();
    let frameId = 0;

    const animate = (now: number) => {
      frameId = requestAnimationFrame(animate);
      const elapsed = (now - startTime) / 1000;
      const docked = phaseRef.current === 'docked';

      // Ambient particles & currency motion
      particles.rotation.y = elapsed * 0.04;
      coins.forEach((c) => {
        c.mesh.rotation.y += 0.015 * c.speed;
        c.mesh.rotation.x += 0.008 * c.speed;
        c.mesh.position.y = c.baseY + Math.sin(elapsed * c.speed + c.offset) * 0.28;
      });
      notes.forEach((n) => {
        n.mesh.rotation.z += 0.005 * n.speed;
        n.mesh.position.y = n.baseY + Math.cos(elapsed * n.speed + n.offset) * 0.22;
      });

      // Timeline (0s -> 4.2s cinematic reveal)
      const t = docked ? 4.5 : Math.min(elapsed, 4.5);

      // Phase 1 (0 - 1.1s): Hand approaches, wallet flap opens
      const openProgress = THREE.MathUtils.clamp(t / 1.1, 0, 1);
      flapPivot.rotation.x = -openProgress * 1.45;

      // Phase 2 (0.8 - 2.4s): Hand pulls card upward out of wallet
      const pullProgress = THREE.MathUtils.clamp((t - 0.75) / 1.4, 0, 1);
      const smoothPull = pullProgress * pullProgress * (3 - 2 * pullProgress);

      // Phase 3 (2.1 - 3.9s): Card glides toward camera, rotates & flips, wallet recedes
      const glideProgress = THREE.MathUtils.clamp((t - 2.0) / 1.6, 0, 1);
      const smoothGlide = glideProgress * glideProgress * (3 - 2 * glideProgress);

      handGroup.position.x = THREE.MathUtils.lerp(1.75, 0.15, Math.min(1, t / 1.2)) + smoothGlide * 2.2;
      handGroup.position.y = THREE.MathUtils.lerp(1.1, 0.55, Math.min(1, t / 1.2)) + smoothPull * 1.35 + smoothGlide * 0.8;
      handGroup.position.z = 0.35 - smoothGlide * 1.5;

      walletGroup.position.y = -smoothGlide * 1.6;
      walletGroup.position.z = -smoothGlide * 2.4;
      walletGroup.rotation.x = smoothGlide * 0.35;

      cardGroup.position.y = 0.08 + smoothPull * 1.45 - smoothGlide * 0.95;
      cardGroup.position.z = 0.04 + smoothGlide * 3.1;
      cardGroup.rotation.y = smoothGlide * Math.PI * 2 + Math.sin(elapsed * 0.7) * 0.08;
      cardGroup.rotation.x = Math.sin(elapsed * 0.5) * 0.05;
      const cardScale = 1.0 + smoothGlide * 0.28;
      cardGroup.scale.set(cardScale, cardScale, cardScale);

      renderer.render(scene, camera);
    };

    frameId = requestAnimationFrame(animate);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      rig.position.x = w >= 960 ? 2.1 : 0;
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [replayKey]);

  return <div ref={mountRef} className="absolute inset-0 w-full h-full pointer-events-none" />;
};
