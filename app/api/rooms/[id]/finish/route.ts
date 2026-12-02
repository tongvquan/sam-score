import { dbErrorResponse } from "@/lib/api-error";
import { finishRoom, getRoom } from "@/lib/queries";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const room = await getRoom(id);
    if (!room) {
      return Response.json({ error: "Không tìm thấy phòng" }, { status: 404 });
    }
    await finishRoom(id);
    return Response.json({ ok: true });
  } catch (err) {
    console.error(err);
    return (
      dbErrorResponse(err) ??
      Response.json({ error: "Lỗi máy chủ" }, { status: 500 })
    );
  }
}
