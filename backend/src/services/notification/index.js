/**
 * Notification Service Definition
 * Handles email notifications and HTTP webhooks
 */

const logger = require('../../utils/logger');
const {
  initializeTransporter,
  sendEmail,
  closeTransporter,
  isConfigured: isEmailConfigured,
} = require('./emailClient');
const { sendWebhook, processTemplate } = require('./webhookClient');
const discordBot = require('./discordBot');
const slackBot = require('./slackBot');

module.exports = {
  id: 'notification',
  name: 'Notification Service',
  description: 'Sends email notifications and HTTP webhooks',

  // Database enum mappings
  serviceType: 'NOTIFICATION',
  protocol: 'HTTP',

  triggers: [],

  actions: [
    {
      id: 'send_email',
      name: 'Send Email',
      description: 'Send an email notification with data from any trigger',
      actionType: 'NOTIFY',
      configSchema: {
        type: 'object',
        properties: {
          to: {
            type: 'string',
            description: 'Recipient email address(es), comma-separated for multiple',
            format: 'email',
          },
          subject: {
            type: 'string',
            description: 'Email subject - use {{variableName}} for trigger data',
            placeholder: 'Alert: {{condition}} in {{location}}',
          },
          body: {
            type: 'string',
            description:
              'Email body - use {{variableName}} for trigger data. Available variables depend on the trigger.',
            placeholder: 'Your custom message with {{any}} {{trigger}} {{variables}}',
          },
          isHtml: {
            type: 'boolean',
            description: 'Send as HTML email',
            default: false,
          },
        },
        required: ['to', 'subject', 'body'],
      },
      // No 'accepts' - works with ANY trigger data
    },
    {
      id: 'http_webhook',
      name: 'HTTP Webhook',
      description: 'Send HTTP request to any external service with trigger data',
      actionType: 'WEBHOOK',
      configSchema: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: 'Target URL - use {{variableName}} for trigger data',
            format: 'uri',
            placeholder: 'https://api.example.com/notify?temp={{temperature}}',
          },
          method: {
            type: 'string',
            description: 'HTTP method',
            enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
            default: 'POST',
          },
          headers: {
            type: 'object',
            description: 'Request headers (key-value pairs)',
            additionalProperties: { type: 'string' },
          },
          body: {
            type: 'object',
            description: 'Request body - use {{variableName}} for trigger data',
            additionalProperties: true,
            placeholder: '{ "message": "{{condition}} at {{location}}" }',
          },
          timeout: {
            type: 'number',
            description: 'Request timeout in milliseconds',
            default: 10000,
            minimum: 1000,
            maximum: 60000,
          },
        },
        required: ['url'],
      },
      // No 'accepts' - works with ANY trigger data
    },
    {
      id: 'send_telegram',
      name: 'Send Telegram Message',
      description: 'Send a Telegram message via bot (requires TELEGRAM_BOT_TOKEN in .env)',
      actionType: 'NOTIFY',
      configSchema: {
        type: 'object',
        properties: {
          message: {
            type: 'string',
            description: 'Message text - use {{variableName}} for trigger data. Supports Markdown.',
            placeholder: '*Alert!*\nTemperature: {{temperature}}°C\nLocation: {{location}}',
          },
          chatId: {
            type: 'string',
            description:
              'Telegram Chat ID (optional - uses TELEGRAM_CHAT_ID from .env if not provided)',
          },
        },
        required: ['message'],
      },
      // No 'accepts' - works with ANY trigger data
    },
    {
      id: 'send_discord',
      name: 'Send Discord Message',
      description: 'Send a message to Discord channel (uses Bot if configured, otherwise webhook)',
      actionType: 'NOTIFY',
      configSchema: {
        type: 'object',
        properties: {
          message: {
            type: 'string',
            description: 'Message text - use {{variableName}} for trigger data',
            placeholder: '**Alert!** Temperature: {{temperature}}°C in {{location}}',
          },
          channelId: {
            type: 'string',
            description: 'Discord channel ID (for bot mode - get from /api/discord/channels)',
          },
          webhookUrl: {
            type: 'string',
            description: 'Discord webhook URL (fallback if bot not configured)',
            format: 'uri',
          },
          username: {
            type: 'string',
            description: 'Bot username (webhook mode only)',
            default: 'RuleX Bot',
          },
        },
        required: ['message'],
      },
    },
    {
      id: 'send_slack',
      name: 'Send Slack Message',
      description: 'Send a message to Slack channel (uses Bot if configured, otherwise webhook)',
      actionType: 'NOTIFY',
      configSchema: {
        type: 'object',
        properties: {
          message: {
            type: 'string',
            description: 'Message text - use {{variableName}} for trigger data',
            placeholder: '*Alert!* Temperature: {{temperature}}°C in {{location}}',
          },
          channelId: {
            type: 'string',
            description: 'Slack channel ID (for bot mode - get from /api/slack/channels)',
          },
          webhookUrl: {
            type: 'string',
            description: 'Slack webhook URL (fallback if bot not configured)',
            format: 'uri',
          },
          username: {
            type: 'string',
            description: 'Bot username (webhook mode only)',
            default: 'RuleX Bot',
          },
        },
        required: ['message'],
      },
    },
  ],

  /**
   * Execute an action
   * @param {string} actionId - Action ID
   * @param {Object} config - Action configuration
   * @param {Object} ingredients - Data from trigger
   * @returns {Promise<Object>} Action result
   */
  async executeAction(actionId, config, ingredients) {
    logger.debug({ actionId, config }, 'Executing notification action');

    switch (actionId) {
      case 'send_email':
        return await this.sendEmailAction(config, ingredients);
      case 'http_webhook':
        return await this.sendWebhookAction(config, ingredients);
      case 'send_telegram':
        return await this.sendTelegramAction(config, ingredients);
      case 'send_discord':
        return await this.sendDiscordAction(config, ingredients);
      case 'send_slack':
        return await this.sendSlackAction(config, ingredients);
      default:
        throw new Error(`Unknown action: ${actionId}`);
    }
  },

  /**
   * Send email action
   * @param {Object} config - Action config
   * @param {Object} ingredients - Data from trigger
   * @returns {Promise<Object>}
   */
  async sendEmailAction(config, ingredients) {
    const { to, subject, body, isHtml = false } = config;

    // Prepare data for template substitution
    const data = {
      ...ingredients,
      timestamp: ingredients.timestamp || new Date().toISOString(),
      triggerName: ingredients.triggerName || 'Unknown Trigger',
    };

    const result = await sendEmail({
      to,
      subject,
      body,
      isHtml,
      data,
    });

    return result;
  },

  /**
   * Send webhook action
   * @param {Object} config - Action config
   * @param {Object} ingredients - Data from trigger
   * @returns {Promise<Object>}
   */
  async sendWebhookAction(config, ingredients) {
    const { url, method = 'POST', headers = {}, body, timeout = 10000 } = config;

    // Prepare data for template substitution - pass ALL trigger data
    const data = {
      ...ingredients,
      timestamp: ingredients.timestamp || new Date().toISOString(),
    };

    // If no body provided for POST, send all ingredients as JSON
    const requestBody = body || (method === 'POST' ? ingredients : undefined);

    const result = await sendWebhook({
      url,
      method,
      headers,
      body: requestBody,
      timeout,
      data,
    });

    return result;
  },

  /**
   * Send Telegram message action
   * @param {Object} config - Action config
   * @param {Object} ingredients - Data from trigger
   * @returns {Promise<Object>}
   */
  async sendTelegramAction(config, ingredients) {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = config.chatId || process.env.TELEGRAM_CHAT_ID;

    if (!botToken) {
      return {
        success: false,
        error: 'TELEGRAM_BOT_TOKEN not configured in .env',
      };
    }

    if (!chatId) {
      return {
        success: false,
        error: 'Chat ID not provided and TELEGRAM_CHAT_ID not configured in .env',
      };
    }

    // Prepare data for template substitution
    const data = {
      ...ingredients,
      timestamp: ingredients.timestamp || new Date().toISOString(),
    };

    const result = await sendWebhook({
      url: `https://api.telegram.org/bot${botToken}/sendMessage`,
      method: 'POST',
      body: {
        chat_id: chatId,
        text: config.message,
        parse_mode: 'Markdown',
      },
      data,
    });

    return result;
  },

  /**
   * Send Discord message action
   * Uses Bot API if channelId provided and bot configured, otherwise falls back to webhook
   * @param {Object} config - Action config
   * @param {Object} ingredients - Data from trigger
   * @returns {Promise<Object>}
   */
  async sendDiscordAction(config, ingredients) {
    // Prepare data for template substitution
    const data = {
      ...ingredients,
      timestamp: ingredients.timestamp || new Date().toISOString(),
    };

    // Process message template
    const message = processTemplate(config.message, data);

    // Try Bot API if channelId provided and bot configured
    if (config.channelId && discordBot.isConfigured()) {
      return await discordBot.sendMessage(config.channelId, message);
    }

    // Fall back to webhook
    const webhookUrl = config.webhookUrl || process.env.DISCORD_WEBHOOK_URL;

    if (!webhookUrl) {
      return {
        success: false,
        error:
          'No channelId with bot token, and no webhook URL configured. Either provide channelId (with DISCORD_BOT_TOKEN in .env) or webhookUrl.',
      };
    }

    const body = {
      content: config.message,
      username: config.username || 'RuleX Bot',
    };

    if (config.avatarUrl) {
      body.avatar_url = config.avatarUrl;
    }

    const result = await sendWebhook({
      url: webhookUrl,
      method: 'POST',
      body,
      data,
    });

    return result;
  },

  /**
   * Send Slack message action
   * Uses Bot API if channelId provided and bot configured, otherwise falls back to webhook
   * @param {Object} config - Action config
   * @param {Object} ingredients - Data from trigger
   * @returns {Promise<Object>}
   */
  async sendSlackAction(config, ingredients) {
    // Prepare data for template substitution
    const data = {
      ...ingredients,
      timestamp: ingredients.timestamp || new Date().toISOString(),
    };

    // Process message template
    const message = processTemplate(config.message, data);

    // Try Bot API if channelId provided and bot configured
    if (config.channelId && slackBot.isConfigured()) {
      return await slackBot.sendMessage(config.channelId, message);
    }

    // Fall back to webhook
    const webhookUrl = config.webhookUrl || process.env.SLACK_WEBHOOK_URL;

    if (!webhookUrl) {
      return {
        success: false,
        error:
          'No channelId with bot token, and no webhook URL configured. Either provide channelId (with SLACK_BOT_TOKEN in .env) or webhookUrl.',
      };
    }

    const body = {
      text: config.message,
      username: config.username || 'RuleX Bot',
      icon_emoji: config.iconEmoji || ':robot_face:',
    };

    const result = await sendWebhook({
      url: webhookUrl,
      method: 'POST',
      body,
      data,
    });

    return result;
  },

  /**
   * Get Discord channels (for frontend dropdown)
   * @returns {Promise<Array>}
   */
  async getDiscordChannels() {
    if (!discordBot.isConfigured()) {
      return { success: false, error: 'DISCORD_BOT_TOKEN not configured', channels: [] };
    }
    try {
      const channels = await discordBot.getAllChannels();
      return { success: true, channels };
    } catch (error) {
      return { success: false, error: error.message, channels: [] };
    }
  },

  /**
   * Get Slack channels (for frontend dropdown)
   * @returns {Promise<Array>}
   */
  async getSlackChannels() {
    if (!slackBot.isConfigured()) {
      return { success: false, error: 'SLACK_BOT_TOKEN not configured', channels: [] };
    }
    try {
      const channels = await slackBot.getChannels();
      return { success: true, channels };
    } catch (error) {
      return { success: false, error: error.message, channels: [] };
    }
  },

  /**
   * Check if email is configured
   * @returns {boolean}
   */
  isEmailConfigured() {
    return isEmailConfigured();
  },

  /**
   * Check if Telegram is configured
   * @returns {boolean}
   */
  isTelegramConfigured() {
    return !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
  },

  /**
   * Check if Discord bot is configured
   * @returns {boolean}
   */
  isDiscordBotConfigured() {
    return discordBot.isConfigured();
  },

  /**
   * Check if Slack bot is configured
   * @returns {boolean}
   */
  isSlackBotConfigured() {
    return slackBot.isConfigured();
  },

  // Keep backward compatibility
  isDiscordConfigured() {
    return discordBot.isConfigured() || !!process.env.DISCORD_WEBHOOK_URL;
  },

  isSlackConfigured() {
    return slackBot.isConfigured() || !!process.env.SLACK_WEBHOOK_URL;
  },

  /**
   * Initialize the service
   */
  async initialize() {
    // Initialize email transporter if configured
    initializeTransporter();

    logger.info(
      {
        emailConfigured: isEmailConfigured(),
        telegramConfigured: this.isTelegramConfigured(),
        discordBotConfigured: discordBot.isConfigured(),
        slackBotConfigured: slackBot.isConfigured(),
      },
      'Notification service initialized'
    );
  },

  /**
   * Shutdown the service
   */
  async shutdown() {
    closeTransporter();
    logger.info('Notification service shutdown');
  },
};
