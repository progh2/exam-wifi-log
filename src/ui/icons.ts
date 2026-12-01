import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  createElement,
  LayoutGrid,
  LogOut,
  Printer,
  Settings,
  Star,
  Upload,
} from "lucide";

type IconNode = Parameters<typeof createElement>[0];

export const icons = {
  dashboard: LayoutGrid,
  upload: Upload,
  timetable: CalendarDays,
  starred: Star,
  settings: Settings,
  prev: ChevronLeft,
  next: ChevronRight,
  out: LogOut,
  print: Printer,
  star: Star,
};

export function icon(node: IconNode, size = 16, attrs: Record<string, string | number> = {}): string {
  const svg = createElement(node, {
    width: size,
    height: size,
    "stroke-width": 1.75,
    "aria-hidden": "true",
    ...attrs,
  });
  return svg.outerHTML;
}
