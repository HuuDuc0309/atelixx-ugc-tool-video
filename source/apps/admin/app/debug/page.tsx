// /debug — chạy thử E2E thật (T-911): chọn mẫu, nhập thông tin, bật/tắt stub gen video,
// xem timeline agent đang làm gì. Chỉ admin.
import { DebugConsole } from './debug-console';

export default function AdminDebugPage() {
  return <DebugConsole />;
}
