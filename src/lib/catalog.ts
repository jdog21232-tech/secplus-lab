import { labs } from '../data/labs';
import { pbqs } from '../data/pbqs';
import { projects } from '../data/projects';
import type { CatalogRef } from '../engines/progress';

/** Ids and domains of everything that counts towards progress. */
export const catalog: CatalogRef = {
  labs: labs.map((l) => ({ id: l.id, domain: l.domain })),
  pbqs: pbqs.map((p) => ({ id: p.id, domain: p.domain })),
  projects: projects.map((p) => ({ id: p.id, domain: p.domain })),
};
