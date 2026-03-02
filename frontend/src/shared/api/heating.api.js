/**
 * Heating API Functions
 * EMSE building heater status and control
 */

import client from './client';
import { ENDPOINTS } from './endpoints';

export const heatingApi = {
  getRooms: async () => {
    const { data } = await client.get(ENDPOINTS.heating.rooms);
    return data;
  },

  getSetpointLevels: async () => {
    const { data } = await client.get(ENDPOINTS.heating.setpointLevels);
    return data.levels ?? [];
  },

  getEmseStatus: async () => {
    const { data } = await client.get(ENDPOINTS.heating.emseStatus);
    return data;
  },

  getHeaterStatus: async (storey, room) => {
    const { data } = await client.get(ENDPOINTS.heating.status(storey, room));
    return data;
  },

  setSetpoint: async (room, level) => {
    const { data } = await client.post(ENDPOINTS.heating.setpoint, { room, level });
    return data;
  },

  getHistory: async (storey, room, { type = 'temperature', limit = 200 } = {}) => {
    const { data } = await client.get(ENDPOINTS.heating.history(storey, room), {
      params: { type, limit },
    });
    return data;
  },

  addRoom: async (roomId) => {
    const { data } = await client.post(ENDPOINTS.heating.addRoom, { room: roomId });
    return data;
  },

  removeRoom: async (storey, room) => {
    const { data } = await client.delete(ENDPOINTS.heating.removeRoom(storey, room));
    return data;
  },
};
