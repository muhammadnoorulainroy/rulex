// Notification service - email, Telegram, Discord, Slack

const BaseService = require('../../core/BaseService');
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

class NotificationService extends BaseService {
  constructor() {
    super({
      id: 'notification',
      name: 'Notification Service',
      description: 'Sends notifications via Email, Telegram, Discord, and Slack',
      serviceType: 'NOTIFICATION',
      protocol: 'HTTP',
    });

    this.triggers = [];
    this.actions = [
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
              format: 'template',
            },
            body: {
              type: 'string',
              description:
                'Email body - use {{variableName}} for trigger data. Available variables depend on the trigger.',
              placeholder: 'Your custom message with {{any}} {{trigger}} {{variables}}',
              format: 'template-multiline',
            },
            isHtml: {
              type: 'boolean',
              description: 'Send as HTML email',
              default: false,
            },
          },
          required: ['to', 'subject', 'body'],
        },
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
              format: 'template-multiline',
            },
            chatId: {
              type: 'string',
              description:
                'Telegram Chat ID (optional - uses TELEGRAM_CHAT_ID from .env if not provided)',
              hidden: true,
            },
          },
          required: ['message'],
        },
      },
      {
        id: 'send_discord',
        name: 'Send Discord Message',
        description: 'Send a message to Discord channel (uses Bot if configured, otherwise webhook)',
        actionType: 'NOTIFY',
        channelType: 'discord',
        configSchema: {
          type: 'object',
          properties: {
            message: {
              type: 'string',
              description: 'Message text - use {{variableName}} for trigger data',
              placeholder: '**Alert!** Temperature: {{temperature}}°C in {{location}}',
              format: 'template-multiline',
            },
            channelId: {
              type: 'string',
              description: 'Discord channel ID (for bot mode - get from /api/discord/channels)',
              hidden: true,
            },
            webhookUrl: {
              type: 'string',
              description: 'Discord webhook URL (fallback if bot not configured)',
              format: 'uri',
              hidden: true,
            },
            username: {
              type: 'string',
              description: 'Bot username (webhook mode only)',
              default: 'RuleX Bot',
              hidden: true,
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
        channelType: 'slack',
        configSchema: {
          type: 'object',
          properties: {
            message: {
              type: 'string',
              description: 'Message text - use {{variableName}} for trigger data',
              placeholder: '*Alert!* Temperature: {{temperature}}°C in {{location}}',
              format: 'template-multiline',
            },
            channelId: {
              type: 'string',
              description: 'Slack channel ID (for bot mode - get from /api/slack/channels)',
              hidden: true,
            },
            webhookUrl: {
              type: 'string',
              description: 'Slack webhook URL (fallback if bot not configured)',
              format: 'uri',
              hidden: true,
            },
            username: {
              type: 'string',
              description: 'Bot username (webhook mode only)',
              default: 'RuleX Bot',
              hidden: true,
            },
          },
          required: ['message'],
        },
      },
    ];
  }

  async executeAction(actionId, config, ingredients) {
    logger.debug({ actionId, config }, 'Executing notification action');

    switch (actionId) {
      case 'send_email':
        return await this.sendEmailAction(config, ingredients);
      case 'send_telegram':
        return await this.sendTelegramAction(config, ingredients);
      case 'send_discord':
        return await this.sendDiscordAction(config, ingredients);
      case 'send_slack':
        return await this.sendSlackAction(config, ingredients);
      default:
        throw new Error(`Unknown action: ${actionId}`);
    }
  }

  async sendEmailAction(config, ingredients) {
    const { to, subject, body, isHtml = false } = config;

    const data = {
      ...ingredients,
      timestamp: ingredients.timestamp || new Date().toISOString(),
      triggerName: ingredients.triggerName || 'Unknown Trigger',
    };

    logger.debug({ config, ingredients, data }, 'Email action - sending with data');

    const result = await sendEmail({
      to,
      subject,
      body,
      isHtml,
      data,
    });

    return result;
  }

  async sendTelegramAction(config, ingredients) {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = config.chatId || process.env.TELEGRAM_CHAT_ID;

    if (!botToken) {
      return { success: false, error: 'TELEGRAM_BOT_TOKEN not configured in .env' };
    }

    if (!chatId) {
      return {
        success: false,
        error: 'Chat ID not provided and TELEGRAM_CHAT_ID not configured in .env',
      };
    }

    const data = {
      ...ingredients,
      timestamp: ingredients.timestamp || new Date().toISOString(),
    };

    logger.debug({ config, ingredients, data }, 'Telegram action - before processTemplate');
    const message = processTemplate(config.message, data);
    logger.debug(
      { originalMessage: config.message, processedMessage: message, dataKeys: Object.keys(data) },
      'Telegram action - after processTemplate'
    );

    const result = await sendWebhook({
      url: `https://api.telegram.org/bot${botToken}/sendMessage`,
      method: 'POST',
      body: {
        chat_id: chatId,
        text: message,
        parse_mode: 'Markdown',
      },
      data,
    });

    return result;
  }

  async sendDiscordAction(config, ingredients) {
    const data = {
      ...ingredients,
      timestamp: ingredients.timestamp || new Date().toISOString(),
    };

    logger.debug({ config, ingredients, data }, 'Discord action - before processTemplate');
    const message = processTemplate(config.message, data);
    logger.debug(
      { originalMessage: config.message, processedMessage: message, dataKeys: Object.keys(data) },
      'Discord action - after processTemplate'
    );

    const channelId = config.channelId || process.env.DISCORD_DEFAULT_CHANNEL;

    if (channelId && discordBot.isConfigured()) {
      const result = await discordBot.sendMessage(channelId, message);
      if (!result.success) {
        throw new Error(result.error || 'Discord bot message failed');
      }
      return result;
    }

    const webhookUrl = config.webhookUrl || process.env.DISCORD_WEBHOOK_URL;

    if (!webhookUrl) {
      throw new Error(
        'Discord not configured. Set DISCORD_BOT_TOKEN + DISCORD_DEFAULT_CHANNEL, or DISCORD_WEBHOOK_URL in .env'
      );
    }

    const body = {
      content: message,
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
  }

  async sendSlackAction(config, ingredients) {
    const data = {
      ...ingredients,
      timestamp: ingredients.timestamp || new Date().toISOString(),
    };

    logger.info(
      {
        configKeys: Object.keys(config),
        ingredientKeys: Object.keys(ingredients),
        dataKeys: Object.keys(data),
      },
      'Slack action - before processTemplate'
    );
    const message = processTemplate(config.message, data);
    logger.info(
      {
        originalMessage: config.message.substring(0, 100),
        processedMessage: message.substring(0, 100),
        hasAllKeys: ['temperature', 'tempMin', 'tempMax', 'condition', 'location'].every(
          (k) => k in data
        ),
      },
      'Slack action - after processTemplate'
    );

    const channelId = config.channelId || process.env.SLACK_DEFAULT_CHANNEL;

    if (channelId && slackBot.isConfigured()) {
      const result = await slackBot.sendMessage(channelId, message);
      if (!result.success) {
        throw new Error(result.error || 'Slack bot message failed');
      }
      return result;
    }

    const webhookUrl = config.webhookUrl || process.env.SLACK_WEBHOOK_URL;

    if (!webhookUrl) {
      throw new Error(
        'Slack not configured. Set SLACK_BOT_TOKEN + SLACK_DEFAULT_CHANNEL, or SLACK_WEBHOOK_URL in .env'
      );
    }

    const body = {
      text: message,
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
  }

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
  }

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
  }

  isEmailConfigured() {
    return isEmailConfigured();
  }

  isTelegramConfigured() {
    return !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
  }

  isDiscordBotConfigured() {
    return discordBot.isConfigured();
  }

  isSlackBotConfigured() {
    return slackBot.isConfigured();
  }

  isDiscordConfigured() {
    return discordBot.isConfigured() || !!process.env.DISCORD_WEBHOOK_URL;
  }

  isSlackConfigured() {
    return slackBot.isConfigured() || !!process.env.SLACK_WEBHOOK_URL;
  }

  async initialize() {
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
  }

  async shutdown() {
    closeTransporter();
    logger.info('Notification service shutdown');
  }
}

module.exports = new NotificationService();
