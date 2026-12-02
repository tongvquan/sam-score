/**
 * Biến lỗi DB thành response JSON có thông điệp rõ ràng.
 * - 28P01: sai mật khẩu (thường do đổi POSTGRES_PASSWORD mà volume cũ còn giữ mật khẩu cũ)
 * - ECONNREFUSED / ETIMEDOUT / ENOTFOUND: không nối được DB
 * - 3D000: database chưa tồn tại
 */
export function dbErrorResponse(err: unknown): Response | null {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code)
      : "";

  if (code === "28P01") {
    return Response.json(
      {
        error:
          "Không kết nối được DB: sai mật khẩu. Nếu bạn vừa đổi POSTGRES_PASSWORD, hãy chạy 'docker compose down -v' rồi 'docker compose up -d' (xóa volume) hoặc ALTER USER trong DB.",
      },
      { status: 500 }
    );
  }
  if (["ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN"].includes(code)) {
    return Response.json(
      { error: "Không kết nối được database. Kiểm tra service db đang chạy chưa." },
      { status: 503 }
    );
  }
  if (code === "3D000") {
    return Response.json(
      { error: "Database không tồn tại. Kiểm tra POSTGRES_DB / DATABASE_URL." },
      { status: 500 }
    );
  }
  return null;
}
