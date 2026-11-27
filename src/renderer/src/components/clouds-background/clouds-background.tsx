import { useEffect, useRef } from "react";
import cloudsVideo from "../../assets/hydra-clouds-2.mp4";
import "./clouds-background.scss";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  hue: number;
  life: number;
  maxLife: number;
  spark: boolean;
}

export function CloudsBackground({
  active = false,
  overdrive = false,
}: {
  active?: boolean;
  overdrive?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ active, overdrive });
  const prevOverdrive = useRef(false);
  const shockwaveRef = useRef(0);

  stateRef.current = { active, overdrive };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = overdrive ? 2.35 : active ? 1.55 : 1;
  }, [active, overdrive]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = window.innerWidth || 660;
    let height = window.innerHeight || 660;
    let dpr = Math.min(2, window.devicePixelRatio || 1);

    const resize = () => {
      width = window.innerWidth || 660;
      height = window.innerHeight || 660;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const makeAmbient = (randomY = false): Particle => ({
      x: Math.random() * width,
      y: randomY ? Math.random() * height : height + 8,
      vx: (Math.random() - 0.5) * 0.24,
      vy: -(0.18 + Math.random() * 0.42),
      r: 0.9 + Math.random() * 1.9,
      alpha: 0.16 + Math.random() * 0.42,
      hue: 345 + Math.random() * 18,
      life: 0,
      maxLife: 0,
      spark: false,
    });

    const particles: Particle[] = Array.from({ length: 38 }, () => makeAmbient(true));
    const pointer = { tx: width * 0.5, ty: height * 0.48, x: width * 0.5, y: height * 0.48, inside: false };

    const onPointerMove = (event: PointerEvent) => {
      pointer.tx = event.clientX;
      pointer.ty = event.clientY;
      pointer.inside = true;
    };
    const onPointerLeave = () => {
      pointer.inside = false;
      pointer.tx = width * 0.5;
      pointer.ty = height * 0.48;
    };

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave);

    let raf = 0;
    const spawnOverdriveBurst = () => {
      shockwaveRef.current = 1;
      const originX = width * 0.5;
      const originY = 104;
      for (let i = 0; i < 48; i++) {
        const angle = (Math.PI * 2 * i) / 48 + (Math.random() - 0.5) * 0.24;
        const speed = 1.8 + Math.random() * 4.4;
        particles.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          r: 1.4 + Math.random() * 2.4,
          alpha: 0.78 + Math.random() * 0.22,
          hue: 344 + Math.random() * 22,
          life: 0,
          maxLife: 52 + Math.random() * 42,
          spark: true,
        });
      }
    };

    const tick = () => {
      const { active: isBusy, overdrive: isOverdrive } = stateRef.current;
      if (isOverdrive && !prevOverdrive.current) {
        spawnOverdriveBurst();
      }
      prevOverdrive.current = isOverdrive;

      pointer.x += (pointer.tx - pointer.x) * 0.08;
      pointer.y += (pointer.ty - pointer.y) * 0.08;

      ctx.clearRect(0, 0, width, height);

      // Soft cursor-reactive 2D crimson aurora glow.
      const glowRadius = isOverdrive ? 260 : isBusy ? 225 : 195;
      const glowAlpha = isOverdrive ? 0.24 : pointer.inside ? (isBusy ? 0.17 : 0.13) : 0.07;
      const aura = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, glowRadius);
      aura.addColorStop(0, `rgba(232, 68, 92, ${glowAlpha})`);
      aura.addColorStop(0.5, `rgba(164, 28, 48, ${glowAlpha * 0.42})`);
      aura.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, width, height);

      if (shockwaveRef.current > 0.01) {
        const radius = (1 - shockwaveRef.current) * 340 + 24;
        ctx.beginPath();
        ctx.arc(width * 0.5, 104, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 168, 182, ${shockwaveRef.current * 0.45})`;
        ctx.lineWidth = 2;
        ctx.stroke();
        shockwaveRef.current *= 0.94;
      }

      if (!reduceMotion) {
        const speedMul = isOverdrive ? 3.4 : isBusy ? 2.05 : 1;
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          if (p.spark) {
            p.x += p.vx;
            p.y += p.vy;
            p.vx *= 0.968;
            p.vy = p.vy * 0.968 + 0.025;
            p.life += 1;
            const ratio = Math.max(0, 1 - p.life / p.maxLife);
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r * (0.45 + 0.55 * ratio), 0, Math.PI * 2);
            ctx.fillStyle = `hsla(${p.hue}, 95%, 78%, ${p.alpha * ratio})`;
            ctx.fill();
            if (p.life >= p.maxLife) particles.splice(i, 1);
            continue;
          }

          if (pointer.inside) {
            const dx = p.x - pointer.x;
            const dy = p.y - pointer.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 4 && dist < 110) {
              const push = ((110 - dist) / 110) * 0.08;
              p.x += (dx / dist) * push;
              p.y += (dy / dist) * push;
            }
          }

          p.x += p.vx * speedMul;
          p.y += p.vy * speedMul;
          if (p.y < -12 || p.x < -12 || p.x > width + 12) {
            Object.assign(p, makeAmbient(false));
          }

          const pulse = isOverdrive ? 1.35 : isBusy ? 1.18 : 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = `hsla(${p.hue}, 88%, 74%, ${Math.min(0.85, p.alpha * pulse)})`;
          ctx.fill();
        }
      }

      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return (
    <div
      className={`hydra-clouds${active ? " hydra-clouds--active" : ""}${
        overdrive ? " hydra-clouds--overdrive" : ""
      }`}
      aria-hidden="true"
    >
      <video
        ref={videoRef}
        className="hydra-clouds__video"
        src={cloudsVideo}
        autoPlay
        loop
        muted
        playsInline
      />
      <div className="hydra-clouds__scrim" />
      <canvas ref={canvasRef} className="hydra-clouds__fx" />
    </div>
  );
}
