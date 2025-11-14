import { type Sighting, type InsertSighting } from "@shared/schema";
import { randomUUID } from "crypto";

function parseHerdSizeRange(herdSize: string): { min: number | null; max: number | null } {
  if (!herdSize) return { min: null, max: null };
  
  // Handle "10+" format
  if (herdSize.includes('+')) {
    const num = parseInt(herdSize.replace('+', ''));
    return { min: num, max: null }; // null max means unbounded
  }
  
  // Handle "6-10" range format
  if (herdSize.includes('-')) {
    const parts = herdSize.split('-').map(p => parseInt(p.trim()));
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      return { min: parts[0], max: parts[1] };
    }
  }
  
  // Handle single number "1"
  const num = parseInt(herdSize);
  if (!isNaN(num)) {
    return { min: num, max: num };
  }
  
  return { min: null, max: null };
}

export interface SightingFilters {
  startDate?: Date;
  endDate?: Date;
  sheepType?: string;
  minHerdSize?: number;
  maxHerdSize?: number;
  tags?: string[];
}

export interface IStorage {
  getSightings(filters?: SightingFilters): Promise<Sighting[]>;
  getSighting(id: string): Promise<Sighting | undefined>;
  createSighting(sighting: InsertSighting): Promise<Sighting>;
  updateSighting(id: string, sighting: Partial<InsertSighting>): Promise<Sighting | undefined>;
  deleteSighting(id: string): Promise<boolean>;
  getSightingByNostrEventId(eventId: string): Promise<Sighting | undefined>;
}


export class MemStorage implements IStorage {
  private sightings: Map<string, Sighting>;

  constructor() {
    this.sightings = new Map();
  }

  async getSightings(filters?: SightingFilters): Promise<Sighting[]> {
    let results = Array.from(this.sightings.values());

    if (filters) {
      // Date range filtering
      if (filters.startDate) {
        results = results.filter(s => new Date(s.timestamp) >= filters.startDate!);
      }
      if (filters.endDate) {
        results = results.filter(s => new Date(s.timestamp) <= filters.endDate!);
      }

      // Sheep type filtering
      if (filters.sheepType) {
        results = results.filter(s => s.sheepType === filters.sheepType);
      }

      // Herd size filtering (parse string values like "1", "2-5", "6-10", "10+")
      if (filters.minHerdSize !== undefined) {
        results = results.filter(s => {
          if (!s.herdSize) return false;
          const { min, max } = parseHerdSizeRange(s.herdSize);
          if (min === null) return false;
          // Include if the range overlaps with filter (max of sighting >= minHerdSize filter)
          return max !== null ? max >= filters.minHerdSize! : min >= filters.minHerdSize!;
        });
      }
      if (filters.maxHerdSize !== undefined) {
        results = results.filter(s => {
          if (!s.herdSize) return false;
          const { min, max } = parseHerdSizeRange(s.herdSize);
          if (min === null) return false;
          // Include if the range overlaps with filter (min of sighting <= maxHerdSize filter)
          return min <= filters.maxHerdSize!;
        });
      }

      // Tags filtering
      if (filters.tags && filters.tags.length > 0) {
        results = results.filter(s => {
          if (!s.customTags || s.customTags.length === 0) return false;
          return filters.tags!.some(tag => s.customTags!.includes(tag));
        });
      }
    }

    return results.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  async getSighting(id: string): Promise<Sighting | undefined> {
    return this.sightings.get(id);
  }

  async createSighting(insertSighting: InsertSighting): Promise<Sighting> {
    const id = randomUUID();
    const sighting: Sighting = {
      id,
      latitude: insertSighting.latitude,
      longitude: insertSighting.longitude,
      location: insertSighting.location,
      description: insertSighting.description ?? null,
      photoUrl: insertSighting.photoUrl ?? null,
      sheepType: insertSighting.sheepType ?? null,
      herdSize: insertSighting.herdSize ?? null,
      customTags: insertSighting.customTags ?? null,
      nostrEventId: insertSighting.nostrEventId ?? null,
      nostrAuthor: insertSighting.nostrAuthor ?? null,
      timestamp: new Date(),
    };
    this.sightings.set(id, sighting);
    return sighting;
  }

  async getSightingByNostrEventId(eventId: string): Promise<Sighting | undefined> {
    return Array.from(this.sightings.values()).find(
      (sighting) => sighting.nostrEventId === eventId
    );
  }

  async updateSighting(id: string, updateData: Partial<InsertSighting>): Promise<Sighting | undefined> {
    const existing = this.sightings.get(id);
    if (!existing) return undefined;

    const updated: Sighting = {
      ...existing,
      ...updateData,
    };
    this.sightings.set(id, updated);
    return updated;
  }

  async deleteSighting(id: string): Promise<boolean> {
    return this.sightings.delete(id);
  }
}

export const storage = new MemStorage();
