import type { Table } from "dexie";
import type { RafiqOfflineDatabase } from "../db/database";
import type { HabitLocalEntry } from "../db/schema";
import { UserScopedDexieRepository } from "./base.repository";
import { OfflineRepositoryError } from "./errors";
import type {
  CompleteHabitInput,
  HabitOfflineRepositoryContract,
} from "./repository.types";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Pilot Offline-First Worship Habit Repository (Plan §4, §5, §6, §15).
 *
 * Uses `idempotent_upsert` conflict strategy with deterministic `idempotencyKey`
 * (`${userId}:habit:${goalKey}:${date}:${completed ? 1 : 0}:${achievedValue}`)
 * and writes local completion + `sync_queue` Outbox event in a single IndexedDB transaction.
 */
export class HabitCheckRepository
  extends UserScopedDexieRepository<HabitLocalEntry>
  implements HabitOfflineRepositoryContract
{
  constructor(userId?: string | null, db?: RafiqOfflineDatabase) {
    super(userId, db);
  }

  protected get table(): Table<HabitLocalEntry, string> {
    return this.db.habitEntries;
  }

  private buildEntryId(goalKey: string, date: string): string {
    const cleanedGoal = goalKey.trim();
    if (!cleanedGoal) {
      throw new OfflineRepositoryError("VALIDATION_ERROR", "معرّف الهدف/العادة مطلوب.");
    }
    if (!ISO_DATE_RE.test(date)) {
      throw new OfflineRepositoryError(
        "VALIDATION_ERROR",
        "صيغة التاريخ يجب أن تكون YYYY-MM-DD."
      );
    }
    return `${this.userId}:${cleanedGoal}:${date}`;
  }

  async getForDate(date: string): Promise<HabitLocalEntry[]> {
    if (!ISO_DATE_RE.test(date)) {
      throw new OfflineRepositoryError(
        "VALIDATION_ERROR",
        "صيغة التاريخ يجب أن تكون YYYY-MM-DD."
      );
    }
    return this.table
      .where("[userId+date]")
      .equals([this.userId, date])
      .toArray();
  }

  async getByGoalAndDate(
    goalKey: string,
    date: string
  ): Promise<HabitLocalEntry | undefined> {
    const id = this.buildEntryId(goalKey, date);
    return this.getById(id);
  }

  async recordHabitCheck(input: CompleteHabitInput): Promise<HabitLocalEntry> {
    const goalKey = input.goalKey.trim();
    const id = this.buildEntryId(goalKey, input.date);
    const now = Date.now();
    const achievedValue = input.completed ? (input.achievedValue ?? 1) : 0;
    const notes = (input.notes ?? "").trim();

    return this.runTransactionalOutbox(
      async () => {
        const existing = await this.table.get(id);
        const record: HabitLocalEntry = {
          id,
          userId: this.userId,
          goalKey,
          date: input.date,
          completed: input.completed,
          achievedValue,
          notes,
          updatedAt: now,
          serverRevision: existing?.serverRevision ?? null,
          syncState: this.isGuest ? "local_only" : "pending",
        };
        await this.table.put(record);
        return record;
      },
      (saved) => ({
        entity: "habit_entry",
        entityId: `${goalKey}:${input.date}`,
        operation: "upsert",
        payload: {
          goalKey: saved.goalKey,
          date: saved.date,
          completed: saved.completed,
          achievedValue: saved.achievedValue,
          notes: saved.notes,
        },
        // Stable entity+day key so rapid offline toggles coalesce cleanly in the pending queue
        idempotencyKey: `${this.userId}:habit_entry:${saved.goalKey}:${saved.date}`,
        conflictStrategy: "idempotent_upsert",
        baseServerRevision: saved.serverRevision,
        clientUpdatedAt: saved.updatedAt,
      })
    );
  }

  async applyServerHabitSnapshot(params: {
    goalKey: string;
    date: string;
    completed: boolean;
    achievedValue: number;
    notes?: string;
    serverRevision: number;
    updatedAt?: number;
  }): Promise<HabitLocalEntry> {
    const goalKey = params.goalKey.trim();
    const id = this.buildEntryId(goalKey, params.date);
    const existing = await this.table.get(id);

    if (
      existing &&
      existing.serverRevision !== null &&
      params.serverRevision < existing.serverRevision
    ) {
      return existing;
    }

    const record: HabitLocalEntry = {
      id,
      userId: this.userId,
      goalKey,
      date: params.date,
      completed: params.completed,
      achievedValue: params.achievedValue,
      notes: (params.notes ?? "").trim(),
      updatedAt: params.updatedAt ?? Date.now(),
      serverRevision: params.serverRevision,
      syncState: "synced",
    };
    await this.table.put(record);
    return record;
  }
}
