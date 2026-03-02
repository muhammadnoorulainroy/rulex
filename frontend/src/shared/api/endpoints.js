/**
 * API Endpoints Constants
 */

export const ENDPOINTS = {
  rules: {
    base: '/rules',
    byId: (id) => `/rules/${id}`,
    toggle: (id) => `/rules/${id}/toggle`,
    executions: '/rules/executions',
    executionFailures: '/rules/executions/failures',
    ruleExecutions: (id) => `/rules/${id}/executions`,
    ruleExecutionStats: (id) => `/rules/${id}/executions/stats`,
  },
  services: {
    base: '/services',
    byId: (id) => `/services/${id}`,
    triggers: '/services/triggers',
    actions: '/services/actions',
    slackChannels: '/services/slack/channels',
    discordChannels: '/services/discord/channels',
  },
  heating: {
    rooms: '/heating/rooms',
    addRoom: '/heating/rooms',
    removeRoom: (storey, room) => `/heating/rooms/${storey}/${room}`,
    setpointLevels: '/heating/setpoint-levels',
    emseStatus: '/heating/emse-status',
    status: (storey, room) => `/heating/status/${storey}/${room}`,
    history: (storey, room) => `/heating/history/${storey}/${room}`,
    setpoint: '/heating/setpoint',
  },
};
