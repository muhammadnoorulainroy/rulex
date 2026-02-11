/**
 * Slack Bot Client
 * Handles Slack bot operations - list channels, send messages
 */

const axios = require('axios');
const logger = require('../../utils/logger');

const SLACK_API = 'https://slack.com/api';

/**
 * Get all public channels in workspace
 * @returns {Promise<Array>} List of channels
 */
async function getChannels() {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) {
    throw new Error('SLACK_BOT_TOKEN not configured');
  }

  try {
    const response = await axios.get(`${SLACK_API}/conversations.list`, {
      headers: { Authorization: `Bearer ${token}` },
      params: {
        types: 'public_channel',
        exclude_archived: true,
        limit: 100,
      },
    });

    if (!response.data.ok) {
      throw new Error(response.data.error || 'Failed to list channels');
    }

    return response.data.channels.map((channel) => ({
      id: channel.id,
      name: channel.name,
      displayName: `#${channel.name}`,
      isMember: channel.is_member,
    }));
  } catch (error) {
    const errorMsg = error.response?.data?.error || error.message;
    logger.error({ error: errorMsg }, 'Failed to get Slack channels');
    throw new Error(errorMsg);
  }
}

/**
 * Send message to a channel
 * @param {string} channelId - Channel ID or name
 * @param {string} message - Message text
 * @returns {Promise<Object>} Send result
 */
async function sendMessage(channelId, message) {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) {
    return { success: false, error: 'SLACK_BOT_TOKEN not configured' };
  }

  try {
    const response = await axios.post(
      `${SLACK_API}/chat.postMessage`,
      {
        channel: channelId,
        text: message,
        mrkdwn: true,
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (!response.data.ok) {
      throw new Error(response.data.error || 'Failed to send message');
    }

    logger.info({ channelId, ts: response.data.ts }, 'Slack message sent');

    return {
      success: true,
      messageId: response.data.ts,
      channelId: response.data.channel,
    };
  } catch (error) {
    const errorMsg = error.response?.data?.error || error.message;
    logger.error({ channelId, error: errorMsg }, 'Failed to send Slack message');

    return {
      success: false,
      error: errorMsg,
    };
  }
}

/**
 * Check if Slack bot is configured
 * @returns {boolean}
 */
function isConfigured() {
  return !!process.env.SLACK_BOT_TOKEN;
}

module.exports = {
  getChannels,
  sendMessage,
  isConfigured,
};
