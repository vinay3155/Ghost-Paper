import { useEffect, useRef } from 'react';
import { useTheme } from '../themes/ThemeContext.tsx';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  amber: boolean;
  alpha: number;
}

export function AnimatedBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { themeMeta, animationsEnabled } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const count = Math.min(85, Math.max(40, Math.floor((width * height) / 22000)));
    const particles: Particle[] = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.35,
      vy: (Math.random() - 0.5) * 0.35,
      r: 1.1 + Math.random() * 1.8,
      amber: i % 5 === 0,
      alpha: 0.25 + Math.random() * 0.55,
    }));

    let t = 0;
    const draw = () => {
      t += 0.008;
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, themeMeta.bgGradient[0]);
      grad.addColorStop(1, themeMeta.bgGradient[1]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Subtle animated radial aurora
      const cx = width * (0.5 + 0.15 * Math.cos(t * 0.6));
      const cy = height * (0.25 + 0.1 * Math.sin(t * 0.5));
      const radial = ctx.createRadialGradient(cx, cy, 20, cx, cy, Math.max(width, height) * 0.55);
      radial.addColorStop(
        0,
        themeMeta.isLight ? 'rgba(2, 132, 199, 0.08)' : 'rgba(56, 189, 248, 0.09)'
      );
      radial.addColorStop(1, 'transparent');
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (animationsEnabled) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0) p.x = width;
          if (p.x > width) p.x = 0;
          if (p.y < 0) p.y = height;
          if (p.y > height) p.y = 0;
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.amber ? themeMeta.secondaryColor : themeMeta.particleColor;
        ctx.globalAlpha = themeMeta.isLight ? p.alpha * 0.45 : p.alpha;
        ctx.fill();

        // Connect nearby nodes (cryptographic mesh)
        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 125) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = themeMeta.particleColor;
            ctx.globalAlpha =
              (1 - dist / 125) * (themeMeta.isLight ? 0.12 : 0.18);
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;

      if (animationsEnabled) {
        animId = requestAnimationFrame(draw);
      }
    };

    draw();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
    };
  }, [themeMeta, animationsEnabled]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
      aria-hidden="true"
    />
  );
}
