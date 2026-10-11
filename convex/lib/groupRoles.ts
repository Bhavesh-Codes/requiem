// Group roles and what each one may do. The backend checks these in every
// group function; the UI reads the same table to show or hide controls.
// Pure module: imported by both Convex functions and React components.

export type GroupRole = "member" | "curator" | "admin" | "owner";

export const ROLE_RANK: Record<GroupRole, number> = {
  member: 1,
  curator: 2,
  admin: 3,
  owner: 4,
};

export const ROLE_LABEL: Record<GroupRole, string> = {
  member: "Member",
  curator: "Curator",
  admin: "Admin",
  owner: "Owner",
};

export const PERMISSIONS = {
  view: { min: "member", label: "View the library, fork items and ask the group AI" },
  discuss: { min: "member", label: "Post in the discussion and take group quizzes" },
  submit: { min: "member", label: "Upload or share material (a curator reviews it)" },
  publish: { min: "curator", label: "Publish material straight to the library, no review" },
  moderate: { min: "curator", label: "Review submissions, handle reports, organise the library" },
  createQuiz: { min: "curator", label: "Create group quizzes from library items" },
  manageMembers: { min: "admin", label: "Approve join and curator requests, assign roles, remove people" },
  settings: { min: "owner", label: "Change visibility and invite link, make admins, delete the group" },
} as const satisfies Record<string, { min: GroupRole; label: string }>;

export type Permission = keyof typeof PERMISSIONS;

export function roleAtLeast(role: GroupRole, min: GroupRole) {
  return ROLE_RANK[role] >= ROLE_RANK[min];
}

export function can(role: GroupRole, permission: Permission) {
  return roleAtLeast(role, PERMISSIONS[permission].min);
}

// Roles `actor` may hand out to someone whose role is currently `target`.
// Owners appoint admins; admins manage curators and members below them.
export function assignableRoles(actor: GroupRole, target: GroupRole): GroupRole[] {
  if (target === "owner") return [];
  if (actor === "owner") return ["admin", "curator", "member"];
  if (actor === "admin" && target !== "admin") return ["curator", "member"];
  return [];
}

// Whether `actor` may remove someone with role `target` from the group.
export function canRemove(actor: GroupRole, target: GroupRole) {
  if (target === "owner") return false;
  if (actor === "owner") return true;
  return actor === "admin" && ROLE_RANK[target] < ROLE_RANK.admin;
}
