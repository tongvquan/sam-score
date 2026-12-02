"use client";

import { useCallback, useEffect, useState } from "react";

type Player = { id: string; name: string; position: number };
type Entry = {
  id: number;
  playerId: string;
  roundNo: number;
  points: number;
  createdAt: string;
};
type Room = {
  id: string;
  name: string;
  finished: boolean;
  players: Player[];
  entries: Entry[];
};

const ROOM_IDS_KEY = "sam_room_ids";
const LEGACY_KEY = "sam_room_id";
const PRESETS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20];

/* ---------- localStorage helpers ---------- */

function getRoomIds(): string[] {
  try {
    const raw = localStorage.getItem(ROOM_IDS_KEY);
    const arr = raw ? (JSON.parse(raw) as string[]) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function setRoomIds(ids: string[]) {
  localStorage.setItem(ROOM_IDS_KEY, JSON.stringify(ids));
}

function addRoomId(id: string) {
  setRoomIds([id, ...getRoomIds().filter((x) => x !== id)]);
}

function removeRoomId(id: string) {
  setRoomIds(getRoomIds().filter((x) => x !== id));
}

/** Chuyển dữ liệu từ bản cũ (1 phòng) sang sổ phòng nhiều phòng */
function migrateLegacy() {
  const legacy = localStorage.getItem(LEGACY_KEY);
  if (legacy) {
    addRoomId(legacy);
    localStorage.removeItem(LEGACY_KEY);
  }
}

function draftKey(roomId: string) {
  return `sam_draft_${roomId}`;
}

function readDraft(roomId: string): Record<string, number> {
  try {
    const raw = localStorage.getItem(draftKey(roomId));
    if (!raw) return {};
    const obj = JSON.parse(raw) as Record<string, number>;
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (Number.isInteger(v) && v > 0) clean[k] = v;
    }
    return clean;
  } catch {
    return {};
  }
}

function writeDraft(roomId: string, pending: Record<string, number>) {
  const hasAny = Object.values(pending).some((v) => v > 0);
  if (hasAny) {
    localStorage.setItem(draftKey(roomId), JSON.stringify(pending));
  } else {
    localStorage.removeItem(draftKey(roomId));
  }
}

function clearDraft(roomId: string) {
  localStorage.removeItem(draftKey(roomId));
}

/* ---------- logic ---------- */

function totalOf(entries: Entry[], playerId: string): number {
  return entries
    .filter((e) => e.playerId === playerId)
    .reduce((s, e) => s + e.points, 0);
}

/** Map: round -> playerId -> điểm cộng trong trận đó */
function roundMatrix(room: Room) {
  const map = new Map<number, Map<string, number>>();
  for (const e of room.entries) {
    let row = map.get(e.roundNo);
    if (!row) {
      row = new Map<string, number>();
      map.set(e.roundNo, row);
    }
    row.set(e.playerId, (row.get(e.playerId) ?? 0) + e.points);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]);
}

export default function Home() {
  const [screen, setScreen] = useState<"home" | "setup" | "board">("home");
  const [room, setRoom] = useState<Room | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [pending, setPending] = useState<Record<string, number>>({});

  const loadRoom = useCallback(async (id: string): Promise<Room | null> => {
    const res = await fetch(`/api/rooms/${id}`, { cache: "no-store" });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error("Lỗi tải phòng");
    return (await res.json()) as Room;
  }, []);

  useEffect(() => {
    migrateLegacy();
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openRoom(id: string) {
    setError(null);
    setLoading(true);
    try {
      const r = await loadRoom(id);
      if (!r) {
        removeRoomId(id);
        setError("Phòng đã bị xóa");
        return;
      }
      setRoom(r);
      if (r.finished) {
        clearDraft(r.id);
        setPending({});
      } else {
        const draft = readDraft(r.id);
        setPending(draft);
      }
      setScreen("board");
    } catch {
      setError("Không kết nối được máy chủ");
    } finally {
      setLoading(false);
    }
  }

  async function handleStart(roomName: string, names: string[]) {
    setError(null);
    const res = await fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: roomName, names }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "Không tạo được phòng");
      return;
    }
    const { roomId } = (await res.json()) as { roomId: string };
    addRoomId(roomId);
    await openRoom(roomId);
  }

  async function refresh() {
    if (!room) return;
    const r = await loadRoom(room.id);
    if (r) setRoom(r);
  }

  async function handleSaveRound() {
    if (!room) return;
    const items = Object.entries(pending)
      .filter(([, v]) => v > 0)
      .map(([playerId, points]) => ({ playerId, points }));
    if (items.length === 0) {
      setAddOpen(false);
      return;
    }
    const res = await fetch(`/api/rooms/${room.id}/entries`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "Không lưu được");
      return;
    }
    setPending({});
    clearDraft(room.id);
    setAddOpen(false);
    await refresh();
  }

  async function handleFinish() {
    if (!room || room.entries.length === 0) return;
    const draftSum = Object.values(pending).reduce((s, v) => s + v, 0);
    const msg =
      draftSum > 0
        ? `Bạn còn ${draftSum} điểm đang nhập dở chưa lưu. Bỏ qua và kết thúc?`
        : "Kết thúc và hiện tổng điểm?";
    if (!confirm(msg)) return;
    clearDraft(room.id);
    setPending({});
    await fetch(`/api/rooms/${room.id}/finish`, { method: "POST" });
    await refresh();
  }

  function goHome() {
    // nháp đã được localStorage giữ, thoát an toàn
    setAddOpen(false);
    setScreen("home");
    setRoom(null);
  }

  // mỗi lần pending đổi, lưu nháp
  useEffect(() => {
    if (room) writeDraft(room.id, pending);
  }, [room, pending]);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-zinc-500">
        Đang tải...
      </main>
    );
  }

  if (screen === "home") {
    return (
      <RoomListScreen
        onOpen={openRoom}
        onCreate={() => {
          setError(null);
          setScreen("setup");
        }}
        loadRoom={loadRoom}
        error={error}
      />
    );
  }

  if (screen === "setup") {
    return (
      <SetupScreen
        onStart={handleStart}
        onBack={() => setScreen("home")}
        error={error}
      />
    );
  }
  if (!room) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <button onClick={goHome} className="rounded-xl bg-blue-600 px-6 py-3 font-semibold text-white">
          Về sổ phòng
        </button>
      </main>
    );
  }

  const ranking = room.finished
    ? room.players
        .map((p) => ({
          playerId: p.id,
          name: p.name,
          total: totalOf(room.entries, p.id),
        }))
        .sort((a, b) => b.total - a.total)
    : null;

  const rounds = roundMatrix(room);
  const matrix = room.finished ? rounds : [];
  const pendingSum = !room.finished
    ? Object.values(pending).reduce((s, v) => s + (v > 0 ? v : 0), 0)
    : 0;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col px-4 pb-28 pt-6">
      <header className="mb-4 flex items-center justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <button
            onClick={goHome}
            className="shrink-0 rounded-xl border-2 border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 active:bg-zinc-100"
          >
            ‹ Phòng
          </button>
          <h1 className="truncate text-2xl font-bold">{room.name}</h1>
        </div>
        <span className="shrink-0 text-sm text-zinc-500">
          {rounds.length > 0 ? `Đã chơi ${rounds.length} trận` : "Chưa có trận nào"}
        </span>
      </header>

      {error && (
        <p className="mb-3 rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* ===== KẾT QUẢ: XẾP HẠNG ===== */}
      {ranking && (
        <section className="mb-6 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4">
          <h2 className="mb-3 text-lg font-bold text-emerald-800">
            🏆 Kết quả chung cuộc
          </h2>
          <ol className="space-y-2">
            {ranking.map((r, i) => (
              <li
                key={r.playerId}
                className={`flex items-center justify-between rounded-xl px-4 py-3 shadow-sm ${
                  i === 0 ? "bg-amber-100" : "bg-white"
                }`}
              >
                <span className="text-lg font-semibold">
                  {["🥇", "🥈", "🥉", "4.", "5."][i]} {r.name}
                </span>
                <span className="text-2xl font-extrabold text-emerald-700">
                  {r.total}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* ===== LỊCH SỬ CỘNG ĐIỂM ===== */}
      {room.finished && (
        <section className="mb-6">
          <h2 className="mb-2 text-lg font-bold">Lịch sử cộng điểm</h2>
          <div className="overflow-x-auto rounded-2xl border border-zinc-200">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-zinc-100">
                  <th className="px-2 py-2 text-left font-semibold text-zinc-500">
                    Trận
                  </th>
                  {room.players.map((p) => (
                    <th key={p.id} className="px-2 py-2 text-center font-semibold">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.length === 0 && (
                  <tr>
                    <td
                      colSpan={room.players.length + 1}
                      className="px-2 py-6 text-center text-zinc-400"
                    >
                      Không có dữ liệu
                    </td>
                  </tr>
                )}
                {matrix.map(([roundNo, row]) => (
                  <tr key={roundNo} className="border-t border-zinc-200">
                    <td className="px-2 py-2 font-medium text-zinc-500">{roundNo}</td>
                    {room.players.map((p) => {
                      const v = row.get(p.id);
                      return (
                        <td
                          key={p.id}
                          className={`px-2 py-2 text-center font-mono font-semibold ${
                            v ? "text-blue-700" : "text-zinc-300"
                          }`}
                        >
                          {v ?? "–"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {matrix.length > 0 && (
                  <tr className="border-t-2 border-zinc-400 bg-zinc-50 font-bold">
                    <td className="px-2 py-2 text-zinc-500">Tổng</td>
                    {room.players.map((p) => (
                      <td
                        key={p.id}
                        className="px-2 py-2 text-center font-mono text-emerald-700"
                      >
                        {totalOf(room.entries, p.id)}
                      </td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ===== MÀN CHƠI (phòng đang diễn ra) ===== */}
      {!room.finished && (
        <>
          {pendingSum > 0 && (
            <p className="mb-3 rounded-xl bg-amber-100 px-3 py-2 text-sm font-medium text-amber-800">
              ⚠️ Có trận đang nhập dở ({pendingSum} điểm) — chưa lưu vào DB. Mở
              lại "＋ Cộng" để tiếp tục hoặc Lưu.
            </p>
          )}

          <section className="grid flex-1 grid-cols-2 gap-3">
            {room.players.map((p) => {
              const roundsPlayed = room.entries.filter(
                (e) => e.playerId === p.id
              ).length;
              return (
                <div
                  key={p.id}
                  className="flex flex-col justify-between rounded-2xl border-2 border-zinc-200 bg-white p-4 shadow-sm"
                >
                  <div>
                    <p className="truncate text-lg font-semibold">{p.name}</p>
                    <p className="text-xs text-zinc-400">
                      {roundsPlayed} lượt cộng
                    </p>
                  </div>
                  <p className="mt-3 select-none text-center font-mono text-3xl font-bold text-zinc-300">
                    •••
                  </p>
                </div>
              );
            })}
            {room.players.length % 2 === 1 && <div />}
          </section>

          <div className="fixed inset-x-0 bottom-0 mx-auto w-full max-w-lg border-t border-zinc-200 bg-white p-4">
            <div className="flex gap-3">
              <button
                onClick={() => setAddOpen(true)}
                className="relative flex-1 rounded-2xl bg-blue-600 py-4 text-xl font-bold text-white active:bg-blue-700"
              >
                + Cộng
                {pendingSum > 0 && (
                  <span className="absolute right-3 top-2 rounded-full bg-amber-400 px-2 text-xs font-bold text-amber-950">
                    dở {pendingSum}
                  </span>
                )}
              </button>
              <button
                onClick={handleFinish}
                disabled={room.entries.length === 0}
                className="flex-1 rounded-2xl bg-zinc-900 py-4 text-xl font-bold text-white disabled:opacity-40 active:bg-zinc-800"
              >
                Kết thúc
              </button>
            </div>
          </div>

          {addOpen && (
            <AddSheet
              players={room.players}
              pending={pending}
              setPending={setPending}
              onSave={handleSaveRound}
              onClose={() => setAddOpen(false)}
            />
          )}
        </>
      )}
    </main>
  );
}

/* ---------- SỔ PHÒNG: chọn phòng hoặc tạo mới ---------- */

function RoomListScreen({
  onOpen,
  onCreate,
  loadRoom,
  error,
}: {
  onOpen: (id: string) => void;
  onCreate: () => void;
  loadRoom: (id: string) => Promise<Room | null>;
  error: string | null;
}) {
  const [rooms, setRooms] = useState<
    { id: string; room: Room }[] | null
  >(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ids = getRoomIds();
      const loaded: { id: string; room: Room }[] = [];
      const alive: string[] = [];
      for (const id of ids) {
        try {
          const r = await loadRoom(id);
          if (r) {
            loaded.push({ id, room: r });
            alive.push(id);
          }
        } catch {
          // lỗi mạng: vẫn giữ id để lần sau thử lại
          alive.push(id);
        }
      }
      if (cancelled) return;
      setRoomIds(alive);
      setRooms(loaded);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadRoom]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col px-6 pt-10">
      <h1 className="text-3xl font-bold">Sâm Lốc</h1>
      <p className="mb-6 text-base text-zinc-500">Sổ phòng trên máy này</p>

      {error && (
        <p className="mb-3 rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {loading ? (
        <p className="py-8 text-center text-zinc-400">Đang tải phòng...</p>
      ) : (
        <div className="flex-1 space-y-3">
          {rooms?.length === 0 && (
            <p className="rounded-2xl border-2 border-dashed border-zinc-300 px-4 py-8 text-center text-zinc-400">
              Chưa có phòng nào. Tạo phòng mới để bắt đầu.
            </p>
          )}
          {rooms?.map(({ id, room }) => {
            const names = room.players.map((p) => p.name).join(", ");
            const rounds =
              room.entries.length > 0
                ? Math.max(...room.entries.map((e) => e.roundNo))
                : 0;
            const draft = readDraft(id);
            const draftSum = Object.values(draft).reduce((s, v) => s + v, 0);
            return (
              <div
                key={id}
                className="rounded-2xl border-2 border-zinc-200 bg-white p-4 shadow-sm active:bg-zinc-50"
              >
                <button
                  onClick={() => onOpen(id)}
                  className="w-full text-left"
                >
                  <p className="truncate text-lg font-bold">
                    {room.name}
                    <span
                      className={`ml-2 rounded-full px-2 py-0.5 text-xs font-bold ${
                        room.finished
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-blue-100 text-blue-700"
                      }`}
                    >
                      {room.finished ? "Đã kết thúc" : "Đang diễn ra"}
                    </span>
                  </p>
                  <p className="truncate text-sm text-zinc-500">{names}</p>
                  <p className="text-sm text-zinc-500">
                    {rounds > 0 ? `${rounds} trận` : "Chưa có trận"}
                    {draftSum > 0 && (
                      <span className="ml-2 text-amber-600">
                        ⚠️ {draftSum} điểm nhập dở
                      </span>
                    )}
                  </p>
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="sticky bottom-0 -mx-6 mt-4 bg-white px-6 pb-6 pt-4">
        <button
          onClick={onCreate}
          className="w-full rounded-2xl bg-blue-600 py-4 text-xl font-bold text-white active:bg-blue-700"
        >
          + Tạo phòng mới
        </button>
      </div>
    </main>
  );
}

/* ---------- TẠO PHÒNG: NHẬP TÊN ---------- */

function SetupScreen({
  onStart,
  onBack,
  error,
}: {
  onStart: (roomName: string, names: string[]) => void;
  onBack: () => void;
  error: string | null;
}) {
  const [roomName, setRoomName] = useState("");
  const [names, setNames] = useState<string[]>(["", "", "", "", ""]);

  function update(i: number, v: string) {
    setNames((prev) => prev.map((n, idx) => (idx === i ? v : n)));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const filled = names.map((n) => n.trim()).filter(Boolean);
    if (!roomName.trim() || filled.length < 2) return;
    onStart(roomName.trim(), filled);
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6">
      <button
        onClick={onBack}
        className="mb-4 self-start rounded-xl border-2 border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 active:bg-zinc-100"
      >
        ‹ Sổ phòng
      </button>
      <h1 className="mb-1 text-3xl font-bold">Tạo phòng mới</h1>
      <p className="mb-6 text-base text-zinc-500">
        Đặt tên phòng và nhập tên 5 người chơi
      </p>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-semibold text-zinc-600">
            Tên phòng
          </label>
          <input
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            placeholder="Vd: Sâm quán A, Tối thứ 7..."
            maxLength={60}
            className="w-full rounded-2xl border-2 border-blue-300 bg-blue-50 px-4 py-3.5 text-lg font-semibold text-zinc-900 outline-none focus:border-blue-500"
          />
        </div>
        {names.map((n, i) => (
          <input
            key={i}
            value={n}
            onChange={(e) => update(i, e.target.value)}
            placeholder={`Người chơi ${i + 1}`}
            maxLength={30}
            className="w-full rounded-2xl border-2 border-zinc-300 bg-white px-4 py-3.5 text-lg text-zinc-900 outline-none focus:border-blue-500"
          />
        ))}
        {error && <p className="text-base text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={!roomName.trim() || names.filter((n) => n.trim()).length < 2}
          className="w-full rounded-2xl bg-blue-600 py-4 text-xl font-bold text-white disabled:opacity-40 active:bg-blue-700"
        >
          Bắt đầu
        </button>
      </form>
    </main>
  );
}

/* ---------- SHEET CỘNG ĐIỂM ---------- */

function AddSheet({
  players,
  pending,
  setPending,
  onSave,
  onClose,
}: {
  players: Player[];
  pending: Record<string, number>;
  setPending: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  onSave: () => void;
  onClose: () => void;
}) {
  const [custom, setCustom] = useState<Record<string, string>>({});

  function addPoints(playerId: string, v: number) {
    setPending((prev) => ({ ...prev, [playerId]: (prev[playerId] ?? 0) + v }));
  }

  function applyCustom(playerId: string) {
    const raw = custom[playerId];
    if (!raw) return;
    const n = parseInt(raw, 10);
    if (Number.isInteger(n) && n > 0) {
      addPoints(playerId, n);
    }
    setCustom((prev) => ({ ...prev, [playerId]: "" }));
  }

  const anyPending = Object.values(pending).some((v) => v > 0);

  function requestClose() {
    if (anyPending) {
      const sum = Object.values(pending).reduce((s, v) => s + v, 0);
      if (
        !confirm(
          `Đang có ${sum} điểm chưa Lưu. Đóng lại thì lần mở sau vẫn còn (đã lưu nháp). Đóng?`
        )
      ) {
        return;
      }
    }
    onClose();
  }

  return (
    <div className="fixed inset-0 z-20 flex flex-col bg-black/50">
      <div className="mt-auto flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white">
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
          <h2 className="text-lg font-bold">Cộng điểm trận này</h2>
          <button
            onClick={requestClose}
            className="text-3xl leading-none text-zinc-400"
          >
            ×
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {players.map((p) => (
            <div key={p.id} className="rounded-2xl border-2 border-zinc-200 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-lg font-semibold">{p.name}</span>
                <span
                  className={`text-2xl font-extrabold ${
                    (pending[p.id] ?? 0) > 0 ? "text-emerald-600" : "text-zinc-300"
                  }`}
                >
                  {pending[p.id] ? `+${pending[p.id]}` : "—"}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-2">
                {PRESETS.map((v) => (
                  <button
                    key={v}
                    onClick={() => addPoints(p.id, v)}
                    className="h-12 rounded-xl border-2 border-emerald-300 bg-emerald-50 text-lg font-bold text-emerald-700 active:bg-emerald-200"
                  >
                    {v}
                  </button>
                ))}
                <button
                  onClick={() => setPending((prev) => ({ ...prev, [p.id]: 0 }))}
                  className="col-span-6 h-11 rounded-xl border-2 border-zinc-300 bg-white text-base font-medium text-zinc-500 active:bg-zinc-100"
                >
                  Xóa lựa chọn ({pending[p.id] ?? 0} điểm)
                </button>
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  value={custom[p.id] ?? ""}
                  onChange={(e) =>
                    setCustom((prev) => ({ ...prev, [p.id]: e.target.value }))
                  }
                  onKeyDown={(e) => e.key === "Enter" && applyCustom(p.id)}
                  inputMode="numeric"
                  placeholder="Số khác (vd 30)"
                  className="min-w-0 flex-1 rounded-xl border-2 border-zinc-300 bg-white px-3 py-2.5 text-base text-zinc-900 outline-none focus:border-blue-500"
                />
                <button
                  onClick={() => applyCustom(p.id)}
                  className="rounded-xl bg-zinc-900 px-4 text-base font-semibold text-white"
                >
                  Thêm
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="border-t border-zinc-200 p-4">
          <button
            onClick={onSave}
            disabled={!anyPending}
            className="w-full rounded-2xl bg-blue-600 py-4 text-xl font-bold text-white disabled:opacity-40 active:bg-blue-700"
          >
            Lưu trận đấu
          </button>
        </div>
      </div>
    </div>
  );
}
