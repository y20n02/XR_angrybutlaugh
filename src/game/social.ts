type SocialRules = { socialMax: number; socialStareWin: number };

export function startingSocial(max: number) {
  return Math.round(max / 2);
}

// Round cumulative awards so all difficulty levels distribute exactly the same total.
export function replyReward(rules: SocialRules, rounds: number, index: number) {
  const total = Math.max(0, rules.socialMax - startingSocial(rules.socialMax)
    - rules.socialStareWin);
  return Math.round(total * (index + 1) / rounds) - Math.round(total * index / rounds);
}
