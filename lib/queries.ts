import { asc, eq, max } from "drizzle-orm";
import { getDb } from "./db";
import { entries, players, rooms } from "@/db/schema";

export type PlayerDTO = {
  id: string;
  name: string;
  position: number;
};

export type EntryDTO = {
  id: number;
  playerId: string;
  roundNo: number;
  points: number;
  createdAt: string;
};

export type RoomDTO = {
  id: string;
  name: string;
  finished: boolean;
  players: PlayerDTO[];
  entries: EntryDTO[];
};

export async function createRoom(
  name: string,
  names: string[]
): Promise<string> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [room] = await tx
      .insert(rooms)
      .values({ name })
      .returning({ id: rooms.id });

    await tx.insert(players).values(
      names.map((name, i) => ({
        roomId: room.id,
        name,
        position: i,
      }))
    );

    return room.id;
  });
}

export async function getRoom(roomId: string): Promise<RoomDTO | null> {
  const db = getDb();
  const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId));
  if (!room) return null;

  const roomPlayers = await db
    .select({
      id: players.id,
      name: players.name,
      position: players.position,
    })
    .from(players)
    .where(eq(players.roomId, roomId))
    .orderBy(asc(players.position));

  const roomEntries = await db
    .select()
    .from(entries)
    .where(eq(entries.roomId, roomId))
    .orderBy(asc(entries.roundNo), asc(entries.id));

  return {
    id: room.id,
    name: room.name,
    finished: room.finished,
    players: roomPlayers,
    entries: roomEntries.map((e) => ({
      id: e.id,
      playerId: e.playerId,
      roundNo: e.roundNo,
      points: e.points,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}

export async function addRound(
  roomId: string,
  items: { playerId: string; points: number }[]
): Promise<number> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const roomPlayers = await tx
      .select({ id: players.id })
      .from(players)
      .where(eq(players.roomId, roomId));

    const validIds = new Set(roomPlayers.map((p) => p.id));

    for (const item of items) {
      if (!validIds.has(item.playerId)) {
        throw new Error("Invalid player");
      }
      if (
        !Number.isInteger(item.points) ||
        item.points < 1 ||
        item.points > 9999
      ) {
        throw new Error("Invalid points");
      }
    }

    const [{ current }] = await tx
      .select({ current: max(entries.roundNo) })
      .from(entries)
      .where(eq(entries.roomId, roomId));
    const roundNo = (current ?? 0) + 1;

    await tx.insert(entries).values(
      items.map((i) => ({
        roomId,
        playerId: i.playerId,
        roundNo,
        points: i.points,
      }))
    );

    return roundNo;
  });
}

export async function finishRoom(roomId: string): Promise<void> {
  const db = getDb();
  await db
    .update(rooms)
    .set({ finished: true })
    .where(eq(rooms.id, roomId));
}
