'use client';

import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import type { UserDto } from '@bustix/shared-types';
import { api, apiFetch, ApiError } from '@/lib/api';

export function useSession() {
  const query = useQuery<UserDto | null>({
    queryKey: ['session', 'me'],
    queryFn: async () => {
      try {
        const res = await apiFetch<UserDto>('/auth/me', { skipRefresh: true });
        return res.data;
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return null;
        throw error;
      }
    },
    staleTime: 30_000,
    retry: false,
  });
  return {
    user: query.data ?? null,
    isLoading: query.isLoading,
    isAuthenticated: Boolean(query.data),
    refetch: query.refetch,
  };
}

export function useLogout() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST', body: {} });
    } catch {
      // ignore network errors on logout
    }
    queryClient.clear();
    router.replace('/');
    router.refresh();
  }, [queryClient, router]);
}
