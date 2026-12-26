import skillsSeed from './seeds/skills.json';
import occupationsSeed from './seeds/occupations.json';
import resourcesSeed from './seeds/resources.json';
import type { CatalogResource, OccupationTarget, TaxonomySkill } from './types';

export const SKILLS_TAXONOMY: TaxonomySkill[] = skillsSeed as TaxonomySkill[];
export const OCCUPATIONS_CATALOG: OccupationTarget[] = occupationsSeed as OccupationTarget[];
export const RESOURCES_CATALOG: CatalogResource[] = resourcesSeed as CatalogResource[];

const SKILL_BY_ID = new Map<string, TaxonomySkill>();
const ALIAS_TO_SKILL = new Map<string, TaxonomySkill>();

for (const skill of SKILLS_TAXONOMY) {
  SKILL_BY_ID.set(skill.id.toLowerCase(), skill);
  ALIAS_TO_SKILL.set(skill.id.toLowerCase(), skill);
  ALIAS_TO_SKILL.set(skill.name.toLowerCase(), skill);
  for (const alias of skill.aliases) {
    ALIAS_TO_SKILL.set(alias.toLowerCase(), skill);
  }
}

export function getSkillById(skillId: string): TaxonomySkill | undefined {
  return SKILL_BY_ID.get(skillId.toLowerCase());
}

/**
 * Resolves a raw skill string or alias to a canonical TaxonomySkill when present.
 */
export function resolveCanonicalSkill(rawNameOrId: string): TaxonomySkill | undefined {
  const cleaned = (rawNameOrId || '').trim().toLowerCase();
  if (!cleaned) return undefined;

  const exact = ALIAS_TO_SKILL.get(cleaned);
  if (exact) return exact;

  if (cleaned.length >= 4) {
    for (const [alias, skill] of ALIAS_TO_SKILL.entries()) {
      if (alias.length >= 4 && (cleaned.includes(alias) || alias.includes(cleaned))) {
        return skill;
      }
    }
  }

  return undefined;
}

export function getOccupationByIdOrTitle(idOrTitle: string): OccupationTarget | undefined {
  const norm = (idOrTitle || '').trim().toLowerCase();
  return OCCUPATIONS_CATALOG.find(
    (occ) => occ.id.toLowerCase() === norm || occ.title.toLowerCase() === norm
  );
}
