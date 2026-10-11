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
import { Check, Copy, Minus } from "lucide-react";
import { toast } from "sonner";

const ROLES: GroupRole[] = ["member", "curator", "admin", "owner"];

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
    <div className="flex flex-col gap-8 max-w-4xl">
      <section>
        <h3 className="text-sm font-semibold text-zinc-800 mb-1">Requests</h3>
        <p className="text-xs text-zinc-500 mb-3">
          {visibility === "public"
            ? "This group is public, so people join instantly. Members can ask to become curators here."
            : "This group is private: people who find it ask to join, and you decide. The invite link lets people in directly."}
        </p>
        {requests === undefined ? (
          <p className="text-sm text-zinc-400">Loading…</p>
        ) : waiting === 0 ? (
          <p className="text-sm text-zinc-500">No requests waiting.</p>
        ) : (
          <ul className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-100">
            {requests.joins.map((j) => (
              <li key={`join-${j.userId}`} data-testid="join-request" className="flex items-center gap-2 px-4 py-2.5 text-sm">
                <span className="flex-1 min-w-0 truncate">
                  <strong className="font-medium">{j.name}</strong>
                  <span className="text-zinc-500"> wants to join</span>
                </span>
                <button onClick={() => run(() => respondJoin({ groupId, userId: j.userId, approve: true }), `${j.name} joined`)} className="text-xs rounded-md bg-emerald-600 text-white px-2 py-1">Approve</button>
                <button onClick={() => run(() => respondJoin({ groupId, userId: j.userId, approve: false }), "Request declined")} className="text-xs rounded-md border border-zinc-200 px-2 py-1 text-red-600">Decline</button>
              </li>
            ))}
            {requests.curators.map((c) => (
              <li key={`cur-${c.userId}`} data-testid="curator-request" className="flex items-center gap-2 px-4 py-2.5 text-sm">
                <span className="flex-1 min-w-0">
                  <strong className="font-medium">{c.name}</strong>
                  <span className="text-zinc-500"> asks to become a curator</span>
                  {c.note && <span className="block text-xs text-zinc-500 truncate">&ldquo;{c.note}&rdquo;</span>}
                </span>
                <button onClick={() => run(() => respondCurator({ groupId, userId: c.userId, approve: true }), `${c.name} is now a curator`)} className="text-xs rounded-md bg-emerald-600 text-white px-2 py-1">Make curator</button>
                <button onClick={() => run(() => respondCurator({ groupId, userId: c.userId, approve: false }), "Request declined")} className="text-xs rounded-md border border-zinc-200 px-2 py-1 text-red-600">Decline</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className="text-sm font-semibold text-zinc-800 mb-3">Members and roles</h3>
        {members === undefined ? (
          <p className="text-sm text-zinc-400">Loading…</p>
        ) : (
          <ul className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-100">
            {members.map((m) => (
              <li key={m.userId} data-testid="member-row" className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="flex-1 truncate">{m.name}{m.isMe && <span className="text-zinc-400"> (you)</span>}</span>
                {m.assignable.length > 0 ? (
                  <select
                    value={m.role}
                    onChange={(e) => {
                      const role = e.target.value as "admin" | "curator" | "member";
                      void run(() => setRole({ groupId, userId: m.userId, role }), `${m.name} is now ${role === "admin" ? "an admin" : `a ${role}`}`);
                    }}
                    aria-label={`Role for ${m.name}`}
                    className="rounded-md border border-zinc-200 px-1.5 py-1 text-xs"
                  >
                    {!m.assignable.includes(m.role) && <option value={m.role}>{ROLE_LABEL[m.role]}</option>}
                    {m.assignable.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </select>
                ) : (
                  <span className="text-xs rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-600">{ROLE_LABEL[m.role]}</span>
                )}
                {myRole === "owner" && !m.isMe && (
                  <button
                    onClick={() => confirm(`Make ${m.name} the owner? You'll become an admin.`) && void run(() => transfer({ groupId, userId: m.userId }), "Ownership transferred")}
                    className="text-xs rounded-md border border-zinc-200 px-2 py-1 hover:bg-zinc-50"
                  >
                    Make owner
                  </button>
                )}
                {m.removable && (
                  <button
                    onClick={() => confirm(`Remove ${m.name} from the group?`) && void run(() => removeMember({ groupId, userId: m.userId }), "Removed")}
                    className="text-xs rounded-md px-2 py-1 text-zinc-400 hover:text-red-600 hover:bg-red-50"
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-zinc-500 mt-2">
          {myRole === "owner"
            ? "As the owner you can appoint admins, curators and members."
            : "Admins can make members curators (and back). Only the owner can appoint admins."}
        </p>
      </section>

      <section>
        <h3 className="text-sm font-semibold text-zinc-800 mb-3">What each role can do</h3>
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full text-sm" data-testid="permission-matrix">
            <thead>
              <tr className="border-b border-zinc-100 text-xs text-zinc-500">
                <th className="text-left font-medium px-4 py-2">Permission</th>
                {ROLES.map((r) => (
                  <th key={r} className={`font-medium px-3 py-2 ${r === myRole ? "text-zinc-900" : ""}`}>{ROLE_LABEL[r]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(Object.keys(PERMISSIONS) as Permission[]).map((p) => (
                <tr key={p} className="border-b border-zinc-50 last:border-0">
                  <td className="px-4 py-2 text-zinc-700">{PERMISSIONS[p].label}</td>
                  {ROLES.map((r) => (
                    <td key={r} className="px-3 py-2 text-center">
                      {can(r, p) ? <Check size={15} className="inline text-emerald-600" aria-label="yes" /> : <Minus size={15} className="inline text-zinc-300" aria-label="no" />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {link && (
        <section>
          <h3 className="text-sm font-semibold text-zinc-800 mb-2">Invite link</h3>
          <div className="flex items-center gap-2 max-w-lg">
            <code className="flex-1 truncate rounded bg-zinc-100 px-2 py-1 text-xs" data-testid="invite-link">{link}</code>
            <button onClick={() => void navigator.clipboard.writeText(link).then(() => toast.success("Copied"))} className="rounded-md border border-zinc-200 p-1.5" aria-label="Copy invite link"><Copy size={13} /></button>
          </div>
          <p className="text-xs text-zinc-500 mt-1">Anyone with this link joins directly, even when the group is private.</p>
        </section>
      )}
    </div>
  );
}
