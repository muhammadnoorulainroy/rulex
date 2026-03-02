/**
 * useServices Hook
 * TanStack Query hooks for fetching services, triggers, and actions
 */

import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/shared/api/queryKeys';
import { servicesApi } from '@/shared/api/services.api';
import { heatingApi } from '@/shared/api/heating.api';

export function useServices() {
  return useQuery({
    queryKey: queryKeys.services.all,
    queryFn: servicesApi.getAll,
    staleTime: 1000 * 60 * 10,
  });
}

export function useService(id) {
  return useQuery({
    queryKey: queryKeys.services.detail(id),
    queryFn: () => servicesApi.getById(id),
    enabled: !!id,
  });
}

/** Fetch all triggers across all services */
export function useTriggers() {
  return useQuery({
    queryKey: queryKeys.services.triggers,
    queryFn: servicesApi.getAllTriggers,
    staleTime: 1000 * 60 * 10,
  });
}

/** Fetch all actions across all services */
export function useActions() {
  return useQuery({
    queryKey: queryKeys.services.actions,
    queryFn: servicesApi.getAllActions,
    staleTime: 1000 * 60 * 10,
  });
}

/** Fetch Slack workspace channels */
export function useSlackChannels(enabled = true) {
  return useQuery({
    queryKey: queryKeys.services.slackChannels,
    queryFn: servicesApi.getSlackChannels,
    staleTime: 1000 * 60 * 5,
    enabled,
  });
}

/** Fetch Discord server channels */
export function useDiscordChannels(enabled = true) {
  return useQuery({
    queryKey: queryKeys.services.discordChannels,
    queryFn: servicesApi.getDiscordChannels,
    staleTime: 1000 * 60 * 5,
    enabled,
  });
}

/** Fetch EMSE configured rooms */
export function useHeatingRooms(enabled = true) {
  return useQuery({
    queryKey: queryKeys.heating.rooms,
    queryFn: heatingApi.getRooms,
    staleTime: 1000 * 60 * 5,
    enabled,
  });
}

/** Fetch EMSE connection status */
export function useEmseStatus(enabled = true) {
  return useQuery({
    queryKey: queryKeys.heating.emseStatus,
    queryFn: heatingApi.getEmseStatus,
    staleTime: 1000 * 30,
    enabled,
  });
}
