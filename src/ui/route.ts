export type RouteName = "dashboard" | "cell" | "upload" | "timetable" | "report" | "starred" | "settings";

export type RouteState = {
  route: RouteName;
  date?: string;
  roomId?: string;
  slotId?: string;
};

export function parseHash(hash: string): RouteState {
  const parts = hash.replace(/^#/, "").split("/").filter(Boolean);
  if (parts[0] === "starred") return { route: "starred" };
  if (parts[0] === "settings") return { route: "settings" };
  if (parts[0] === "d" && /^\d{4}-\d{2}-\d{2}$/.test(parts[1] ?? "")) {
    const date = parts[1];
    const section = parts[2] ?? "dashboard";
    if (section === "cell" && parts[3] && parts[4]) return { route: "cell", date, roomId: parts[3], slotId: parts[4] };
    if (section === "upload" && parts[3] && parts[4]) return { route: "upload", date, roomId: parts[3], slotId: parts[4] };
    if (section === "upload" || section === "timetable" || section === "report") return { route: section, date };
    return { route: "dashboard", date };
  }
  return { route: "dashboard" };
}

export function href(route: RouteName, date: string | null, roomId?: string, slotId?: string): string {
  if (route === "starred") return "#/starred";
  if (route === "settings") return "#/settings";
  if (!date) return "#/";
  if (route === "dashboard") return `#/d/${date}`;
  if (route === "cell" && roomId && slotId) return `#/d/${date}/cell/${roomId}/${slotId}`;
  if (route === "upload" && roomId && slotId) return `#/d/${date}/upload/${roomId}/${slotId}`;
  return `#/d/${date}/${route}`;
}
