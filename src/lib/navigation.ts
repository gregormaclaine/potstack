export interface Section {
  href: string;
  label: string;
}

/** The main sections, in the order they appear in the navbar and the tab bar. */
export const SECTIONS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/sessions", label: "Sessions" },
  { href: "/players", label: "Players" },
  { href: "/breakdowns", label: "Breakdowns" },
] as const satisfies readonly Section[];

export type SectionHref = (typeof SECTIONS)[number]["href"];

interface PageNavigation {
  title: string;
  /** The parent section, on detail pages only. */
  parent?: SectionHref;
}

const PAGES: { pattern: RegExp; page: PageNavigation }[] = [
  { pattern: /^\/dashboard$/, page: { title: "Dashboard" } },
  { pattern: /^\/sessions$/, page: { title: "Sessions" } },
  { pattern: /^\/sessions\/new$/, page: { title: "New Session", parent: "/sessions" } },
  { pattern: /^\/sessions\/[^/]+$/, page: { title: "Session", parent: "/sessions" } },
  { pattern: /^\/sessions\/[^/]+\/edit$/, page: { title: "Edit Session", parent: "/sessions" } },
  { pattern: /^\/accepted-sessions\/[^/]+$/, page: { title: "Shared Session", parent: "/sessions" } },
  { pattern: /^\/players$/, page: { title: "Players" } },
  { pattern: /^\/breakdowns$/, page: { title: "Breakdowns" } },
  { pattern: /^\/breakdowns\/group-sessions$/, page: { title: "Group Sessions", parent: "/breakdowns" } },
  { pattern: /^\/breakdowns\/stats$/, page: { title: "Statistical Analysis", parent: "/breakdowns" } },
  { pattern: /^\/notifications$/, page: { title: "Notifications" } },
  { pattern: /^\/profile$/, page: { title: "Profile" } },
  { pattern: /^\/settings$/, page: { title: "Settings" } },
  { pattern: /^\/admin$/, page: { title: "Admin" } },
];

export function getPageNavigation(pathname: string): PageNavigation {
  return PAGES.find(({ pattern }) => pattern.test(pathname))?.page ?? { title: "PotStack" };
}

export function isWithin(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + "/");
}

/** The landing, login and register pages carry no navigation. */
export function hasNavigation(pathname: string): boolean {
  return pathname !== "/" && pathname !== "/login" && pathname !== "/register";
}
