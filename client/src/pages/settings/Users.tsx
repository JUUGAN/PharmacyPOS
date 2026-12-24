import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Button, Input, Field, useToast, Dialog } from "@/components/ui";
import api from "@/lib/api";
import { useAuthStore } from "@/stores/authStore";
import {
  ROLES, ROLE_LABELS, ROLE_DESCRIPTIONS, ROLE_COLORS,
  assignableRoles, hasPermission, type Role,
} from "@/lib/permissions";
import { UserPlus, Pencil, KeyRound, ToggleLeft, ToggleRight, Shield } from "lucide-react";
import { cn } from "@/lib/utils";

interface User {
  id: string; username: string; name: string; email?: string;
  role: Role; isActive: boolean;
  branch?: { id: string; name: string } | null;
  createdAt: string;
}

function RoleBadge({ role }: { role: string }) {
  const r = role as Role;
  return (
    <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium", ROLE_COLORS[r] ?? "bg-gray-100 text-gray-700")}>
      <Shield className="h-2.5 w-2.5" />
      {ROLE_LABELS[r] ?? role}
    </span>
  );
}

type UserForm = { username: string; name: string; email: string; password: string; role: string; branchId: string };
type PasswordForm = { password: string; confirm: string };

function UserDialog({
  user, assignable, branches, onClose,
}: {
  user: User | null;
  assignable: Role[];
  branches: { id: string; name: string }[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { register, handleSubmit, formState: { isSubmitting } } = useForm<UserForm>({
    defaultValues: user
      ? { username: user.username, name: user.name, email: user.email ?? "", role: user.role, branchId: user.branch?.id ?? "" }
      : { role: "CASHIER" },
  });

  const onSubmit = handleSubmit(async (data) => {
    try {
      const payload = { ...data, branchId: data.branchId || null };
      if (user) {
        await api.put(`/auth/users/${user.id}`, { name: data.name, email: data.email, role: data.role, branchId: payload.branchId });
      } else {
        await api.post("/auth/users", payload);
      }
      qc.invalidateQueries({ queryKey: ["users"] });
      toast(user ? "User updated" : "User created", "success");
      onClose();
    } catch (e: any) {
      toast(e.message, "error");
    }
  });

  return (
    <Dialog open onClose={onClose} title={user ? "Edit User" : "New User"} className="max-w-lg">
      <form onSubmit={onSubmit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Full Name" required>
            <Input {...register("name", { required: true })} placeholder="John Kamau" />
          </Field>
          <Field label="Username" required>
            <Input {...register("username", { required: true })} placeholder="jkamau" disabled={!!user} />
          </Field>
        </div>
        <Field label="Email">
          <Input type="email" {...register("email")} placeholder="john@pharmacy.co.ke" />
        </Field>
        {!user && (
          <Field label="Password" required>
            <Input type="password" {...register("password", { required: !user })} placeholder="Min 6 characters" />
          </Field>
        )}
        <Field label="Role" required>
          <select
            {...register("role", { required: true })}
            className="w-full border rounded-md px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            {assignable.filter(r => r !== "ADMIN").map(r => (
              <option key={r} value={r}>{ROLE_LABELS[r]}</option>
            ))}
          </select>
          <p className="text-xs text-gray-400 mt-0.5">Assign the role that matches the user's responsibilities.</p>
        </Field>
        <Field label="Branch">
          <select
            {...register("branchId")}
            className="w-full border rounded-md px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">— All Branches —</option>
            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={isSubmitting}>{user ? "Save Changes" : "Create User"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function PasswordDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const { toast } = useToast();
  const { register, handleSubmit } = useForm<PasswordForm>();
  const onSubmit = handleSubmit(async (data) => {
    if (data.password !== data.confirm) {
      toast("Passwords do not match", "error"); return;
    }
    try {
      await api.put(`/auth/users/${user.id}/password`, { password: data.password });
      toast("Password updated", "success");
      onClose();
    } catch (e: any) {
      toast(e.message, "error");
    }
  });
  return (
    <Dialog open onClose={onClose} title={`Reset Password — ${user.name}`} className="max-w-sm">
      <form onSubmit={onSubmit} className="space-y-3">
        <Field label="New Password" required>
          <Input type="password" {...register("password", { required: true, minLength: 6 })} />
        </Field>
        <Field label="Confirm Password" required>
          <Input type="password" {...register("confirm", { required: true })} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit">Update Password</Button>
        </div>
      </form>
    </Dialog>
  );
}

export default function UsersSettings() {
  const currentUser = useAuthStore(s => s.user);
  const qc = useQueryClient();
  const { toast } = useToast();
  const [editUser, setEditUser] = useState<User | null | "new">(null);
  const [pwdUser, setPwdUser] = useState<User | null>(null);

  const { data: users = [] } = useQuery<User[]>({
    queryKey: ["users"],
    queryFn: () => api.get("/auth/users").then(r => r.data),
  });
  const { data: branches = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ["branches"],
    queryFn: () => api.get("/branches").then(r => r.data).catch(() => []),
  });

  const toggleActive = useMutation({
    mutationFn: (u: User) => api.put(`/auth/users/${u.id}`, { name: u.name, email: u.email, role: u.role, branchId: u.branch?.id ?? null, isActive: !u.isActive }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["users"] }); toast("User status updated", "success"); },
    onError: (e: any) => toast(e.message, "error"),
  });

  const canManage = hasPermission(currentUser?.role, "canManageUsers");
  const assignable = assignableRoles(currentUser?.role ?? "");

  if (!canManage) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        You need Business Admin or Super Admin role to manage users.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Role reference card */}
      <div className="rounded-lg border bg-white p-4">
        <h3 className="text-sm font-semibold text-gray-700 mb-3">Role Reference</h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(Object.keys(ROLES) as Role[]).filter(r => r !== "ADMIN").map(r => (
            <div key={r} className="flex items-start gap-2 rounded-md border p-2.5">
              <RoleBadge role={r} />
              <p className="text-xs text-gray-500 leading-snug">{ROLE_DESCRIPTIONS[r]}</p>
            </div>
          ))}
        </div>
      </div>

      {/* User table */}
      <div className="rounded-lg border bg-white overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <h3 className="text-sm font-semibold text-gray-700">System Users ({users.length})</h3>
          <Button size="sm" onClick={() => setEditUser("new")}>
            <UserPlus className="h-3.5 w-3.5 mr-1.5" />New User
          </Button>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
            <tr>
              <th className="text-left px-4 py-2">Name / Username</th>
              <th className="text-left px-4 py-2">Role</th>
              <th className="text-left px-4 py-2">Branch</th>
              <th className="text-left px-4 py-2">Status</th>
              <th className="text-right px-4 py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {users.map(u => (
              <tr key={u.id} className={cn("hover:bg-gray-50 transition-colors", !u.isActive && "opacity-50")}>
                <td className="px-4 py-2.5">
                  <p className="font-medium text-gray-800">{u.name}</p>
                  <p className="text-xs text-gray-400">@{u.username}</p>
                </td>
                <td className="px-4 py-2.5"><RoleBadge role={u.role} /></td>
                <td className="px-4 py-2.5 text-gray-500 text-xs">{u.branch?.name ?? "—"}</td>
                <td className="px-4 py-2.5">
                  <span className={cn("text-xs font-medium", u.isActive ? "text-green-600" : "text-red-400")}>
                    {u.isActive ? "Active" : "Inactive"}
                  </span>
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      onClick={() => setEditUser(u)}
                      className="p-1.5 rounded hover:bg-gray-100 text-gray-500 hover:text-primary"
                      title="Edit"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setPwdUser(u)}
                      className="p-1.5 rounded hover:bg-gray-100 text-gray-500 hover:text-primary"
                      title="Reset password"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                    </button>
                    {u.id !== currentUser?.userId && (
                      <button
                        onClick={() => toggleActive.mutate(u)}
                        className={cn("p-1.5 rounded hover:bg-gray-100", u.isActive ? "text-green-600 hover:text-red-500" : "text-red-400 hover:text-green-600")}
                        title={u.isActive ? "Deactivate" : "Activate"}
                      >
                        {u.isActive ? <ToggleRight className="h-3.5 w-3.5" /> : <ToggleLeft className="h-3.5 w-3.5" />}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {users.length === 0 && (
          <p className="text-center text-sm text-gray-400 py-8">No users yet.</p>
        )}
      </div>

      {editUser !== null && (
        <UserDialog
          user={editUser === "new" ? null : editUser}
          assignable={assignable}
          branches={branches}
          onClose={() => setEditUser(null)}
        />
      )}
      {pwdUser && <PasswordDialog user={pwdUser} onClose={() => setPwdUser(null)} />}
    </div>
  );
}
