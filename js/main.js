import { loadSave, writeSave, resetSave, sanitizeSaveData } from "./storage.js";
import { SoundEngine } from "./audio.js";
import { getUpgradeCost, evaluateChallenges, getRankLabel } from "./progression.js";
import { bindControls } from "./controls.js";
import { ChronoForgeGame } from "./game.js";
import { drawAmbientBackground } from "./renderer.js";

const FALLBACK_DATA = {
  modes: [
    {
      id: "campaign",
      name: "Secteurs Temporels",
      badge: "Progression",
      description: "Stabilisez les vagues de Fragments pour sceller la Fracture du Secteur actif."
    },
    {
      id: "rush",
      name: "Contre-la-Montre (90s)",
      badge: "Sprint",
      description: "90 secondes d'afflux soutenu pour maximiser le score."
    },
    {
      id: "zenith",
      name: "Zénith Infini",
      badge: "Survie",
      description: "Escalade continue sans fin."
    }
  ],
  sectors: [
    { id: 1, name: "Secteur I • Aube Brisée", goalStabilized: 18, spawnInterval: 1.65, fragmentSpeed: 82, heatGain: 7.5, fractureGain: 12, rewardEther: 25 },
    { id: 2, name: "Secteur II • Éclipse de Cristal", goalStabilized: 28, spawnInterval: 1.38, fragmentSpeed: 102, heatGain: 9.5, fractureGain: 14, rewardEther: 45 },
    { id: 3, name: "Secteur III • Sablier Surchauffé", goalStabilized: 38, spawnInterval: 1.16, fragmentSpeed: 122, heatGain: 12.0, fractureGain: 16, rewardEther: 75 },
    { id: 4, name: "Secteur IV • Cœur du Zénith", goalStabilized: 50, spawnInterval: 0.98, fragmentSpeed: 142, heatGain: 14.0, fractureGain: 18, rewardEther: 120 }
  ],
  upgrades: [
    { id: "ether_yield", name: "Extracteur d'Éther", description: "Augmente les Éclats d'Éther gagnés.", baseCost: 20, costStep: 18, maxLevel: 5, perLevelLabel: "+15% Éther" },
    { id: "heat_vent", name: "Dissipateur Cryo-Solaire", description: "Réduit la chaleur générée.", baseCost: 25, costStep: 20, maxLevel: 5, perLevelLabel: "-10% Chaleur" },
    { id: "resonance_dynamo", name: "Dynamo de Résonance", description: "Accélère le gain de Résonance.", baseCost: 30, costStep: 22, maxLevel: 5, perLevelLabel: "+18% Résonance" },
    { id: "fracture_ward", name: "Bastion Chronologique", description: "Réduit les dégâts de Fracture.", baseCost: 35, costStep: 25, maxLevel: 5, perLevelLabel: "-12% Fracture" }
  ],
  challenges: [
    { id: "ch_stabilize_50", title: "Accorder 50 Fragments au total", target: 50, statKey: "totalStabilized", rewardEther: 30 },
    { id: "ch_combo_8", title: "Atteindre un multiplicateur x5.0", target: 5.0, statKey: "bestCombo", rewardEther: 35 },
    { id: "ch_pulses_10", title: "Déclencher 10 Impulsions Temporelles", target: 10, statKey: "totalPulses", rewardEther: 40 }
  ]
};

class AppController {
  constructor() {
    this.gameData = FALLBACK_DATA;
    this.save = loadSave();
    this.selectedMode = "campaign";
    this.selectedSectorId = this.save.unlockedSector || 1;
    this.sound = new SoundEngine();

    this.applyAudioSettings();
    this.initAmbientLoop();

    const gameCanvas = document.getElementById("game-canvas");
    this.game = new ChronoForgeGame({
      canvas: gameCanvas,
      sound: this.sound,
      onHudUpdate: (hud) => this.renderHud(hud),
      onGameEnd: (result) => this.handleGameEnd(result)
    });

    this.bindUI();
    this.loadExternalGameData().finally(() => {
      this.refreshAllViews();
    });
  }

  async loadExternalGameData() {
    try {
      const resp = await fetch("./data/game-data.json", { cache: "no-store" });
      if (!resp.ok) return;
      const json = await resp.json();
      if (json && Array.isArray(json.modes) && Array.isArray(json.sectors) && Array.isArray(json.upgrades)) {
        this.gameData = {
          modes: json.modes,
          sectors: json.sectors,
          upgrades: json.upgrades,
          challenges: Array.isArray(json.challenges) ? json.challenges : FALLBACK_DATA.challenges
        };
      }
    } catch {
      // Fonctionne avec FALLBACK_DATA si ouvert hors serveur HTTP
    }
  }

  applyAudioSettings() {
    const s = this.save.settings;
    this.sound.configure({
      sfx: s.sfx,
      music: s.music,
      volume: (s.volume ?? 70) / 100
    });
  }

  initAmbientLoop() {
    const ambientCanvas = document.getElementById("ambient-canvas");
    const step = (now) => {
      drawAmbientBackground(ambientCanvas, now / 1000);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  showScreen(screenId) {
    document.querySelectorAll(".screen").forEach((el) => {
      el.classList.toggle("screen--active", el.id === screenId);
    });
    this.refreshAllViews();
  }

  showModal(modalId) {
    document.getElementById(modalId)?.classList.remove("hidden");
  }

  hideModal(modalId) {
    document.getElementById(modalId)?.classList.add("hidden");
  }

  confirmAction(title, message, onYes) {
    document.getElementById("confirm-title").textContent = title;
    document.getElementById("confirm-message").textContent = message;
    this.pendingConfirmYes = onYes;
    this.showModal("modal-confirm");
  }

  startCurrentSelection() {
    this.sound.ensureContext();
    if (this.save.settings.music) {
      this.sound.startMusic();
    }

    const sectorDef =
      this.gameData.sectors.find((s) => s.id === this.selectedSectorId) ||
      this.gameData.sectors[0];

    document.getElementById("hud-sector-label").textContent =
      this.selectedMode === "campaign"
        ? sectorDef.name
        : this.gameData.modes.find((m) => m.id === this.selectedMode)?.name || "Session";

    this.hideModal("modal-pause");
    this.hideModal("modal-gameover");
    this.showScreen("screen-game");

    this.game.start({
      modeId: this.selectedMode,
      sectorDef,
      upgrades: this.save.upgrades,
      settings: this.save.settings
    });
  }

  handleGameEnd(result) {
    this.save.stats.gamesPlayed += 1;
    if (result.victory) {
      this.save.stats.victories += 1;
    }
    this.save.stats.bestScore = Math.max(this.save.stats.bestScore, result.score);
    this.save.stats.bestCombo = Number(Math.max(this.save.stats.bestCombo, result.maxCombo).toFixed(1));
    this.save.stats.totalStabilized += result.stabilizedCount;
    this.save.stats.totalPulses += result.pulsesUsed;
    this.save.etherShards += result.etherEarned;

    let unlockedSectorMsg = "";
    if (result.victory && result.modeId === "campaign") {
      if (!this.save.clearedSectors.includes(result.sectorId)) {
        this.save.clearedSectors.push(result.sectorId);
      }
      const nextSectorId = result.sectorId + 1;
      const hasNext = this.gameData.sectors.some((s) => s.id === nextSectorId);
      if (hasNext && this.save.unlockedSector < nextSectorId) {
        this.save.unlockedSector = nextSectorId;
        this.selectedSectorId = nextSectorId;
        unlockedSectorMsg = `Nouveau secteur débloqué : Secteur ${nextSectorId} ! `;
      }
    }

    const chResult = evaluateChallenges(this.save, this.gameData.challenges);
    writeSave(this.save);

    document.getElementById("gameover-badge").textContent = result.victory ? "VICTOIRE" : "RUPTURE";
    document.getElementById("gameover-title").textContent = result.victory
      ? "Chronologie Stabilisée"
      : "L'Atelier a Cédé";
    document.getElementById("gameover-reason").textContent = result.reason;
    document.getElementById("end-score").textContent = String(result.score);
    document.getElementById("end-ether").textContent = `+${result.etherEarned + chResult.bonusEther}`;
    document.getElementById("end-stabilized").textContent = String(result.stabilizedCount);
    document.getElementById("end-max-combo").textContent = `x${result.maxCombo.toFixed(1)}`;

    const unlocksEl = document.getElementById("end-new-unlocks");
    const challengeNames = chResult.newlyClaimed.map((c) => `${c.title} (+${c.rewardEther}✦)`).join(", ");
    const combinedNotice = `${unlockedSectorMsg}${challengeNames ? `Défi accompli : ${challengeNames}` : ""}`.trim();

    if (combinedNotice) {
      unlocksEl.textContent = combinedNotice;
      unlocksEl.classList.remove("hidden");
    } else {
      unlocksEl.classList.add("hidden");
    }

    this.refreshAllViews();
    this.showModal("modal-gameover");
  }

  renderHud(hud) {
    document.getElementById("hud-score").textContent = String(hud.score);
    document.getElementById("hud-combo").textContent = `x${Number(hud.combo).toFixed(1)}`;
    document.getElementById("hud-ether").textContent = String(hud.etherEarned);

    const subEl = document.getElementById("hud-timer-or-wave");
    if (hud.modeId === "rush") {
      subEl.textContent = `Temps restant : ${hud.timeLeft}s`;
    } else if (hud.modeId === "zenith") {
      subEl.textContent = `Fragments : ${hud.stabilizedCount} (Infini)`;
    } else {
      subEl.textContent = `Objectif : ${hud.stabilizedCount} / ${hud.goalStabilized}`;
    }

    document.getElementById("gauge-fracture-pct").textContent = `${hud.fracture}%`;
    document.getElementById("gauge-fracture-fill").style.width = `${hud.fracture}%`;

    document.getElementById("gauge-heat-pct").textContent = `${hud.heat}%`;
    document.getElementById("gauge-heat-fill").style.width = `${hud.heat}%`;

    document.getElementById("gauge-resonance-pct").textContent = `${hud.resonance}%`;
    document.getElementById("gauge-resonance-fill").style.width = `${hud.resonance}%`;

    const pulseBtn = document.getElementById("btn-pulse");
    pulseBtn.disabled = hud.resonance < 100;

    document.querySelectorAll(".freq-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.freq === hud.activeFreq);
    });

    const bannerEl = document.getElementById("hud-event-banner");
    if (hud.activeEvent) {
      bannerEl.textContent = `${hud.activeEvent.label} (${Math.ceil(hud.activeEvent.remaining)}s)`;
      bannerEl.classList.remove("hidden");
    } else {
      bannerEl.classList.add("hidden");
    }
  }

  refreshAllViews() {
    document.getElementById("menu-ether-shards").textContent = String(this.save.etherShards);
    document.getElementById("menu-best-score").textContent = String(this.save.stats.bestScore);
    document.getElementById("menu-sectors-cleared").textContent = `${this.save.clearedSectors.length} / ${this.gameData.sectors.length}`;
    document.getElementById("menu-rank-badge").textContent = getRankLabel(this.save);
    document.getElementById("modes-ether-count").textContent = String(this.save.etherShards);
    document.getElementById("upgrades-ether-count").textContent = String(this.save.etherShards);

    // Défis
    const chList = document.getElementById("menu-challenges-list");
    chList.innerHTML = "";
    for (const ch of this.gameData.challenges) {
      const done = this.save.claimedChallenges.includes(ch.id);
      const val = this.save.stats[ch.statKey] ?? 0;
      const li = document.createElement("li");
      li.className = `challenge-item ${done ? "challenge-item--done" : ""}`;
      li.innerHTML = `
        <span>${ch.title}</span>
        <strong>${done ? "✓ Réclamé" : `${Math.min(ch.target, val)} / ${ch.target} (+${ch.rewardEther}✦)`}</strong>
      `;
      chList.appendChild(li);
    }

    // Modes
    const modesEl = document.getElementById("modes-container");
    modesEl.innerHTML = "";
    for (const m of this.gameData.modes) {
      const card = document.createElement("article");
      card.className = `selectable-card ${this.selectedMode === m.id ? "selectable-card--selected" : ""}`;
      card.innerHTML = `
        <div>
          <div class="selectable-card__top">
            <h4>${m.name}</h4>
            <span class="pill pill--cyan">${m.badge}</span>
          </div>
          <p>${m.description}</p>
        </div>
        <button class="btn btn--secondary" type="button">${this.selectedMode === m.id ? "Sélectionné" : "Choisir ce mode"}</button>
      `;
      card.querySelector("button").addEventListener("click", () => {
        this.selectedMode = m.id;
        this.refreshAllViews();
      });
      modesEl.appendChild(card);
    }

    // Secteurs
    const sectorsEl = document.getElementById("sectors-container");
    sectorsEl.innerHTML = "";
    for (const sec of this.gameData.sectors) {
      const unlocked = sec.id <= this.save.unlockedSector;
      const cleared = this.save.clearedSectors.includes(sec.id);
      const selected = this.selectedSectorId === sec.id;
      const card = document.createElement("article");
      card.className = `selectable-card ${selected ? "selectable-card--selected" : ""}`;
      card.innerHTML = `
        <div>
          <div class="selectable-card__top">
            <h4>${sec.name}</h4>
            <span class="pill ${cleared ? "pill--gold" : "pill--cyan"}">${cleared ? "Scellé" : unlocked ? "Ouvert" : "Verrouillé"}</span>
          </div>
          <p>Objectif : ${sec.goalStabilized} accords • Récompense : +${sec.rewardEther} Éclats</p>
        </div>
        <button class="btn ${selected ? "btn--primary" : "btn--secondary"}" ${!unlocked ? "disabled" : ""} type="button">
          ${!unlocked ? "Secteur verrouillé" : selected ? "Secteur actif" : "Sélectionner"}
        </button>
      `;
      const btn = card.querySelector("button");
      if (unlocked) {
        btn.addEventListener("click", () => {
          this.selectedSectorId = sec.id;
          this.selectedMode = "campaign";
          this.refreshAllViews();
        });
      }
      sectorsEl.appendChild(card);
    }

    // Améliorations
    const upgGrid = document.getElementById("upgrades-grid");
    upgGrid.innerHTML = "";
    for (const upg of this.gameData.upgrades) {
      const lv = this.save.upgrades[upg.id] || 0;
      const isMax = lv >= upg.maxLevel;
      const cost = getUpgradeCost(upg, lv);
      const canAfford = !isMax && this.save.etherShards >= cost;

      const card = document.createElement("article");
      card.className = "upgrade-card";
      card.innerHTML = `
        <div>
          <div class="selectable-card__top">
            <h4>${upg.name}</h4>
            <span class="pill pill--gold">Niv. ${lv}/${upg.maxLevel}</span>
          </div>
          <p>${upg.description}</p>
        </div>
        <div>
          <div class="upgrade-meta">
            <span>${upg.perLevelLabel} / niv.</span>
            <span>${isMax ? "MAX" : `Coût : ${cost} ✦`}</span>
          </div>
          <button class="btn btn--primary" style="width:100%;margin-top:10px" ${!canAfford ? "disabled" : ""} type="button">
            ${isMax ? "Niveau Maximal" : canAfford ? "Améliorer" : "Éclats insuffisants"}
          </button>
        </div>
      `;
      const btn = card.querySelector("button");
      if (canAfford) {
        btn.addEventListener("click", () => {
          this.save.etherShards -= cost;
          this.save.upgrades[upg.id] = lv + 1;
          writeSave(this.save);
          this.sound.playAccord(lv + 2);
          this.refreshAllViews();
        });
      }
      upgGrid.appendChild(card);
    }

    // Statistiques
    const statsGrid = document.getElementById("stats-grid");
    const st = this.save.stats;
    const entries = [
      ["Parties jouées", st.gamesPlayed],
      ["Victoires", st.victories],
      ["Meilleur score", st.bestScore],
      ["Combo maximal", `x${st.bestCombo.toFixed(1)}`],
      ["Fragments accordés", st.totalStabilized],
      ["Impulsions lancées", st.totalPulses]
    ];
    statsGrid.innerHTML = entries
      .map(
        ([label, val]) => `
        <div class="stat-box">
          <span class="stat-box__value">${val}</span>
          <span class="stat-box__label">${label}</span>
        </div>
      `
      )
      .join("");

    // Paramètres
    document.getElementById("setting-sfx").checked = Boolean(this.save.settings.sfx);
    document.getElementById("setting-music").checked = Boolean(this.save.settings.music);
    document.getElementById("setting-volume").value = String(this.save.settings.volume ?? 70);
    document.getElementById("setting-volume-val").textContent = String(this.save.settings.volume ?? 70);
    document.getElementById("setting-particles").checked = Boolean(this.save.settings.particles);
    document.getElementById("setting-colorblind").checked = Boolean(this.save.settings.colorblind);
  }

  bindUI() {
    document.querySelectorAll(".btn--back").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.showScreen(btn.dataset.target);
      });
    });

    document.getElementById("btn-play").addEventListener("click", () => this.startCurrentSelection());
    document.getElementById("btn-modes").addEventListener("click", () => this.showScreen("screen-modes"));
    document.getElementById("btn-upgrades").addEventListener("click", () => this.showScreen("screen-upgrades"));
    document.getElementById("btn-howto").addEventListener("click", () => this.showScreen("screen-howto"));
    document.getElementById("btn-stats").addEventListener("click", () => this.showScreen("screen-stats"));
    document.getElementById("btn-settings").addEventListener("click", () => this.showScreen("screen-settings"));

    // Contrôles de jeu
    document.querySelectorAll(".freq-btn").forEach((btn) => {
      btn.addEventListener("click", () => this.game.setFrequency(btn.dataset.freq));
    });
    document.getElementById("btn-purge-heat").addEventListener("click", () => this.game.purgeHeat());
    document.getElementById("btn-pulse").addEventListener("click", () => this.game.triggerPulse());

    document.getElementById("btn-hud-audio").addEventListener("click", () => {
      const on = this.sound.toggleMuteAll();
      this.save.settings.sfx = on;
      this.save.settings.music = on;
      writeSave(this.save);
      this.refreshAllViews();
    });

    document.getElementById("btn-hud-pause").addEventListener("click", () => {
      if (!this.game.running) return;
      this.game.setPaused(true);
      this.showModal("modal-pause");
    });

    document.getElementById("btn-resume").addEventListener("click", () => {
      this.hideModal("modal-pause");
      this.game.setPaused(false);
    });

    document.getElementById("btn-restart-pause").addEventListener("click", () => {
      this.hideModal("modal-pause");
      this.startCurrentSelection();
    });

    document.getElementById("btn-quit-menu").addEventListener("click", () => {
      this.hideModal("modal-pause");
      this.game.stop();
      this.showScreen("screen-menu");
    });

    // Game over modale
    document.getElementById("btn-play-again").addEventListener("click", () => {
      this.hideModal("modal-gameover");
      this.startCurrentSelection();
    });

    document.getElementById("btn-go-upgrades").addEventListener("click", () => {
      this.hideModal("modal-gameover");
      this.showScreen("screen-upgrades");
    });

    document.getElementById("btn-gameover-menu").addEventListener("click", () => {
      this.hideModal("modal-gameover");
      this.showScreen("screen-menu");
    });

    // Confirmation modale
    document.getElementById("btn-confirm-no").addEventListener("click", () => {
      this.hideModal("modal-confirm");
      this.pendingConfirmYes = null;
    });

    document.getElementById("btn-confirm-yes").addEventListener("click", () => {
      this.hideModal("modal-confirm");
      const fn = this.pendingConfirmYes;
      this.pendingConfirmYes = null;
      if (typeof fn === "function") fn();
    });

    // Paramètres
    const syncSettings = () => {
      this.save.settings.sfx = document.getElementById("setting-sfx").checked;
      this.save.settings.music = document.getElementById("setting-music").checked;
      this.save.settings.volume = Number(document.getElementById("setting-volume").value);
      this.save.settings.particles = document.getElementById("setting-particles").checked;
      this.save.settings.colorblind = document.getElementById("setting-colorblind").checked;
      document.getElementById("setting-volume-val").textContent = String(this.save.settings.volume);
      writeSave(this.save);
      this.applyAudioSettings();
    };

    ["setting-sfx", "setting-music", "setting-volume", "setting-particles", "setting-colorblind"].forEach((id) => {
      document.getElementById(id).addEventListener("change", syncSettings);
      document.getElementById(id).addEventListener("input", syncSettings);
    });

    // Sauvegarde Export / Import / Reset
    const statusMsg = document.getElementById("save-status-msg");
    const ioArea = document.getElementById("save-json-io");

    document.getElementById("btn-export-save").addEventListener("click", () => {
      const jsonStr = JSON.stringify(this.save, null, 2);
      ioArea.value = jsonStr;
      statusMsg.textContent = "Sauvegarde exportée dans la zone ci-dessous.";
    });

    const importJsonString = (str) => {
      try {
        const parsed = JSON.parse(str);
        const sanitized = sanitizeSaveData(parsed);
        this.save = sanitized;
        this.selectedSectorId = Math.min(this.selectedSectorId, this.save.unlockedSector || 1);
        writeSave(this.save);
        this.applyAudioSettings();
        this.refreshAllViews();
        statusMsg.textContent = "Sauvegarde JSON importée et validée avec succès.";
      } catch {
        statusMsg.textContent = "JSON invalide : import annulé pour protéger vos données.";
      }
    };

    document.getElementById("btn-apply-json-text").addEventListener("click", () => {
      importJsonString(ioArea.value);
    });

    const fileInput = document.getElementById("input-import-file");
    document.getElementById("btn-import-save").addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => importJsonString(String(reader.result || ""));
      reader.readAsText(file);
      fileInput.value = "";
    });

    document.getElementById("btn-reset-save").addEventListener("click", () => {
      this.confirmAction(
        "Réinitialiser la progression ?",
        "Toutes vos statistiques, améliorations, secteurs débloqués et Éclats d'Éther seront effacés.",
        () => {
          this.save = resetSave();
          this.selectedSectorId = 1;
          this.selectedMode = "campaign";
          this.applyAudioSettings();
          this.refreshAllViews();
          statusMsg.textContent = "Progression réinitialisée.";
        }
      );
    });

    // Redimensionnement responsive
    window.addEventListener("resize", () => {
      if (this.game.running) {
        this.game.renderer.resize();
      }
    });

    // Clavier global
    bindControls({
      onSelectFreq: (f) => {
        if (this.game.running && !this.game.paused) this.game.setFrequency(f);
      },
      onPurge: () => {
        if (this.game.running && !this.game.paused) this.game.purgeHeat();
      },
      onPulse: () => {
        if (this.game.running && !this.game.paused) this.game.triggerPulse();
      },
      onPauseToggle: () => {
        if (!this.game.running) return;
        const pauseModal = document.getElementById("modal-pause");
        const isOpen = !pauseModal.classList.contains("hidden");
        if (isOpen) {
          this.hideModal("modal-pause");
          this.game.setPaused(false);
        } else {
          this.game.setPaused(true);
          this.showModal("modal-pause");
        }
      }
    });
  }
}

window.addEventListener("DOMContentLoaded", () => {
  new AppController();
});
