import { dbErrorResponse } from "@/lib/api-error";
import { addRound } from "@/lib/queries";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) {
      return Response.json({ error: "ID phòng không hợp lệ" }, { status: 400 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "JSON không hợp lệ" }, { status: 400 });
    }
    const items = Array.isArray((body as { items?: unknown }).items)
      ? ((body as { items?: unknown }).items as {
          playerId?: unknown;
          points?: unknown;
        }[])
      : null;
    if (
      !items ||
      items.length === 0 ||
      items.some(
        (i) =>
          typeof i.playerId !== "string" ||
          !UUID_RE.test(i.playerId) ||
          !Number.isInteger(i.points) ||
          (i.points as number) < 1 ||
          (i.points as number) > 9999
      )
    ) {
      return Response.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
    }

    const roundNo = await addRound(
      id,
      items.map((i) => ({
        playerId: i.playerId as string,
        points: i.points as number,
      }))
    );
    return Response.json({ roundNo }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "Invalid player") {
      return Response.json({ error: "Người chơi không hợp lệ" }, { status: 400 });
    }
    if (err instanceof Error && err.message === "Invalid points") {
      return Response.json(
        { error: "Điểm phải là số nguyên khác 0" },
        { status: 400 }
      );
    }
    console.error(err);
    return (
      dbErrorResponse(err) ??
      Response.json({ error: "Lỗi máy chủ" }, { status: 500 })
    );
  }
}
