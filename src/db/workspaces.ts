import type { Role } from "@/util/roleRoute";
import type { Workspace, WorkspacesState } from "@/util/workspaceData";
import { validWorkspaceId } from "@/util/workspaceData";
import { useEffect, useState } from "react";
import { db } from "./supabase";

export type WorkspaceParticipants = {
  id: string;
  therapist_id: string;
  client_id: string;
};

// RLS returns no row for workspaces the caller does not belong to.
export async function getWorkspaceParticipants(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<WorkspaceParticipants | null> {
  const query = db.from("workspaces")
    .select("id, therapist_id, client_id")
    .eq("id", workspaceId);

  if (signal) query.abortSignal(signal);

  const { data, error } = await query.maybeSingle()
    .overrideTypes<WorkspaceParticipants | null, { merge: false }>();
  if (error) throw error;
  return data;
}

export type SharedWorkspaceParticipants = WorkspaceParticipants & {
  therapist_name: string | null;
  client_name: string | null;
};

// One query for membership and both display names; RLS returns no row for non-members.
export async function getSharedWorkspaceParticipants(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<SharedWorkspaceParticipants | null> {
  const query = db.from("workspaces")
    .select(`
      id, therapist_id, client_id,
      therapist:profiles!workspaces_therapist_id_fkey(display_name),
      client:profiles!workspaces_client_id_fkey(display_name)
    `)
    .eq("id", workspaceId);

  if (signal) query.abortSignal(signal);

  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  if (!data) return null;

  // Cast: to-one embeds are inferred as arrays without generated types.
  const row = data as unknown as WorkspaceParticipants & {
    therapist: { display_name: string | null } | null;
    client: { display_name: string | null } | null;
  };

  return {
    id: row.id,
    therapist_id: row.therapist_id,
    client_id: row.client_id,
    therapist_name: row.therapist?.display_name ?? null,
    client_name: row.client?.display_name ?? null,
  };
}

export function useWorkspaces(userId: string, role: Role, workspaceId: string | null) {
  const [state, setState] = useState<WorkspacesState>({ status: "loading" });

  useEffect(() => {
    if (workspaceId !== null && !validWorkspaceId.test(workspaceId)) {
      setState({ status: "ready", rows: [] });
      return;
    }

    setState({ status: "loading" });

    const controller = new AbortController();
    const query = db.from("workspaces").select(`
        id, therapist_id, client_id,
        therapist:profiles!workspaces_therapist_id_fkey(display_name),
        client:profiles!workspaces_client_id_fkey(display_name)
      `);

    async function load() {
      try {
        const request = workspaceId === null
          ? query.eq(
            role === "therapist" ? "therapist_id" : "client_id",
            userId,
          )
          : query.eq("id", workspaceId);
        const { data, error } = await request.abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        // supabase-js infers embedded-relation cardinality from the select
        // string without generated Database types, and can't tell a to-one
        // foreign key embed (therapist_id/client_id -> profiles.id) from a
        // to-many one — it defaults to typing both as arrays. PostgREST
        // still returns a single object per row here, so the cast reflects
        // actual runtime shape rather than the generic inferred type.
        setState(
          error
            ? { status: "error" }
            : { status: "ready", rows: data as unknown as Workspace[] },
        );
      } catch {
        if (!controller.signal.aborted) setState({ status: "error" });
      }
    }

    void load();
    return () => controller.abort();
  }, [db, workspaceId, userId, role]);

  const singleWorkspace =
    state.status === "ready" && workspaceId !== null && state.rows.length === 1
      ? state.rows[0]
      : null;

  return { state, singleWorkspace, workspaceId };
}
