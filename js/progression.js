export function getUpgradeCost(upgradeDef, currentLevel) {
  return upgradeDef.baseCost + currentLevel * upgradeDef.costStep;
}

export function getUpgradeMultipliers(upgrades = {}) {
  const etherLv = upgrades.ether_yield || 0;
  const heatLv = upgrades.heat_vent || 0;
  const resLv = upgrades.resonance_dynamo || 0;
  const wardLv = upgrades.fracture_ward || 0;

  return {
    etherMultiplier: 1 + etherLv * 0.15,
    heatMultiplier: Math.max(0.45, 1 - heatLv * 0.1),
    resonanceMultiplier: 1 + resLv * 0.18,
    fractureMultiplier: Math.max(0.4, 1 - wardLv * 0.12)
  };
}

export function evaluateChallenges(saveData, challenges = []) {
  let bonusEther = 0;
  const newlyClaimed = [];

  for (const ch of challenges) {
    if (saveData.claimedChallenges.includes(ch.id)) continue;
    const currentVal = saveData.stats[ch.statKey] ?? 0;
    if (currentVal >= ch.target) {
      saveData.claimedChallenges.push(ch.id);
      saveData.etherShards += ch.rewardEther;
      bonusEther += ch.rewardEther;
      newlyClaimed.push(ch);
    }
  }

  return { bonusEther, newlyClaimed };
}

export function getRankLabel(saveData) {
  const cleared = saveData.clearedSectors?.length || 0;
  if (cleared >= 4) return "Maître du Zénith";
  if (cleared >= 2) return "Artisan Chronologique";
  if (saveData.stats.totalStabilized >= 25) return "Forgeron d'Éther";
  return "Apprenti d'Éther";
}
