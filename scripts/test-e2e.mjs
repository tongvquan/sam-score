/**
 * E2E test chạy trực tiếp qua HTTP, mô phỏng đúng luồng người dùng.
 * Cần stack docker compose đang chạy ở localhost:3000.
 * Chạy: node scripts/test-e2e.mjs
 */
const BASE = process.env.BASE_URL ?? "http://localhost:3000";

let passed = 0;
let failed = 0;

function assert(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`  ok - ${name}`);
  } else {
    failed++;
    console.error(`  FAIL - ${name} ${extra}`);
  }
}

async function api(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {}
  return { status: res.status, data };
}

async function main() {
  console.log(`E2E tests against ${BASE}\n`);

  console.log("1. Trang chủ");
  const home = await fetch(BASE);
  assert("GET / trả 200", home.status === 200);

  console.log("2. Tạo phòng có tên, với 5 người chơi");
  const create = await api("POST", "/api/rooms", {
    name: "Sâm quán A",
    names: ["An", "Bình", "Cường", "Dũng", "Em"],
  });
  assert("POST /api/rooms trả 201", create.status === 201, `got ${create.status} ${JSON.stringify(create.data)}`);
  const roomId = create.data?.roomId;
  assert("trả về roomId", !!roomId);

  console.log("3. Lấy phòng");
  const room = await api("GET", `/api/rooms/${roomId}`);
  assert("GET trả 200", room.status === 200);
  assert("tên phòng đúng", room.data?.name === "Sâm quán A", JSON.stringify(room.data?.name));
  assert("có 5 người chơi", room.data?.players?.length === 5);
  assert("chưa có entries", room.data?.entries?.length === 0);
  assert("chưa kết thúc", room.data?.finished === false);

  console.log("4. Validate input");
  const bad1 = await api("POST", "/api/rooms", { names: ["A"] });
  assert("1 tên bị từ chối (400)", bad1.status === 400);
  const badNoName = await api("POST", "/api/rooms", {
    name: "",
    names: ["A", "B"],
  });
  assert("thiếu tên phòng bị từ chối (400)", badNoName.status === 400);
  const bad2 = await api("POST", "/api/rooms", "not-json");
  assert("JSON hỏng bị từ chối (400)", bad2.status === 400);

  console.log("5. Cộng điểm trận 1 (chỉ mức cộng)");
  const p = room.data.players;
  const round1 = await api("POST", `/api/rooms/${roomId}/entries`, {
    items: [
      { playerId: p[0].id, points: 15 },
      { playerId: p[1].id, points: 15 },
      { playerId: p[2].id, points: 1 },
      { playerId: p[3].id, points: 5 },
      { playerId: p[4].id, points: 20 },
    ],
  });
  assert("lưu trận 1 (201)", round1.status === 201, JSON.stringify(round1.data));
  assert("roundNo = 1", round1.data?.roundNo === 1);

  console.log("6. Cộng điểm trận 2 (số tùy chọn)");
  const round2 = await api("POST", `/api/rooms/${roomId}/entries`, {
    items: [
      { playerId: p[1].id, points: 80 },
      { playerId: p[2].id, points: 2 },
      { playerId: p[3].id, points: 10 },
      { playerId: p[4].id, points: 3 },
    ],
  });
  assert("lưu trận 2 (201)", round2.status === 201);
  assert("roundNo = 2", round2.data?.roundNo === 2);

  console.log("7. Kiểm tra dữ liệu phòng");
  const room2 = await api("GET", `/api/rooms/${roomId}`);
  assert("9 entries", room2.data?.entries?.length === 9);
  const sum = (id) =>
    room2.data.entries
      .filter((e) => e.playerId === id)
      .reduce((s, e) => s + e.points, 0);
  assert("An = 15", sum(p[0].id) === 15);
  assert("Bình = 95", sum(p[1].id) === 95);
  assert("Cường = 3", sum(p[2].id) === 3);
  assert("Dũng = 15", sum(p[3].id) === 15);
  assert("Em = 23", sum(p[4].id) === 23);

  console.log("8. Chống sửa sai");
  const badPlayer = await api("POST", `/api/rooms/${roomId}/entries`, {
    items: [{ playerId: "00000000-0000-0000-0000-000000000000", points: 5 }],
  });
  assert("playerId lạ bị từ chối (400)", badPlayer.status === 400);
  const badPoints = await api("POST", `/api/rooms/${roomId}/entries`, {
    items: [{ playerId: p[0].id, points: 0 }],
  });
  assert("điểm 0 bị từ chối (400)", badPoints.status === 400);
  const negPoints = await api("POST", `/api/rooms/${roomId}/entries`, {
    items: [{ playerId: p[0].id, points: -15 }],
  });
  assert("điểm âm bị từ chối (400)", negPoints.status === 400);

  console.log("9. Kết thúc phòng");
  const finish = await api("POST", `/api/rooms/${roomId}/finish`);
  assert("finish trả 200", finish.status === 200);
  const room3 = await api("GET", `/api/rooms/${roomId}`);
  assert("finished = true", room3.data?.finished === true);

  console.log("10. Phòng không tồn tại");
  const nf = await api("GET", "/api/rooms/00000000-0000-0000-0000-000000000000");
  assert("trả 404", nf.status === 404);

  console.log("11. Phòng vẫn tồn tại sau khi kết thúc (không có xóa)");
  const still = await api("GET", `/api/rooms/${roomId}`);
  assert("phòng vẫn đọc được (200)", still.status === 200);
  assert("vẫn 5 người, 9 entries", still.data?.players?.length === 5 && still.data?.entries?.length === 9);
  const nf2 = await api("GET", "/api/rooms/00000000-0000-0000-0000-000000000000");
  assert("phòng lạ trả 404", nf2.status === 404);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("Lỗi chạy test:", e);
  process.exit(1);
});
