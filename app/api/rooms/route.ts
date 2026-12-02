import { dbErrorResponse } from "@/lib/api-error";
import { createRoom } from "@/lib/queries";

export async function POST(request: Request) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "JSON không hợp lệ" }, { status: 400 });
    }
    const parsed = body as { names?: unknown; name?: unknown };
    const names = Array.isArray(parsed.names)
      ? (parsed.names as unknown[]).map((n) => String(n ?? "").trim())
      : null;
    const roomName =
      typeof parsed.name === "string" ? parsed.name.trim() : "";

    if (
      !names ||
      names.length < 2 ||
      names.length > 10 ||
      names.some((n) => !n || n.length > 30)
    ) {
      return Response.json(
        { error: "Cần nhập từ 2-10 tên, mỗi tên 1-30 ký tự" },
        { status: 400 }
      );
    }
    if (!roomName || roomName.length > 60) {
      return Response.json(
        { error: "Cần nhập tên phòng (1-60 ký tự)" },
        { status: 400 }
      );
    }

    const roomId = await createRoom(roomName, names);
    return Response.json({ roomId }, { status: 201 });
  } catch (err) {
    console.error(err);
    return (
      dbErrorResponse(err) ??
      Response.json({ error: "Lỗi máy chủ" }, { status: 500 })
    );
  }
}
