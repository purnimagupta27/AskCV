import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { authClient } from "../../../lib/auth-client";

type User = Pick<typeof authClient.$Infer.Session.user, "id" | "name" | "email" | "image">;

type AuthState = {
  user: User | null;
  status: "loading" | "ready" | "error";
};

const initialState: AuthState = { user: null, status: "loading" };

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    sessionChanged: (_state, action: PayloadAction<AuthState>) => action.payload,
  },
});

export const { sessionChanged } = authSlice.actions;
export default authSlice.reducer;
