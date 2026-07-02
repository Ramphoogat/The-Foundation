import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import * as THREE from "three";
import "./bootup.css";

const ACCENT = 0xd4943a;
const ACCENT_BRIGHT = 0xf0b254;
const BG_COLOR = 0x08080a;
const PARTICLE_COUNT = 420;
type BootMode = "startup" | "wake";

const terminalLines = [
  { text: "foundation-os v4.2.1 initializing...", speed: 18 },
  { text: "Loading core modules", speed: 20, status: " [OK]" },
  { text: "Establishing neural mesh", speed: 20, status: " [OK]" },
  { text: "Calibrating agent protocols", speed: 20, status: " [OK]" },
  { text: "Syncing mission databases", speed: 20, status: " [OK]" },
  { text: "Verifying deliverable pipelines", speed: 20, status: " [OK]" },
  { text: "", speed: 0 },
  { text: "All systems nominal.", speed: 28 },
  { text: "Launching interface...", speed: 32 },
];

export function Bootup({ mode = "startup" }: { mode?: BootMode }) {
  const [visible, setVisible] = useState(true);
  const overlayRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const logoRef = useRef<HTMLDivElement>(null);
  const subtitleRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<HTMLDivElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);
  const unlockRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const overlay = overlayRef.current;
    const canvas = canvasRef.current;
    const logo = logoRef.current;
    const subtitle = subtitleRef.current;
    const terminal = terminalRef.current;
    const output = outputRef.current;
    const skip = skipRef.current;
    const unlock = unlockRef.current;
    const slider = sliderRef.current;
    if (!overlay || !canvas || !logo || !subtitle || !terminal || !output || !skip) return;

    let active = true;
    let exiting = false;
    let revealStarted = false;
    let wakeUnlocked = false;
    let sleepTransitioning = mode === "wake";
    let raf = 0;
    let exitTimeline: gsap.core.Timeline | null = null;
    let sleepTimeline: gsap.core.Timeline | null = null;
    let wakeBootTimeline: gsap.core.Timeline | null = null;
    const timeouts = new Set<number>();

    const wait = (ms: number) => new Promise<void>((resolve) => {
      const id = window.setTimeout(() => {
        timeouts.delete(id);
        resolve();
      }, ms);
      timeouts.add(id);
    });

    const beginReveal = () => {
      if (revealStarted) return;
      revealStarted = true;
      const workspace = document.querySelector<HTMLElement>(".workspace")?.getBoundingClientRect();
      const targetX = workspace ? workspace.left + workspace.width / 2 : window.innerWidth / 2;
      const targetY = workspace ? workspace.top + workspace.height / 2 : window.innerHeight / 2;
      document.documentElement.style.setProperty("--foundation-core-x", `${targetX}px`);
      document.documentElement.style.setProperty("--foundation-core-y", `${targetY}px`);
      document.documentElement.dataset.foundationBoot = "revealed";
      window.dispatchEvent(new CustomEvent("foundation-preloader-reveal"));
    };

    const finish = () => {
      if (!active) return;
      beginReveal();
      active = false;
      window.dispatchEvent(new CustomEvent("foundation-preloader-done"));
      setVisible(false);
    };

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion && mode === "startup") {
      beginReveal();
      const id = window.setTimeout(finish, 120);
      timeouts.add(id);
      return () => {
        active = false;
        timeouts.forEach(window.clearTimeout);
      };
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      finish();
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG_COLOR);
    scene.fog = new THREE.FogExp2(BG_COLOR, 0.065);

    const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(4.5, 3.8, 5.5);
    camera.lookAt(0, 1, 0);

    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    scene.add(new THREE.AmbientLight(0x1a1510, 1.2));
    const coreLight = new THREE.PointLight(ACCENT, 4, 12, 1.5);
    coreLight.position.set(0, 1.5, 0);
    scene.add(coreLight);
    const orbitLight = new THREE.PointLight(ACCENT_BRIGHT, 1.8, 10, 1.5);
    scene.add(orbitLight);
    const rimLight = new THREE.PointLight(0x334455, 0.8, 15);
    rimLight.position.set(-5, 4, -5);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(24, 48, 0x1a1510, 0x0f0e0c);
    const gridMaterial = grid.material as THREE.Material;
    gridMaterial.opacity = 0;
    gridMaterial.transparent = true;
    scene.add(grid);

    const layerConfigs = [
      { w: 3.8, h: 0.1, d: 3.8, y: 0 },
      { w: 3, h: 0.1, d: 3, y: 0.55 },
      { w: 2.2, h: 0.1, d: 2.2, y: 1.1 },
      { w: 1.4, h: 0.1, d: 1.4, y: 1.65 },
      { w: 0.6, h: 0.22, d: 0.6, y: 2.2 },
    ];
    const layers = layerConfigs.map((config) => {
      const group = new THREE.Group();
      const geometry = new THREE.BoxGeometry(config.w, config.h, config.d);
      group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
        color: ACCENT,
        transparent: true,
        opacity: 0.045,
        depthWrite: false,
      })));
      const edgeMaterial = new THREE.LineBasicMaterial({ color: ACCENT_BRIGHT, transparent: true, opacity: 0 });
      group.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMaterial));
      const topMaterial = new THREE.MeshBasicMaterial({
        color: ACCENT,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const top = new THREE.Mesh(new THREE.PlaneGeometry(config.w * 0.95, config.d * 0.95), topMaterial);
      top.rotation.x = -Math.PI / 2;
      top.position.y = config.h / 2 + 0.001;
      group.add(top);
      group.position.y = -5;
      scene.add(group);
      return { group, edgeMaterial, topMaterial, targetY: config.y };
    });

    const coreGroup = new THREE.Group();
    const coreGeometry = new THREE.IcosahedronGeometry(0.28, 1);
    const coreEdgesMaterial = new THREE.LineBasicMaterial({ color: ACCENT_BRIGHT, transparent: true, opacity: 0 });
    coreGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(coreGeometry), coreEdgesMaterial));
    const coreMaterial = new THREE.MeshBasicMaterial({ color: ACCENT_BRIGHT, transparent: true, opacity: 0 });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 16), coreMaterial);
    coreGroup.add(core);
    const glowMaterial = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0, depthWrite: false });
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 16), glowMaterial);
    coreGroup.add(glow);
    coreGroup.position.y = -5;
    scene.add(coreGroup);

    const verticalMaterials: THREE.LineBasicMaterial[] = [];
    for (const [x, z] of [[1.9, 1.9], [-1.9, 1.9], [-1.9, -1.9], [1.9, -1.9]]) {
      const geometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x, 0, z),
        new THREE.Vector3(x, 2.72, z),
      ]);
      const material = new THREE.LineBasicMaterial({ color: ACCENT, transparent: true, opacity: 0 });
      scene.add(new THREE.Line(geometry, material));
      verticalMaterials.push(material);
    }

    const angles = new Float32Array(PARTICLE_COUNT);
    const initialRadii = new Float32Array(PARTICLE_COUNT);
    const targetRadii = new Float32Array(PARTICLE_COUNT);
    const heights = new Float32Array(PARTICLE_COUNT);
    const speeds = new Float32Array(PARTICLE_COUNT);
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      angles[i] = Math.random() * Math.PI * 2;
      initialRadii[i] = 3.5 + Math.random() * 5;
      targetRadii[i] = 0.6 + Math.random() * 2.8;
      heights[i] = (Math.random() - 0.35) * 4.5;
      speeds[i] = 0.08 + Math.random() * 0.25;
      positions[i * 3] = Math.cos(angles[i]) * initialRadii[i];
      positions[i * 3 + 1] = heights[i];
      positions[i * 3 + 2] = Math.sin(angles[i]) * initialRadii[i];
    }
    const particleGeometry = new THREE.BufferGeometry();
    const positionAttribute = new THREE.BufferAttribute(positions, 3);
    particleGeometry.setAttribute("position", positionAttribute);
    const textureCanvas = document.createElement("canvas");
    textureCanvas.width = 64;
    textureCanvas.height = 64;
    const textureContext = textureCanvas.getContext("2d");
    if (textureContext) {
      const gradient = textureContext.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, "rgba(240,178,84,1)");
      gradient.addColorStop(0.35, "rgba(212,148,58,.45)");
      gradient.addColorStop(1, "rgba(212,148,58,0)");
      textureContext.fillStyle = gradient;
      textureContext.fillRect(0, 0, 64, 64);
    }
    const particleTexture = new THREE.CanvasTexture(textureCanvas);
    const particleMaterial = new THREE.PointsMaterial({
      size: 0.1,
      map: particleTexture,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    scene.add(new THREE.Points(particleGeometry, particleMaterial));

    const makeRing = (inner: number, outer: number) => {
      const material = new THREE.MeshBasicMaterial({
        color: ACCENT,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 64), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.01;
      scene.add(mesh);
      return { mesh, material };
    };
    const ring = makeRing(2, 2.05);
    const outerRing = makeRing(2.5, 2.53);

    const disposeScene = () => {
      renderer.dispose();
      scene.traverse((object) => {
        const renderable = object as THREE.Mesh;
        renderable.geometry?.dispose();
        if (renderable.material) {
          const materials = Array.isArray(renderable.material) ? renderable.material : [renderable.material];
          materials.forEach((material) => {
            const mapped = material as THREE.Material & { map?: THREE.Texture };
            mapped.map?.dispose();
            material.dispose();
          });
        }
      });
    };

    const exit = (skipTransition = false) => {
      if (exiting || !active) return;
      exiting = true;
      timeouts.forEach(window.clearTimeout);
      timeouts.clear();

      if (skipTransition) {
        beginReveal();
        gsap.to([terminal, logo, subtitle, skip], { opacity: 0, duration: 0.15 });
        gsap.to(overlay, { opacity: 0, duration: 0.28, ease: "power2.out", onComplete: finish });
        return;
      }

      const workspace = document.querySelector<HTMLElement>(".workspace")?.getBoundingClientRect();
      const targetX = workspace ? workspace.left + workspace.width / 2 : window.innerWidth / 2;
      const targetY = workspace ? workspace.top + workspace.height / 2 : window.innerHeight / 2;
      document.documentElement.style.setProperty("--foundation-core-x", `${targetX}px`);
      document.documentElement.style.setProperty("--foundation-core-y", `${targetY}px`);

      const targetNdc = new THREE.Vector3(
        (targetX / window.innerWidth) * 2 - 1,
        -(targetY / window.innerHeight) * 2 + 1,
        0.5,
      ).unproject(camera);
      const currentCorePosition = new THREE.Vector3();
      coreGroup.getWorldPosition(currentCorePosition);
      const distance = camera.position.distanceTo(currentCorePosition);
      const targetWorld = camera.position.clone().add(
        targetNdc.sub(camera.position).normalize().multiplyScalar(distance),
      );

      const fadingMaterials = [
        gridMaterial,
        particleMaterial,
        ring.material,
        outerRing.material,
        ...verticalMaterials,
        ...layers.flatMap(layer => [layer.edgeMaterial, layer.topMaterial]),
      ];

      exitTimeline = gsap.timeline({ onComplete: finish });
      exitTimeline.to([terminal, logo, subtitle, skip], { opacity: 0, duration: 0.28 }, 0);
      exitTimeline.to(fadingMaterials, { opacity: 0, duration: 0.75, ease: "power2.in" }, 0.05);
      exitTimeline.to(coreGroup.position, {
        x: targetWorld.x, y: targetWorld.y, z: targetWorld.z,
        duration: 1.35, ease: "power3.inOut",
      }, 0.08);
      exitTimeline.to(coreGroup.scale, { x: 0.72, y: 0.72, z: 0.72, duration: 1.2, ease: "power2.inOut" }, 0.08);
      exitTimeline.to(coreEdgesMaterial, { opacity: 1, duration: 0.45 }, 0.72);
      exitTimeline.to(coreMaterial, { opacity: 0.72, duration: 0.45 }, 0.72);
      exitTimeline.to(glowMaterial, { opacity: 0.14, duration: 0.45 }, 0.72);
      exitTimeline.call(beginReveal, [], 0.98);
      exitTimeline.to(overlay, { opacity: 0, duration: 0.95, ease: "power2.inOut" }, 0.95);
    };

    const typeLine = async (text: string, element: HTMLElement, speed: number) => {
      for (const character of text) {
        if (!active || exiting) return;
        element.textContent += character;
        await wait(speed);
      }
    };

    const runTerminal = async () => {
      for (const line of terminalLines) {
        if (!active || exiting) return;
        const lineElement = document.createElement("div");
        lineElement.className = "fp-term-line";
        output.appendChild(lineElement);
        if (!line.text) {
          lineElement.innerHTML = "&nbsp;";
          await wait(120);
          continue;
        }
        await typeLine(line.text, lineElement, line.speed);
        if (line.status && active && !exiting) {
          await wait(80);
          const status = document.createElement("span");
          status.className = "fp-term-status";
          status.textContent = line.status;
          lineElement.appendChild(status);
        }
        await wait(180);
      }
      if (active && !exiting) {
        await wait(350);
        exit();
      }
    };

    const startWakeBoot = () => {
      if (mode !== "wake" || wakeUnlocked || !unlock || !slider) return;
      wakeUnlocked = true;
      slider.disabled = true;
      skip.disabled = false;
      slider.value = "100";
      unlock.style.setProperty("--unlock-progress", "100%");
      output.replaceChildren();

      wakeBootTimeline = gsap.timeline({ onComplete: () => { void runTerminal(); } });
      wakeBootTimeline.to(unlock, { opacity: 0, y: 10, duration: 0.35, ease: "power2.in" }, 0);
      wakeBootTimeline.fromTo(logo,
        { xPercent: -50, yPercent: -50, y: 18, scale: 0.92, opacity: 0 },
        { xPercent: -50, yPercent: -50, y: 0, scale: 1, opacity: 1, duration: 0.65, ease: "power3.out" },
        0.2,
      );
      wakeBootTimeline.fromTo(subtitle,
        { xPercent: -50, yPercent: -50, opacity: 0 },
        { xPercent: -50, yPercent: -50, opacity: 1, duration: 0.45 },
        0.38,
      );
      wakeBootTimeline.to([logo, subtitle], { opacity: 0, y: -18, duration: 0.4 }, 1.35);
      wakeBootTimeline.fromTo(terminal,
        { xPercent: -50, yPercent: -50, y: 28, scale: 0.96, opacity: 0 },
        { xPercent: -50, yPercent: -50, y: 0, scale: 1, opacity: 1, duration: 0.6, ease: "power3.out" },
        1.55,
      );
      wakeBootTimeline.to(skip, { opacity: 1, duration: 0.25 }, 1.8);
    };

    const timeline = gsap.timeline({ paused: mode === "wake", onComplete: () => { void runTerminal(); } });
    if (mode === "startup") {
    timeline.to(gridMaterial, { opacity: 0.35, duration: 1.2, ease: "power2.out" }, 0.2);
    timeline.to(ring.material, { opacity: 0.2, duration: 1 }, 0.5);
    timeline.to(outerRing.material, { opacity: 0.1, duration: 1 }, 0.7);
    layers.forEach((layer, index) => {
      const delay = 0.6 + index * 0.38;
      timeline.to(layer.group.position, { y: layer.targetY, duration: 0.9, ease: "power3.out" }, delay);
      timeline.to(layer.edgeMaterial, { opacity: 0.75, duration: 0.6 }, delay + 0.1);
      timeline.to(layer.topMaterial, { opacity: 0.035, duration: 0.6 }, delay + 0.2);
    });
    timeline.to(coreGroup.position, { y: 2.72, duration: 1.1, ease: "power3.out" }, 2.4);
    timeline.to(coreEdgesMaterial, { opacity: 0.9, duration: 0.7 }, 2.6);
    timeline.to(coreMaterial, { opacity: 0.5, duration: 0.7 }, 2.6);
    timeline.to(glowMaterial, { opacity: 0.08, duration: 0.9 }, 2.5);
    verticalMaterials.forEach((material, index) => timeline.to(material, { opacity: 0.18, duration: 0.5 }, 2.8 + index * 0.08));
    timeline.to(particleMaterial, { opacity: 0.75, duration: 2 }, 1.2);
    timeline.fromTo(logo, { xPercent: -50, yPercent: -50, y: 25, scale: 0.88, opacity: 0 }, { xPercent: -50, yPercent: -50, y: 0, scale: 1, opacity: 1, duration: 0.9, ease: "back.out(1.4)" }, 3.4);
    timeline.fromTo(subtitle, { xPercent: -50, yPercent: -50, opacity: 0 }, { xPercent: -50, yPercent: -50, opacity: 1, duration: 0.7 }, 3.8);
    timeline.to(logo, { opacity: 0, y: -25, duration: 0.45 }, 5.2);
    timeline.to(subtitle, { opacity: 0, duration: 0.35 }, 5.2);
    timeline.to([ring.material, outerRing.material], { opacity: 0, duration: 0.4 }, 5.2);
    timeline.fromTo(terminal, { xPercent: -50, yPercent: -50, y: 35, scale: 0.94, opacity: 0 }, { xPercent: -50, yPercent: -50, y: 0, scale: 1, opacity: 1, duration: 0.65, ease: "power3.out" }, 5.5);
    timeline.to(skip, { opacity: 1, duration: 0.3 }, 5.8);
    timeline.to({}, { duration: 0.3 }, 6.1);
    }

    if (mode === "wake" && unlock && slider) {
      const workspace = document.querySelector<HTMLElement>(".workspace")?.getBoundingClientRect();
      const targetX = workspace ? workspace.left + workspace.width / 2 : window.innerWidth / 2;
      const targetY = workspace ? workspace.top + workspace.height / 2 : window.innerHeight / 2;
      const targetNdc = new THREE.Vector3(
        (targetX / window.innerWidth) * 2 - 1,
        -(targetY / window.innerHeight) * 2 + 1,
        0.5,
      ).unproject(camera);
      const distance = camera.position.distanceTo(new THREE.Vector3(0, 1.1, 0));
      const targetWorld = camera.position.clone().add(
        targetNdc.sub(camera.position).normalize().multiplyScalar(distance),
      );

      document.documentElement.style.setProperty("--foundation-core-x", `${targetX}px`);
      document.documentElement.style.setProperty("--foundation-core-y", `${targetY}px`);
      document.documentElement.dataset.foundationBoot = "sleeping";
      window.dispatchEvent(new CustomEvent("foundation-preloader-sleep"));

      gsap.set(overlay, { opacity: 0 });
      gsap.set([logo, subtitle, terminal, skip, unlock], { opacity: 0 });
      skip.disabled = true;
      gsap.set(gridMaterial, { opacity: 0 });
      gsap.set([ring.material, outerRing.material, particleMaterial, ...verticalMaterials], { opacity: 0 });
      layers.forEach(layer => {
        layer.group.position.y = layer.targetY;
        layer.edgeMaterial.opacity = 0;
        layer.topMaterial.opacity = 0;
      });
      coreGroup.position.copy(targetWorld);
      coreGroup.scale.setScalar(0.72);
      coreEdgesMaterial.opacity = 1;
      coreMaterial.opacity = 0.72;
      glowMaterial.opacity = 0.14;
      slider.value = "0";
      unlock.style.setProperty("--unlock-progress", "0%");

      sleepTimeline = gsap.timeline({
        onComplete: () => { sleepTransitioning = false; },
      });
      sleepTimeline.to(overlay, { opacity: 1, duration: 0.55, ease: "power2.inOut" }, 0);
      sleepTimeline.to(gridMaterial, { opacity: 0.3, duration: 0.9 }, 0.18);
      sleepTimeline.to(particleMaterial, { opacity: 0.72, duration: 0.9 }, 0.18);
      layers.forEach((layer, index) => {
        sleepTimeline?.to(layer.edgeMaterial, { opacity: 0.7, duration: 0.65 }, 0.25 + index * 0.07);
        sleepTimeline?.to(layer.topMaterial, { opacity: 0.035, duration: 0.65 }, 0.25 + index * 0.07);
      });
      verticalMaterials.forEach((material, index) => {
        sleepTimeline?.to(material, { opacity: 0.16, duration: 0.55 }, 0.35 + index * 0.05);
      });
      sleepTimeline.to(coreGroup.position, { x: 0, y: 2.72, z: 0, duration: 1.25, ease: "power3.inOut" }, 0.08);
      sleepTimeline.to(coreGroup.scale, { x: 1, y: 1, z: 1, duration: 1.1, ease: "power2.inOut" }, 0.08);
      sleepTimeline.to(unlock, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, 1.05);
    }

    const startedAt = performance.now();
    const animate = () => {
      if (!active) return;
      const t = (performance.now() - startedAt) / 1000;
      if (!exiting && !sleepTransitioning) {
        const cameraAngle = t * 0.12 + 0.3;
        camera.position.set(Math.cos(cameraAngle) * 6.2, 3.6 + Math.sin(t * 0.25) * 0.15, Math.sin(cameraAngle) * 6.2);
        camera.lookAt(0, 1.1, 0);
      }
      coreGroup.rotation.set(Math.sin(t * 0.35) * 0.25, t * 0.45, Math.cos(t * 0.28) * 0.1);
      const pulse = 1 + Math.sin(t * 2.5) * 0.12;
      core.scale.setScalar(pulse);
      glow.scale.setScalar(pulse * 1.1);
      coreLight.intensity = 4 + Math.sin(t * 2) * 0.8;
      orbitLight.position.set(Math.cos(t * 0.6) * 3.5, 2.2 + Math.sin(t * 0.9) * 0.6, Math.sin(t * 0.6) * 3.5);
      layers.forEach((layer, index) => {
        if (!exiting && layer.edgeMaterial.opacity > 0.01) layer.edgeMaterial.opacity = 0.6 + Math.sin(t * 1.8 + index * 0.7) * 0.15;
        const breathe = 1 + Math.sin(t * 0.7) * 0.012;
        layer.group.scale.set(breathe, 1, breathe);
      });
      ring.mesh.rotation.z = t * 0.08;
      outerRing.mesh.rotation.z = -t * 0.05;
      const convergence = Math.min(1, t * 0.35);
      const eased = convergence < 1 ? convergence * convergence * (3 - 2 * convergence) : 1;
      for (let i = 0; i < PARTICLE_COUNT; i += 1) {
        angles[i] += speeds[i] * 0.006;
        const radius = initialRadii[i] + (targetRadii[i] - initialRadii[i]) * eased;
        positions[i * 3] = Math.cos(angles[i]) * radius;
        positions[i * 3 + 1] = heights[i] + Math.sin(t * speeds[i] * 1.8 + i * 0.5) * 0.2;
        positions[i * 3 + 2] = Math.sin(angles[i]) * radius;
      }
      positionAttribute.needsUpdate = true;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    animate();

    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    const handleUnlockInput = () => {
      if (!slider || !unlock || wakeUnlocked) return;
      const progress = Number(slider.value);
      unlock.style.setProperty("--unlock-progress", `${progress}%`);
      if (progress >= 96) startWakeBoot();
    };
    const handleUnlockRelease = () => {
      if (!slider || !unlock || wakeUnlocked || Number(slider.value) >= 96) return;
      slider.value = "0";
      unlock.style.setProperty("--unlock-progress", "0%");
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && (mode === "startup" || wakeUnlocked)) {
        timeline.kill();
        exit(true);
      }
    };
    const handleSkip = () => {
      timeline.kill();
      exit(true);
    };
    window.addEventListener("resize", handleResize);
    document.addEventListener("keydown", handleKey);
    skip.addEventListener("click", handleSkip);
    slider?.addEventListener("input", handleUnlockInput);
    slider?.addEventListener("change", handleUnlockRelease);

    return () => {
      active = false;
      timeline.kill();
      exitTimeline?.kill();
      sleepTimeline?.kill();
      wakeBootTimeline?.kill();
      gsap.killTweensOf([overlay, logo, subtitle, terminal, skip]);
      timeouts.forEach(window.clearTimeout);
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("keydown", handleKey);
      skip.removeEventListener("click", handleSkip);
      slider?.removeEventListener("input", handleUnlockInput);
      slider?.removeEventListener("change", handleUnlockRelease);
      disposeScene();
    };
  }, [mode]);

  if (!visible) return null;

  return (
    <div className="foundation-preloader" ref={overlayRef} role="dialog" aria-label="Loading The Foundation" aria-modal="true">
      <canvas className="fp-canvas" ref={canvasRef} />
      <div className="fp-vignette" />
      <div className="fp-logo" ref={logoRef}>FOUNDATION</div>
      <div className="fp-logo-sub" ref={subtitleRef}>AUTONOMIC BUILD SYSTEM</div>
      <div className="fp-terminal" ref={terminalRef}>
        <div className="fp-term-head">
          <span className="fp-dot fp-dot-r" />
          <span className="fp-dot fp-dot-y" />
          <span className="fp-dot fp-dot-g" />
          <span className="fp-term-title">foundation-os - bash</span>
        </div>
        <div className="fp-term-body">
          <div ref={outputRef} />
          <div className="fp-term-cursor-line"><span className="fp-prompt">$</span><span className="fp-cursor">&#9608;</span></div>
        </div>
      </div>
      {mode === "wake" && (
        <div className="fp-unlock" ref={unlockRef}>
          <div className="fp-unlock-status">[ SLEEP MODE ]</div>
          <label className="fp-unlock-label" htmlFor="foundation-wake-slider">SLIDE TO WAKE</label>
          <input
            id="foundation-wake-slider"
            ref={sliderRef}
            className="fp-unlock-slider"
            type="range"
            min="0"
            max="100"
            defaultValue="0"
            aria-label="Slide to wake The Foundation"
          />
          <div className="fp-unlock-hint">DRAG FULLY RIGHT TO INITIALIZE</div>
        </div>
      )}
      <button className="fp-skip" ref={skipRef} type="button" aria-label="Skip intro animation">SKIP [ESC]</button>
    </div>
  );
}
