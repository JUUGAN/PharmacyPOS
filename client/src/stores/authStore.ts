import { create } from "zustand";
import { persist } from "zustand/middleware";
import api from "@/lib/api";

interface AuthUser {
  userId: string;
  username: string;
  name: string;
  role: string;
  branchId?: string;
  branch?: { id: string; name: string } | null;
}

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  isAuthenticated: () => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      login: async (username, password) => {
        const res = await api.post("/auth/login", { username, password });
        set({ token: res.data.token, user: res.data.user });
      },
      logout: () => set({ token: null, user: null }),
      isAuthenticated: () => !!get().token,
    }),
    { name: "pharmacy-auth" }
  )
);
