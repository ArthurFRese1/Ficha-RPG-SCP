/**
 * FUNDAÇÃO SCP — SISTEMA DE CAMPO
 * calculations.js — Fórmulas oficiais do Manual de Regras
 */

export const SKILLS_DEFINITION = [
  { index: 0,  id: 'anomalias',    name: 'Anomalias',    attr: 'MEN' },
  { index: 1,  id: 'atletismo',    name: 'Atletismo',    attr: 'ENE' },
  { index: 2,  id: 'atualidades',  name: 'Atualidades',  attr: 'MEN' },
  { index: 3,  id: 'ciencia',      name: 'Ciência',      attr: 'MEN' },
  { index: 4,  id: 'diplomacia',   name: 'Diplomacia',   attr: 'MEN' },
  { index: 5,  id: 'enganacao',    name: 'Enganação',    attr: 'MEN' },
  { index: 6,  id: 'fortitude',    name: 'Fortitude',    attr: 'FOR' },
  { index: 7,  id: 'furtividade',  name: 'Furtividade',  attr: 'ENE' },
  { index: 8,  id: 'intimidacao',  name: 'Intimidação',  attr: 'FOR' },
  { index: 9,  id: 'intuicao',     name: 'Intuição',     attr: 'MEN' },
  { index: 10, id: 'investigacao', name: 'Investigação', attr: 'MEN' },
  { index: 11, id: 'luta',         name: 'Luta',         attr: 'FOR' },
  { index: 12, id: 'medicina',     name: 'Medicina',     attr: 'MEN' },
  { index: 13, id: 'percepcao',    name: 'Percepção',    attr: 'ENE' },
  { index: 14, id: 'pontaria',     name: 'Pontaria',     attr: 'ENE' },
  { index: 15, id: 'profissao',    name: 'Profissão',    attr: 'MEN' },
  { index: 16, id: 'reflexos',     name: 'Reflexos',     attr: 'ENE' },
  { index: 17, id: 'tatica',       name: 'Tática',       attr: 'MEN' },
  { index: 18, id: 'tecnologia',   name: 'Tecnologia',   attr: 'MEN' },
  { index: 19, id: 'vontade',      name: 'Vontade',      attr: 'MEN' }
];

export const TRAINING_LEVELS = [
  { value: 0, label: 'Destreinado (+0)', cost: 0 },
  { value: 2, label: 'Treinado (+2) — 1 pt',  cost: 1 },
  { value: 4, label: 'Veterano (+4) — 2 pts', cost: 2 },
  { value: 6, label: 'Expert (+6) — 3 pts',   cost: 3 }
];

export function getTrainingRankName(trainingBonus) {
  const bonus = Number(trainingBonus) || 0;
  if (bonus >= 6) return 'Expert';
  if (bonus >= 4) return 'Veterano';
  if (bonus >= 2) return 'Treinado';
  return 'Destreinado';
}

export function getTrainingPointCost(trainingBonus) {
  const bonus = Number(trainingBonus) || 0;
  if (bonus >= 6) return 3; // Expert
  if (bonus >= 4) return 2; // Veterano
  if (bonus >= 2) return 1; // Treinado
  return 0;                 // Destreinado
}

export function calculateUsedSkillPoints(skillsMap = {}) {
  return Object.values(skillsMap || {}).reduce(
    (total, val) => total + getTrainingPointCost(val),
    0
  );
}

export function getInitialAttributePoints(category, level) {
  if (category === 'Classe-D') return 5;
  const lvl = Number(level);
  const map = { 1: 6, 2: 7, 3: 8, 4: 9 };
  return map[lvl] ?? 6;
}

export function getDefaultSkillLimit(category) {
  return category === 'Classe-D' ? 1 : 4;
}

export function calculateMaxPV(forVal) {
  return 10 + Math.max(0, Number(forVal) || 0);
}

export function calculateMaxSAN(category, forVal, menVal) {
  const f = Math.max(0, Number(forVal) || 0);
  const m = Math.max(0, Number(menVal) || 0);
  if (category === 'Classe-D') {
    return Math.floor(((f / 2) + m) / 2);
  }
  return Math.ceil(f / 2) + m;
}

export function calculateSkillTotal(skillDef, attributes, trainingBonus) {
  const attrScore = Number(attributes?.[skillDef.attr]) || 0;
  const trainScore = Number(trainingBonus) || 0;
  return attrScore + trainScore;
}

export function calculateDefenses(attributes) {
  const f = Number(attributes?.FOR) || 0;
  const e = Number(attributes?.ENE) || 0;
  return {
    defense: `1d20 + ${f}`,
    dodge: `1d20 + ${e}`,
    counter: '1d20 natural (dano ÷ 2)'
  };
}

export function getSanityRollInfo(category, level) {
  if (category === 'Classe-D') {
    return {
      formula: '2d20 (menor) -2',
      description: 'Classe-D: rola 2d20, considera o menor e aplica -2.'
    };
  }
  const lvl = Number(level);
  switch (lvl) {
    case 1:
      return { formula: '1d20', description: 'Funcionário Nível 1: rolagem padrão 1d20.' };
    case 2:
      return { formula: '2d20 (maior)', description: 'Funcionário Nível 2: rola 2d20 e mantém o maior.' };
    case 3:
      return { formula: '2d20 (maior) +1', description: 'Funcionário Nível 3: 2d20 (maior) com bônus +1.' };
    case 4:
      return { formula: '2d20 (maior) +2', description: 'Funcionário Nível 4: 2d20 (maior) com bônus +2.' };
    default:
      return { formula: '1d20', description: 'Rolagem padrão 1d20.' };
  }
}

export function calculateWeaponDamageFormula(weapon, forVal, isTrained) {
  const base = String(weapon.damage || '0').trim();
  const isMelee = weapon.type === 'Arma branca';
  const f = Number(forVal) || 0;
  const core = isMelee ? `${base} + ${f}` : base;
  return isTrained ? `(${core}) × 2` : core;
}