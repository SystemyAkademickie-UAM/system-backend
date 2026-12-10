import type { BadgeTierEntity } from '../database/entities/badge-tier.entity';

/**
 * Lightweight badge tier summary embedded on badge read-models.
 */
export interface BadgeTierSummary {
  readonly id: number;
  readonly name: string;
  readonly color: string;
  readonly displayOrder: number;
}

/**
 * Maps a loaded `BadgeTierEntity` to its response summary, or `null` when missing.
 */
export function toBadgeTierSummary(tier?: BadgeTierEntity | null): BadgeTierSummary | null {
  if (!tier) {
    return null;
  }
  return {
    id: tier.id,
    name: tier.name,
    color: tier.color,
    displayOrder: tier.displayOrder,
  };
}
