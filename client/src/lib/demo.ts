import { rememberRole } from "@/lib/ahead";
import { apiRequest, queryClient } from "@/lib/queryClient";

export type DemoRole = "manager" | "staff";

/** Everything on screen belongs to someone else from here on, so start again from a fresh page. */
function startAs(role: string | null, to = "/") {
  queryClient.clear();
  rememberRole(role);
  window.location.href = to;
}

/** Open the made-up café, or carry on in it as the other person. */
export const openDemo = async (as: DemoRole) => startAs((await apiRequest("/api/demo", { method: "POST", body: { as } })).role);

/** Back to their own workplace if they came from one, and otherwise to wherever they were going. */
export async function leaveDemo(to = "/") {
  const { user } = await apiRequest("/api/demo/leave", { method: "POST" });
  startAs(user?.role ?? null, user ? "/" : to);
}
