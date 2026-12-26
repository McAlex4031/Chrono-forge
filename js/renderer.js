export const FREQUENCIES = {
  dawn: {
    id: "dawn",
    label: "AUBE",
    symbol: "◇",
    color: "#38e8ff"
  },
  eclipse: {
    id: "eclipse",
    label: "ÉCLIPSE",
    symbol: "◈",
    color: "#b77bff"
  },
  zenith: {
    id: "zenith",
    label: "ZÉNITH",
    symbol: "✦",
    color: "#eab949"
  }
};

export class ForgeRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.width = 800;
    this.height = 500;
    this.dpr = 1;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.floor(rect.width * this.dpr);
    this.canvas.height = Math.floor(rect.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  getCoreCenter() {
    return {
      x: this.width * 0.5,
      y: this.height * 0.5,
      radius: Math.max(28, Math.min(this.width, this.height) * 0.085)
    };
  }

  render(state, settings = {}) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const core = this.getCoreCenter();
    const activeFreq = FREQUENCIES[state.activeFreq] || FREQUENCIES.dawn;

    ctx.clearRect(0, 0, w, h);

    // Fond radial
    const bgGrad = ctx.createRadialGradient(core.x, core.y, 12, core.x, core.y, Math.max(w, h) * 0.72);
    bgGrad.addColorStop(0, "#14223d");
    bgGrad.addColorStop(0.55, "#0a1120");
    bgGrad.addColorStop(1, "#050811");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Anneaux d'atelier gravés
    ctx.save();
    ctx.strokeStyle = "rgba(234, 185, 73, 0.14)";
    ctx.lineWidth = 1;
    const maxR = Math.min(w, h) * 0.44;
    for (const factor of [0.35, 0.65, 0.95]) {
      ctx.beginPath();
      ctx.arc(core.x, core.y, maxR * factor, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Rails d'arrivée des Fragments
    for (const frag of state.fragments) {
      ctx.save();
      ctx.strokeStyle = "rgba(154, 168, 199, 0.16)";
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(frag.spawnX, frag.spawnY);
      ctx.lineTo(core.x, core.y);
      ctx.stroke();
      ctx.restore();
    }

    // Ondes d'impulsion / feedback
    for (const wave of state.waves) {
      ctx.save();
      ctx.strokeStyle = wave.color;
      ctx.globalAlpha = Math.max(0, wave.alpha);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Noyau Central (Fréquence active)
    ctx.save();
    ctx.translate(core.x, core.y);

    // Halo de la fréquence active
    const glow = ctx.createRadialGradient(0, 0, core.radius * 0.2, 0, 0, core.radius * 1.9);
    glow.addColorStop(0, activeFreq.color + "55");
    glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, core.radius * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Disque central
    ctx.fillStyle = "#0e182e";
    ctx.strokeStyle = activeFreq.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, core.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Symbole & nom de la fréquence active
    ctx.fillStyle = activeFreq.color;
    ctx.font = `700 ${Math.round(core.radius * 0.62)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(activeFreq.symbol, 0, -2);

    if (settings.colorblind !== false) {
      ctx.fillStyle = "#f3f6fc";
      ctx.font = "700 11px ui-monospace, monospace";
      ctx.fillText(activeFreq.label, 0, core.radius * 0.56);
    }
    ctx.restore();

    // Fragments Temporels
    for (const frag of state.fragments) {
      const fMeta = FREQUENCIES[frag.freq] || FREQUENCIES.dawn;
      const isMatched = frag.freq === state.activeFreq;

      ctx.save();
      ctx.translate(frag.x, frag.y);

      if (isMatched) {
        ctx.strokeStyle = fMeta.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, frag.radius + 6, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = "#0c1528";
      ctx.strokeStyle = fMeta.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, frag.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = fMeta.color;
      ctx.font = `700 ${Math.round(frag.radius * 0.9)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(fMeta.symbol, 0, 1);
      ctx.restore();
    }

    // Particules & textes flottants
    if (settings.particles !== false) {
      for (const p of state.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    for (const ft of state.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life);
      ctx.fillStyle = ft.color;
      ctx.font = "700 13px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }
}

export function drawAmbientBackground(canvas, timeSec) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const count = 28;
  for (let i = 0; i < count; i++) {
    const px = ((i * 197 + timeSec * (10 + (i % 5) * 3)) % (w + 40)) - 20;
    const py = ((i * 131 + Math.sin(timeSec * 0.6 + i) * 24 + h) % (h + 40)) - 20;
    const r = 1.2 + (i % 3) * 0.9;
    ctx.fillStyle = i % 3 === 0 ? "rgba(234, 185, 73, 0.22)" : "rgba(56, 232, 255, 0.16)";
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
}
