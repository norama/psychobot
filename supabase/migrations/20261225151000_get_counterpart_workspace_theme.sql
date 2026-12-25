begin;

-- Keep direct preference access owner-only. A participant may look up
-- only the other participant's saved theme ID in this workspace.
create function psychobot_private.get_counterpart_workspace_theme(p_workspace_id uuid)
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_theme_id text;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  -- A missing preference yields a row with a null theme. A missing or
  -- inaccessible workspace yields no row at all.
  select pref.theme_id into v_theme_id
  from public.workspaces w
  left join public.workspace_theme_preferences pref
    on pref.workspace_id = w.id
    and pref.user_id = case
      when w.therapist_id = v_user_id then w.client_id
      else w.therapist_id
    end
  where w.id = p_workspace_id
    and v_user_id in (w.therapist_id, w.client_id);

  if not found then
    raise exception 'Workspace not found or access denied' using errcode = '42501';
  end if;

  return v_theme_id;
end;
$$;

create function public.get_counterpart_workspace_theme(p_workspace_id uuid)
returns text
language sql stable security invoker set search_path = '' as $$
  select psychobot_private.get_counterpart_workspace_theme(p_workspace_id);
$$;

revoke all on function psychobot_private.get_counterpart_workspace_theme(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.get_counterpart_workspace_theme(uuid)
  from public, anon, authenticated, service_role;

grant execute on function psychobot_private.get_counterpart_workspace_theme(uuid)
  to authenticated;
grant execute on function public.get_counterpart_workspace_theme(uuid)
  to authenticated;

commit;
