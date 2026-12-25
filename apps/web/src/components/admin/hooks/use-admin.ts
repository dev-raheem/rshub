'use client';

import type { SessionUser } from '@rshub/shared';
import { useMutation, useQuery, useQueryClient, type QueryKey, type UseQueryOptions } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useSession } from '@/hooks/use-session';
import { api, ApiError, errorMessage, type ApiOptions } from '@/lib/api';

/** Every admin query key starts with 'admin' so a sign-out or role change can drop them together. */
export const ak = (...parts: unknown[]) => ['admin', ...parts] as const;

/** Permission check against the signed-in user's effective permissions (UI only; the API enforces). */
export function useCan() {
  const { user } = useSession();
  return (permission: string) => !!user?.permissions.includes(permission as SessionUser['permissions'][number]);
}

/** GET an admin endpoint; the query key is derived from the path + query unless given. */
export function useAdminQuery<T>(
  path: string | null,
  query?: ApiOptions['query'],
  options: Omit<UseQueryOptions<T, Error, T, QueryKey>, 'queryKey' | 'queryFn'> & { key?: QueryKey } = {},
) {
  const { key, ...rest } = options;
  return useQuery<T, Error, T, QueryKey>({
    queryKey: key ?? ak(path, query ?? {}),
    queryFn: ({ signal }) => api<T>(path as string, { query, signal }),
    enabled: !!path && (rest.enabled ?? true),
    ...rest,
  });
}

export interface AdminMutationOptions<TVars, TResult> {
  /** request builder: path + body/method for the given variables */
  request: (vars: TVars) => { path: string; method?: ApiOptions['method']; body?: unknown };
  /** toast on success (string or builder); omit for silence */
  success?: string | ((result: TResult, vars: TVars) => string);
  /** query-key prefixes to invalidate on success; defaults to every admin query */
  invalidate?: QueryKey[];
  onSuccess?: (result: TResult, vars: TVars) => void;
  onError?: (err: unknown, vars: TVars) => void;
}

/** Mutation with toast feedback and admin query invalidation. Errors toast the API message. */
export function useAdminMutation<TVars = void, TResult = unknown>(opts: AdminMutationOptions<TVars, TResult>) {
  const qc = useQueryClient();
  return useMutation<TResult, unknown, TVars>({
    mutationFn: (vars) => {
      const r = opts.request(vars);
      return api<TResult>(r.path, { method: r.method ?? 'POST', body: r.body });
    },
    onSuccess: async (result, vars) => {
      if (opts.success) toast.success(typeof opts.success === 'function' ? opts.success(result, vars) : opts.success);
      opts.onSuccess?.(result, vars);
      const keys = opts.invalidate ?? [['admin']];
      await Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })));
    },
    onError: (err, vars) => {
      if (opts.onError) opts.onError(err, vars);
      else toast.error(errorMessage(err));
    },
  });
}

/** Field errors from an ApiError (zod details), else {}. */
export function serverFieldErrors(err: unknown): Record<string, string> {
  return err instanceof ApiError ? err.fieldErrors() : {};
}
