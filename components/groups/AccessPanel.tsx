"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import {
  GroupRole,
  PERMISSIONS,
  ROLE_LABEL,
  can,
  type Permission,
} from "@/convex/lib/groupRoles";
import { Chip, buttonClass, cx, selectClass } from "@/components/ui/kit";
import { Check, Copy, Minus } from "lucide-react";
import { toast } from "sonner";

const ROLES: GroupRole[] = ["member", "curator", "admin", "owner"];

export const ROLE_TONE = { owner: "pink", admin: "orange", curator: "blue", member: "yellow" } as const;

const panel = "overflow-hidden rounded-3xl border-2 border-black bg-white divide-y divide-black/10";
const subHeading = "font-display text-2xl tracking-tight";
const approve = buttonClass("primary", "sm", "bg-emerald-600 hover:bg-emerald-700");
const decline = buttonClass("outline", "sm", "text-red-600");

function errText(err: unknown) {
  if (err && typeof err === "object" && "data" in err && typeof err.data === "string") return err.data;
  return err instanceof Error ? err.message.replace(/^.*ConvexError: /, "").split("\n")[0] : "Something went wrong";
}

async function run(fn: () => Promise<unknown>, ok: string) {
  try {
    await fn();
    toast.success(ok);
  } catch (err) {
    toast.error(errText(err));
  }
}

// Admins: requests, role assignment, and what each role can do.
export function AccessPanel({
  groupId,
  myRole,
  visibility,
  inviteCode,
}: {
  groupId: Id<"groups">;
  myRole: GroupRole;
  visibility: "public" | "private";
  inviteCode: string | null;
}) {
  const requests = useQuery(api.groups.listRequests, { groupId });
  const members = useQuery(api.groups.listMembers, { groupId });
  const respondJoin = useMutation(api.groups.respondToJoin);
  const respondCurator = useMutation(api.groups.respondToCurator);
  const setRole = useMutation(api.groups.setRole);
  const removeMember = useMutation(api.groups.removeMember);
  const transfer = useMutation(api.groups.transferOwnership);
  const link = typeof window !== "undefined" && inviteCode ? `${window.location.origin}/join/${inviteCode}` : "";
  const waiting = (requests?.joins.length ?? 0) + (requests?.curators.length ?? 0);

  return (
    <div className="flex max-w-4xl flex-col gap-10">
      <section>
        <div className="mb-1 flex items-center gap-2">
          <h3 className={subHeading}>Requests</h3>
          {waiting > 0 && <Chip tone="black">{waiting}</Chip>}
        </div>
        <p className="mb-3 text-xs font-semibold text-black/55">
          {visibility === "public"
            ? "This group is public, so people join instantly. Members can ask to become curators here."
            : "This group is private: people who find it ask to join, and you decide. The invite link lets people in directly."}
        </p>
        {requests === undefined ? (
          <p className="text-sm font-semibold text-black/50">Loading…</p>
        ) : waiting === 0 ? (
          <div className="rounded-3xl border-2 border-dashed border-black/40 bg-white/40 p-6 text-center text-sm font-semibold text-black/60">
            No requests waiting.
          </div>
        ) : (
          <ul className={panel}>
            {requests.joins.map((j) => (
              <li key={`join-${j.userId}`} data-testid="join-request" className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  <strong className="font-semibold">{j.name}</strong>
                  <span className="font-medium text-black/55"> wants to join</span>
                </span>
                <button onClick={() => run(() => respondJoin({ groupId, userId: j.userId, approve: true }), `${j.name} joined`)} className={approve}>Approve</button>
                <button onClick={() => run(() => respondJoin({ groupId, userId: j.userId, approve: false }), "Request declined")} className={decline}>Decline</button>
              </li>
            ))}
            {requests.curators.map((c) => (
              <li key={`cur-${c.userId}`} data-testid="curator-request" className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <strong className="font-semibold">{c.name}</strong>
                  <span className="font-medium text-black/55"> asks to become a curator</span>
                  {c.note && <span className="block truncate text-xs font-medium text-black/55">&ldquo;{c.note}&rdquo;</span>}
                </span>
                <button onClick={() => run(() => respondCurator({ groupId, userId: c.userId, approve: true }), `${c.name} is now a curator`)} className={approve}>Make curator</button>
                <button onClick={() => run(() => respondCurator({ groupId, userId: c.userId, approve: false }), "Request declined")} className={decline}>Decline</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className={cx(subHeading, "mb-3")}>Members and roles</h3>
        {members === undefined ? (
          <p className="text-sm font-semibold text-black/50">Loading…</p>
        ) : (
          <ul className={panel}>
            {members.map((m) => (
              <li key={m.userId} data-testid="member-row" className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <span className="flex-1 truncate font-semibold">
                  {m.name}
                  {m.isMe && <span className="font-medium text-black/45"> (you)</span>}
                </span>
                {m.assignable.length > 0 ? (
                  <select
                    value={m.role}
                    onChange={(e) => {
                      const role = e.target.value as "admin" | "curator" | "member";
                      void run(() => setRole({ groupId, userId: m.userId, role }), `${m.name} is now ${role === "admin" ? "an admin" : `a ${role}`}`);
                    }}
                    aria-label={`Role for ${m.name}`}
                    className={cx(selectClass, "h-8 w-auto text-xs")}
                  >
                    {!m.assignable.includes(m.role) && <option value={m.role}>{ROLE_LABEL[m.role]}</option>}
                    {m.assignable.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </select>
                ) : (
                  <Chip tone={ROLE_TONE[m.role]}>{ROLE_LABEL[m.role]}</Chip>
                )}
                {myRole === "owner" && !m.isMe && (
                  <button
                    onClick={() => confirm(`Make ${m.name} the owner? You'll become an admin.`) && void run(() => transfer({ groupId, userId: m.userId }), "Ownership transferred")}
                    className={buttonClass("outline", "sm")}
                  >
                    Make owner
                  </button>
                )}
                {m.removable && (
                  <button
                    onClick={() => confirm(`Remove ${m.name} from the group?`) && void run(() => removeMember({ groupId, userId: m.userId }), "Removed")}
                    className={buttonClass("ghost", "sm", "text-red-600 hover:bg-red-50")}
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs font-semibold text-black/55">
          {myRole === "owner"
            ? "As the owner you can appoint admins, curators and members."
            : "Admins can make members curators (and back). Only the owner can appoint admins."}
        </p>
      </section>

      <section>
        <h3 className={cx(subHeading, "mb-3")}>What each role can do</h3>
        <div className="overflow-x-auto rounded-3xl border-2 border-black bg-white">
          <table className="w-full text-sm" data-testid="permission-matrix">
            <thead>
              <tr className="border-b-2 border-black bg-brand-pale-yellow text-xs font-bold">
                <th className="px-4 py-2.5 text-left">Permission</th>
                {ROLES.map((r) => (
                  <th key={r} className={cx("px-3 py-2.5", r === myRole && "underline underline-offset-4")}>{ROLE_LABEL[r]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(Object.keys(PERMISSIONS) as Permission[]).map((p) => (
                <tr key={p} className="border-b border-black/10 last:border-0">
                  <td className="px-4 py-2.5 font-medium">{PERMISSIONS[p].label}</td>
                  {ROLES.map((r) => (
                    <td key={r} className="px-3 py-2.5 text-center">
                      {can(r, p) ? <Check size={16} className="inline text-emerald-600" aria-label="yes" /> : <Minus size={16} className="inline text-black/25" aria-label="no" />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {link && (
        <section className="flex flex-col gap-2 rounded-3xl border-2 border-black bg-brand-pale-yellow p-5">
          <h3 className={subHeading}>Invite link</h3>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded-full bg-white px-3 py-2 text-xs font-semibold" data-testid="invite-link">{link}</code>
            <button
              onClick={() => void navigator.clipboard.writeText(link).then(() => toast.success("Copied"))}
              className="grid size-8 place-items-center rounded-full border-2 border-black bg-white transition-colors hover:bg-brand-pale-blue"
              aria-label="Copy invite link"
            >
              <Copy size={14} />
            </button>
          </div>
          <p className="text-xs font-semibold text-black/65">Anyone with this link joins directly, even when the group is private.</p>
        </section>
      )}
    </div>
  );
}
