import { ForgeRenderer, FREQUENCIES } from "./renderer.js";
import { getUpgradeMultipliers } from "./progression.js";

const FREQ_KEYS = ["dawn", "eclipse", "zenith"];

export class ChronoForgeGame {
  constructor({ canvas, sound, onHudUpdate, onGameEnd }) {
    this.canvas = canvas;
    this.sound = sound;
    this.onHudUpdate = onHudUpdate;
    this.onGameEnd = onGameEnd;
    this.renderer = new ForgeRenderer(canvas);

    this.rafId = null;
    this.lastTimestamp = 0;
    this.paused = false;
    this.running = false;
    this.hudSyncAccum = 0;

    this.state = this.createInitialState("campaign", {}, {}, {});
    this.bindPointerEvents();
  }

  createInitialState(modeId, sectorDef, upgrades, settings) {
    return {
      modeId,
      sectorDef,
      mults: getUpgradeMultipliers(upgrades),
      settings,
      activeFreq: "dawn",
      score: 0,
      combo: 1.0,
      maxCombo: 1.0,
      stabilizedCount: 0,
      pulsesUsed: 0,
      etherEarned: 0,
      fracture: 0,
      heat: 0,
      resonance: 0,
      elapsed: 0,
      timeLeft: modeId === "rush" ? 90 : 0,
      spawnTimer: 0.4,
      eventTimer: 14,
      activeEvent: null,
      pulseSlowTimer: 0,
      fragments: [],
      particles: [],
      waves: [],
      floatingTexts: [],
      nextFragId: 1
    };
  }

  start({ modeId, sectorDef, upgrades, settings }) {
    this.stop();
    this.state = this.createInitialState(modeId, sectorDef, upgrades, settings);
    this.renderer.resize();
    this.paused = false;
    this.running = true;
    this.lastTimestamp = performance.now();
    this.syncHud();
    this.loop(this.lastTimestamp);
  }

  stop() {
    this.running = false;
    this.paused = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setPaused(paused) {
    if (!this.running) return;
    this.paused = Boolean(paused);
    if (!this.paused) {
      this.lastTimestamp = performance.now();
      this.loop(this.lastTimestamp);
    }
  }

  setFrequency(freqKey) {
    if (!FREQUENCIES[freqKey]) return;
    if (this.state.activeFreq !== freqKey) {
      this.state.activeFreq = freqKey;
      this.sound.playFreqSwitch(freqKey);
      this.syncHud();
    }
  }

  purgeHeat() {
    if (!this.running || this.paused) return;
    if (this.state.heat < 5) return;
    const drop = 26 * (1 + (1 - this.state.mults.heatMultiplier));
    this.state.heat = Math.max(0, this.state.heat - drop);
    this.state.score = Math.max(0, this.state.score - 15);
    this.sound.playPurge();
    this.spawnFloatingText(this.renderer.width * 0.5, this.renderer.height * 0.78, "PURGE -CHALEUR", "#38e8ff");
    this.syncHud();
  }

  triggerPulse() {
    if (!this.running || this.paused) return;
    if (this.state.resonance < 100) return;

    this.state.resonance = 0;
    this.state.pulsesUsed += 1;
    this.state.pulseSlowTimer = 4.5;
    this.state.heat = Math.max(0, this.state.heat - 22);
    this.state.fracture = Math.max(0, this.state.fracture - 10);

    const core = this.renderer.getCoreCenter();
    this.state.waves.push({
      x: core.x,
      y: core.y,
      radius: core.radius,
      color: "#eab949",
      alpha: 0.9
    });

    this.sound.playPulse();
    this.spawnFloatingText(core.x, core.y - core.radius - 16, "IMPULSION TEMPORELLE !", "#ffe08a");
    this.syncHud();
  }

  bindPointerEvents() {
    this.canvas.addEventListener("pointerdown", (e) => {
      if (!this.running || this.paused) return;
      const rect = this.canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      this.handleCanvasTap(px, py);
    });
  }

  handleCanvasTap(px, py) {
    // Cherche le fragment cliqué le plus proche
    let hitIndex = -1;
    let bestDist = Infinity;

    for (let i = 0; i < this.state.fragments.length; i++) {
      const f = this.state.fragments[i];
      const d = Math.hypot(px - f.x, py - f.y);
      const hitRadius = Math.max(f.radius + 14, 28);
      if (d <= hitRadius && d < bestDist) {
        bestDist = d;
        hitIndex = i;
      }
    }

    if (hitIndex === -1) return;
    const frag = this.state.fragments[hitIndex];
    this.state.fragments.splice(hitIndex, 1);

    if (frag.freq === this.state.activeFreq) {
      // Accord réussi !
      this.state.stabilizedCount += 1;
      this.state.combo = Number(Math.min(9.9, this.state.combo + 0.2).toFixed(1));
      this.state.maxCombo = Math.max(this.state.maxCombo, this.state.combo);

      const eventBonus = this.state.activeEvent?.id === "ether_surge" ? 1.5 : 1;
      const pts = Math.round(100 * this.state.combo * eventBonus);
      this.state.score += pts;

      const gainedEther = Math.max(1, Math.round((2 + this.state.combo * 0.4) * this.state.mults.etherMultiplier * eventBonus));
      this.state.etherEarned += gainedEther;

      this.state.resonance = Math.min(100, this.state.resonance + 22 * this.state.mults.resonanceMultiplier);
      this.state.heat = Math.min(100, this.state.heat + 3.2 * this.state.mults.heatMultiplier);

      const color = FREQUENCIES[frag.freq]?.color || "#38e8ff";
      this.spawnBurst(frag.x, frag.y, color, 12);
      this.spawnFloatingText(frag.x, frag.y - 10, `+${pts} • +${gainedEther}✦`, color);
      this.sound.playAccord(this.state.combo);
      this.checkVictoryCondition();
    } else {
      // Désaccord : perte de combo, hausse de chaleur et fracture légère
      this.state.combo = 1.0;
      this.state.heat = Math.min(100, this.state.heat + 7 * this.state.mults.heatMultiplier);
      this.state.fracture = Math.min(100, this.state.fracture + 5 * this.state.mults.fractureMultiplier);
      this.spawnBurst(frag.x, frag.y, "#ff4766", 8);
      this.spawnFloatingText(frag.x, frag.y - 10, "DÉSACCORD !", "#ff8ea1");
      this.sound.playMismatch();
      this.checkFailureCondition();
    }

    this.syncHud();
  }

  spawnFragment() {
    const w = this.renderer.width;
    const h = this.renderer.height;
    const edge = Math.floor(Math.random() * 4);
    let sx = 0;
    let sy = 0;

    if (edge === 0) {
      sx = Math.random() * w;
      sy = -18;
    } else if (edge === 1) {
      sx = w + 18;
      sy = Math.random() * h;
    } else if (edge === 2) {
      sx = Math.random() * w;
      sy = h + 18;
    } else {
      sx = -18;
      sy = Math.random() * h;
    }

    const freq = FREQ_KEYS[Math.floor(Math.random() * FREQ_KEYS.length)];
    const speedScale = 1 + Math.min(0.65, this.state.elapsed * 0.008);
    const speed = (this.state.sectorDef.fragmentSpeed || 90) * speedScale;

    this.state.fragments.push({
      id: this.state.nextFragId++,
      x: sx,
      y: sy,
      spawnX: sx,
      spawnY: sy,
      freq,
      speed,
      radius: 17
    });
  }

  spawnBurst(x, y, color, count = 10) {
    if (this.state.settings.particles === false) return;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 40 + Math.random() * 90;
      this.state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: 2.5 + Math.random() * 2.5,
        color,
        life: 1
      });
    }
  }

  spawnFloatingText(x, y, text, color) {
    this.state.floatingTexts.push({
      x,
      y,
      vy: -36,
      text,
      color,
      life: 1.15
    });
  }

  updateEventCycle(dt) {
    this.state.eventTimer -= dt;
    if (this.state.activeEvent) {
      this.state.activeEvent.remaining -= dt;
      if (this.state.activeEvent.remaining <= 0) {
        this.state.activeEvent = null;
        this.state.eventTimer = 15;
      }
    } else if (this.state.eventTimer <= 0) {
      const events = [
        { id: "ether_surge", label: "⚡ Afflux d'Éther : Récompenses x1.5 pendant 8s", duration: 8 },
        { id: "time_squall", label: "🌀 Bourrasque Temporelle : Flux accéléré pendant 7s", duration: 7 }
      ];
      const chosen = events[Math.floor(Math.random() * events.length)];
      this.state.activeEvent = { ...chosen, remaining: chosen.duration };
    }
  }

  update(dt) {
    this.state.elapsed += dt;
    this.updateEventCycle(dt);

    if (this.state.modeId === "rush") {
      this.state.timeLeft = Math.max(0, this.state.timeLeft - dt);
      if (this.state.timeLeft <= 0) {
        this.finishGame(true, "Temps imparti écoulé — belle récolte temporelle !");
        return;
      }
    }

    if (this.state.pulseSlowTimer > 0) {
      this.state.pulseSlowTimer = Math.max(0, this.state.pulseSlowTimer - dt);
    }

    const slowFactor = this.state.pulseSlowTimer > 0 ? 0.45 : 1.0;
    const squallFactor = this.state.activeEvent?.id === "time_squall" ? 1.32 : 1.0;

    // Apparition de fragments
    const baseInterval = this.state.sectorDef.spawnInterval || 1.5;
    const effectiveInterval = Math.max(0.55, baseInterval / squallFactor);
    this.state.spawnTimer -= dt;
    if (this.state.spawnTimer <= 0) {
      this.spawnFragment();
      this.state.spawnTimer = effectiveInterval;
    }

    // Déplacement vers le Noyau
    const core = this.renderer.getCoreCenter();
    for (let i = this.state.fragments.length - 1; i >= 0; i--) {
      const f = this.state.fragments[i];
      const dx = core.x - f.x;
      const dy = core.y - f.y;
      const dist = Math.hypot(dx, dy) || 1;
      const moveDist = f.speed * slowFactor * squallFactor * dt;

      if (dist <= core.radius + f.radius * 0.5) {
        this.state.fragments.splice(i, 1);
        this.state.combo = 1.0;
        const dmgFracture = (this.state.sectorDef.fractureGain || 14) * this.state.mults.fractureMultiplier;
        const dmgHeat = (this.state.sectorDef.heatGain || 9) * this.state.mults.heatMultiplier;

        this.state.fracture = Math.min(100, this.state.fracture + dmgFracture);
        this.state.heat = Math.min(100, this.state.heat + dmgHeat);
        this.spawnBurst(core.x, core.y, "#ff4766", 10);
        this.sound.playMismatch();
        if (this.checkFailureCondition()) return;
      } else {
        f.x += (dx / dist) * moveDist;
        f.y += (dy / dist) * moveDist;
      }
    }

    // Dissipation lente de la chaleur
    this.state.heat = Math.max(0, this.state.heat - 1.6 * dt);

    // Mise à jour ondes, particules et textes
    for (let i = this.state.waves.length - 1; i >= 0; i--) {
      const w = this.state.waves[i];
      w.radius += 260 * dt;
      w.alpha -= 1.5 * dt;
      if (w.alpha <= 0) this.state.waves.splice(i, 1);
    }

    for (let i = this.state.particles.length - 1; i >= 0; i--) {
      const p = this.state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= 1.8 * dt;
      if (p.life <= 0) this.state.particles.splice(i, 1);
    }

    for (let i = this.state.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.state.floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.life -= 1.1 * dt;
      if (ft.life <= 0) this.state.floatingTexts.splice(i, 1);
    }
  }

  checkVictoryCondition() {
    if (this.state.modeId !== "campaign") return false;
    const goal = this.state.sectorDef.goalStabilized || 20;
    if (this.state.stabilizedCount >= goal) {
      const bonus = Math.round((this.state.sectorDef.rewardEther || 25) * this.state.mults.etherMultiplier);
      this.state.etherEarned += bonus;
      this.finishGame(true, `Secteur scellé ! +${bonus} Éclats de récompense de secteur.`);
      return true;
    }
    return false;
  }

  checkFailureCondition() {
    if (this.state.heat >= 100) {
      this.finishGame(false, "Le Brasier a atteint 100% de surchauffe critique.");
      return true;
    }
    if (this.state.fracture >= 100) {
      if (this.state.modeId === "zenith") {
        this.finishGame(true, "Fracture atteinte à 100% en mode Zénith Infini.");
      } else {
        this.finishGame(false, "La Fracture Temporelle a submergé le Noyau.");
      }
      return true;
    }
    return false;
  }

  finishGame(victory, reason) {
    this.stop();
    if (victory) {
      this.sound.playVictory();
    } else {
      this.sound.playDefeat();
    }
    this.onGameEnd({
      victory,
      reason,
      modeId: this.state.modeId,
      sectorId: this.state.sectorDef.id,
      score: this.state.score,
      maxCombo: this.state.maxCombo,
      stabilizedCount: this.state.stabilizedCount,
      pulsesUsed: this.state.pulsesUsed,
      etherEarned: this.state.etherEarned
    });
  }

  syncHud() {
    if (!this.onHudUpdate) return;
    this.onHudUpdate({
      score: this.state.score,
      combo: this.state.combo,
      etherEarned: this.state.etherEarned,
      fracture: Math.round(this.state.fracture),
      heat: Math.round(this.state.heat),
      resonance: Math.round(this.state.resonance),
      stabilizedCount: this.state.stabilizedCount,
      goalStabilized: this.state.sectorDef.goalStabilized || 20,
      modeId: this.state.modeId,
      timeLeft: Math.ceil(this.state.timeLeft),
      activeFreq: this.state.activeFreq,
      activeEvent: this.state.activeEvent
    });
  }

  loop(timestamp) {
    if (!this.running || this.paused) return;
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    this.update(dt);
    this.renderer.render(this.state, this.state.settings);

    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.08) {
      this.hudSyncAccum = 0;
      this.syncHud();
    }

    if (this.running && !this.paused) {
      this.rafId = requestAnimationFrame((t) => this.loop(t));
    }
  }
}
