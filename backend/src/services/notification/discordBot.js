/**
 * Discord Bot Client
 * Handles Discord bot operations - list channels, send messages
 */

const axios = require('axios');
const logger = require('../../utils/logger');

const DISCORD_API = 'https://discord.com/api/v10';

/**
 * Get bot's guilds (servers)
 * @returns {Promise<Array>} List of guilds
 */
async function getGuilds() {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) {
    throw new Error('DISCORD_BOT_TOKEN not configured');
  }

  try {
    const response = await axios.get(`${DISCORD_API}/users/@me/guilds`, {
      headers: { Authorization: `Bot ${token}` },
    });
    return response.data;
  } catch (error) {
    logger.error({ error: error.message }, 'Failed to get Discord guilds');
    throw error;
  }
}

/**
 * Get channels in a guild
 * @param {string} guildId - Guild ID
 * @returns {Promise<Array>} List of text channels
 */
async function getGuildChannels(guildId) {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) {
    throw new Error('DISCORD_BOT_TOKEN not configured');
  }

  try {
    const response = await axios.get(`${DISCORD_API}/guilds/${guildId}/channels`, {
      headers: { Authorization: `Bot ${token}` },
    });

    // Filter to only text channels (type 0)
    return response.data
      .filter((channel) => channel.type === 0)
      .map((channel) => ({
        id: channel.id,
        name: channel.name,
        type: 'text',
      }));
  } catch (error) {
    logger.error({ guildId, error: error.message }, 'Failed to get Discord channels');
    throw error;
  }
}

/**
 * Get all channels the bot can access
 * @returns {Promise<Array>} List of all channels with guild info
 */
async function getAllChannels() {
  const guilds = await getGuilds();
  const allChannels = [];

  for (const guild of guilds) {
    try {
      const channels = await getGuildChannels(guild.id);
      channels.forEach((channel) => {
        allChannels.push({
          ...channel,
          guildId: guild.id,
          guildName: guild.name,
          displayName: `${guild.name} / #${channel.name}`,
        });
      });
    } catch (err) {
      logger.warn(
        { guildId: guild.id, guildName: guild.name, error: err.message },
        'Could not fetch channels for guild'
      );
    }
  }

  return allChannels;
}

/**
 * Send message to a channel
 * @param {string} channelId - Channel ID
 * @param {string} message - Message content
 * @returns {Promise<Object>} Send result
 */
async function sendMessage(channelId, message) {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) {
    return { success: false, error: 'DISCORD_BOT_TOKEN not configured' };
  }

  try {
    const response = await axios.post(
      `${DISCORD_API}/channels/${channelId}/messages`,
      { content: message },
      { headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' } }
    );

    logger.info({ channelId, messageId: response.data.id }, 'Discord message sent');

    return {
      success: true,
      messageId: response.data.id,
      channelId,
    };
  } catch (error) {
    const errorMsg = error.response?.data?.message || error.message;
    logger.error({ channelId, error: errorMsg }, 'Failed to send Discord message');

    return {
      success: false,
      error: errorMsg,
    };
  }
}

/**
 * Check if Discord bot is configured
 * @returns {boolean}
 */
function isConfigured() {
  return !!process.env.DISCORD_BOT_TOKEN;
}

module.exports = {
  getGuilds,
  getGuildChannels,
  getAllChannels,
  sendMessage,
  isConfigured,
};
