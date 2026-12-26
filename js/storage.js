const STORAGE_KEY = "chrono_forge_save_v1";
export const SAVE_VERSION = 1;

export function createDefaultSave() {
  return {
    version: SAVE_VERSION,
    updatedAt: new Date().toISOString(),
    etherShards: 0,
    unlockedSector: 1,
    clearedSectors: [],
    upgrades: {
      ether_yield: 0,
      heat_vent: 0,
      resonance_dynamo: 0,
      fracture_ward: 0
    },
    claimedChallenges: [],
    stats: {
      gamesPlayed: 0,
      victories: 0,
      bestScore: 0,
      bestCombo: 1.0,
      totalStabilized: 0,
      totalPulses: 0
    },
    settings: {
      sfx: true,
      music: true,
      volume: 70,
      particles: true,
      colorblind: true
    }
  };
}

export function sanitizeSaveData(raw) {
  const base = createDefaultSave();
  if (!raw || typeof raw !== "object") {
    return base;
  }

  const cleanNumber = (val, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };

  const mergedUpgrades = { ...base.upgrades };
  if (raw.upgrades && typeof raw.upgrades === "object") {
    for (const key of Object.keys(base.upgrades)) {
      mergedUpgrades[key] = Math.floor(cleanNumber(raw.upgrades[key], 0, 0, 5));
    }
  }

  const mergedStats = {
    gamesPlayed: Math.floor(cleanNumber(raw.stats?.gamesPlayed, 0, 0)),
    victories: Math.floor(cleanNumber(raw.stats?.victories, 0, 0)),
    bestScore: Math.floor(cleanNumber(raw.stats?.bestScore, 0, 0)),
    bestCombo: Number(cleanNumber(raw.stats?.bestCombo, 1, 1, 99).toFixed(1)),
    totalStabilized: Math.floor(cleanNumber(raw.stats?.totalStabilized, 0, 0)),
    totalPulses: Math.floor(cleanNumber(raw.stats?.totalPulses, 0, 0))
  };

  const mergedSettings = {
    sfx: typeof raw.settings?.sfx === "boolean" ? raw.settings.sfx : base.settings.sfx,
    music: typeof raw.settings?.music === "boolean" ? raw.settings.music : base.settings.music,
    volume: Math.floor(cleanNumber(raw.settings?.volume, 70, 0, 100)),
    particles: typeof raw.settings?.particles === "boolean" ? raw.settings.particles : base.settings.particles,
    colorblind: typeof raw.settings?.colorblind === "boolean" ? raw.settings.colorblind : base.settings.colorblind
  };

  const clearedSectors = Array.isArray(raw.clearedSectors)
    ? [...new Set(raw.clearedSectors.map((n) => Math.floor(cleanNumber(n, 0, 1, 4))).filter(Boolean))]
    : [];

  const claimedChallenges = Array.isArray(raw.claimedChallenges)
    ? raw.claimedChallenges.filter((id) => typeof id === "string")
    : [];

  return {
    version: SAVE_VERSION,
    updatedAt: new Date().toISOString(),
    etherShards: Math.floor(cleanNumber(raw.etherShards, 0, 0)),
    unlockedSector: Math.floor(cleanNumber(raw.unlockedSector, 1, 1, 4)),
    clearedSectors,
    upgrades: mergedUpgrades,
    claimedChallenges,
    stats: mergedStats,
    settings: mergedSettings
  };
}

export function loadSave() {
  try {
    const rawStr = window.localStorage.getItem(STORAGE_KEY);
    if (!rawStr) return createDefaultSave();
    const parsed = JSON.parse(rawStr);
    return sanitizeSaveData(parsed);
  } catch (err) {
    console.warn("Sauvegarde absente ou corrompue, réinitialisation sécurisée :", err);
    return createDefaultSave();
  }
}

export function writeSave(data) {
  try {
    const sanitized = sanitizeSaveData(data);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    return { ok: true, data: sanitized };
  } catch (err) {
    console.error("Erreur d'écriture LocalStorage :", err);
    return { ok: false, error: err.message };
  }
}

export function resetSave() {
  const fresh = createDefaultSave();
  writeSave(fresh);
  return fresh;
}
