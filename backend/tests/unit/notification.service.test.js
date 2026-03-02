/**
 * Notification Service - Characterization Tests
 *
 * Tests action execution behavior:
 * - Template variable processing ({{variableName}} replacement)
 * - Routing to correct notification backend
 * - Configuration validation
 */

jest.mock('../../src/utils/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
}));

jest.mock('../../src/services/notification/emailClient', () => ({
  initializeTransporter: jest.fn(),
  sendEmail: jest.fn(),
  closeTransporter: jest.fn(),
  isConfigured: jest.fn(),
}));

jest.mock('../../src/services/notification/webhookClient', () => {
  const actual = jest.requireActual('../../src/services/notification/webhookClient');
  return {
    processTemplate: actual.processTemplate,
    sendWebhook: jest.fn(),
  };
});

jest.mock('../../src/services/notification/discordBot', () => ({
  isConfigured: jest.fn(),
  sendMessage: jest.fn(),
  getAllChannels: jest.fn(),
}));

jest.mock('../../src/services/notification/slackBot', () => ({
  isConfigured: jest.fn(),
  sendMessage: jest.fn(),
  getChannels: jest.fn(),
}));

const notificationService = require('../../src/services/notification');
const { sendEmail } = require('../../src/services/notification/emailClient');
const { sendWebhook } = require('../../src/services/notification/webhookClient');
const discordBot = require('../../src/services/notification/discordBot');
const slackBot = require('../../src/services/notification/slackBot');

describe('Notification Service', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    sendWebhook.mockResolvedValue({ success: true });
    sendEmail.mockResolvedValue({ success: true });
    discordBot.isConfigured.mockReturnValue(false);
    slackBot.isConfigured.mockReturnValue(false);
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('Service Definition', () => {
    it('should have correct metadata', () => {
      expect(notificationService.id).toBe('notification');
      expect(notificationService.name).toBe('Notification Service');
      expect(notificationService.serviceType).toBe('NOTIFICATION');
    });

    it('should have no triggers', () => {
      expect(notificationService.triggers).toHaveLength(0);
    });

    it('should have 4 actions', () => {
      expect(notificationService.actions).toHaveLength(4);
    });

    it('should define send_email, send_telegram, send_discord, send_slack actions', () => {
      const ids = notificationService.actions.map((a) => a.id);
      expect(ids).toEqual(['send_email', 'send_telegram', 'send_discord', 'send_slack']);
    });

    it('should have configSchema for all actions', () => {
      for (const action of notificationService.actions) {
        expect(action.configSchema).toBeDefined();
        expect(action.configSchema.type).toBe('object');
      }
    });
  });

  describe('executeAction routing', () => {
    it('should throw for unknown action ID', async () => {
      await expect(
        notificationService.executeAction('send_sms', {}, {})
      ).rejects.toThrow('Unknown action');
    });
  });

  describe('send_telegram', () => {
    it('should process template variables in message', async () => {
      process.env.TELEGRAM_BOT_TOKEN = 'test-token';
      process.env.TELEGRAM_CHAT_ID = '12345';

      await notificationService.executeAction(
        'send_telegram',
        { message: 'Temperature is {{temperature}} in {{zone}}' },
        { temperature: 25.5, zone: 'Living Room' }
      );

      expect(sendWebhook).toHaveBeenCalledTimes(1);
      const callArgs = sendWebhook.mock.calls[0][0];
      expect(callArgs.body.text).toBe('Temperature is 25.5 in Living Room');
    });

    it('should keep unresolved variables as-is', async () => {
      process.env.TELEGRAM_BOT_TOKEN = 'test-token';
      process.env.TELEGRAM_CHAT_ID = '12345';

      await notificationService.executeAction(
        'send_telegram',
        { message: 'Value: {{unknown}}' },
        { temperature: 25 }
      );

      const callArgs = sendWebhook.mock.calls[0][0];
      expect(callArgs.body.text).toBe('Value: {{unknown}}');
    });

    it('should use chatId from config over env', async () => {
      process.env.TELEGRAM_BOT_TOKEN = 'test-token';
      process.env.TELEGRAM_CHAT_ID = 'env-chat-id';

      await notificationService.executeAction(
        'send_telegram',
        { message: 'test', chatId: 'config-chat-id' },
        {}
      );

      const callArgs = sendWebhook.mock.calls[0][0];
      expect(callArgs.body.chat_id).toBe('config-chat-id');
    });

    it('should fall back to env chatId when not in config', async () => {
      process.env.TELEGRAM_BOT_TOKEN = 'test-token';
      process.env.TELEGRAM_CHAT_ID = 'env-chat-id';

      await notificationService.executeAction('send_telegram', { message: 'test' }, {});

      const callArgs = sendWebhook.mock.calls[0][0];
      expect(callArgs.body.chat_id).toBe('env-chat-id');
    });

    it('should fail when bot token is missing', async () => {
      delete process.env.TELEGRAM_BOT_TOKEN;

      const result = await notificationService.executeAction(
        'send_telegram',
        { message: 'test' },
        {}
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('TELEGRAM_BOT_TOKEN');
    });

    it('should fail when chat ID is missing from both config and env', async () => {
      process.env.TELEGRAM_BOT_TOKEN = 'test-token';
      delete process.env.TELEGRAM_CHAT_ID;

      const result = await notificationService.executeAction(
        'send_telegram',
        { message: 'test' },
        {}
      );

      expect(result.success).toBe(false);
    });

    it('should use Markdown parse mode for Telegram', async () => {
      process.env.TELEGRAM_BOT_TOKEN = 'test-token';
      process.env.TELEGRAM_CHAT_ID = '12345';

      await notificationService.executeAction(
        'send_telegram',
        { message: '*bold* message' },
        {}
      );

      const callArgs = sendWebhook.mock.calls[0][0];
      expect(callArgs.body.parse_mode).toBe('Markdown');
    });
  });

  describe('send_email', () => {
    it('should call sendEmail with processed template', async () => {
      await notificationService.executeAction(
        'send_email',
        {
          to: 'user@example.com',
          subject: 'Alert: {{condition}}',
          body: 'Temp is {{temperature}}',
        },
        { condition: 'High Temp', temperature: 35 }
      );

      expect(sendEmail).toHaveBeenCalledTimes(1);
      const callArgs = sendEmail.mock.calls[0][0];
      expect(callArgs.to).toBe('user@example.com');
      expect(callArgs.subject).toBe('Alert: {{condition}}');
      expect(callArgs.body).toBe('Temp is {{temperature}}');
      expect(callArgs.data.condition).toBe('High Temp');
      expect(callArgs.data.temperature).toBe(35);
    });
  });

  describe('send_discord', () => {
    it('should use bot when configured and channelId provided', async () => {
      discordBot.isConfigured.mockReturnValue(true);
      discordBot.sendMessage.mockResolvedValue({ success: true });

      await notificationService.executeAction(
        'send_discord',
        { message: 'Alert: {{temperature}}', channelId: 'ch-123' },
        { temperature: 30 }
      );

      expect(discordBot.sendMessage).toHaveBeenCalledWith('ch-123', 'Alert: 30');
    });

    it('should fall back to webhook when bot not configured', async () => {
      discordBot.isConfigured.mockReturnValue(false);
      process.env.DISCORD_WEBHOOK_URL = 'https://discord.com/webhook/test';

      await notificationService.executeAction(
        'send_discord',
        { message: 'Alert: {{temperature}}' },
        { temperature: 30 }
      );

      expect(sendWebhook).toHaveBeenCalledTimes(1);
      const callArgs = sendWebhook.mock.calls[0][0];
      expect(callArgs.url).toBe('https://discord.com/webhook/test');
    });

    it('should throw when neither bot nor webhook is configured', async () => {
      discordBot.isConfigured.mockReturnValue(false);
      delete process.env.DISCORD_WEBHOOK_URL;
      delete process.env.DISCORD_DEFAULT_CHANNEL;

      await expect(
        notificationService.executeAction('send_discord', { message: 'test' }, {})
      ).rejects.toThrow('Discord not configured');
    });
  });

  describe('send_slack', () => {
    it('should use bot when configured and channelId provided', async () => {
      slackBot.isConfigured.mockReturnValue(true);
      slackBot.sendMessage.mockResolvedValue({ success: true });

      await notificationService.executeAction(
        'send_slack',
        { message: 'Temp: {{temperature}}', channelId: 'C123' },
        { temperature: 25 }
      );

      expect(slackBot.sendMessage).toHaveBeenCalledWith('C123', 'Temp: 25');
    });

    it('should fall back to webhook when bot not configured', async () => {
      slackBot.isConfigured.mockReturnValue(false);
      process.env.SLACK_WEBHOOK_URL = 'https://hooks.slack.com/test';

      await notificationService.executeAction(
        'send_slack',
        { message: 'Alert' },
        {}
      );

      expect(sendWebhook).toHaveBeenCalledTimes(1);
    });

    it('should throw when neither bot nor webhook is configured', async () => {
      slackBot.isConfigured.mockReturnValue(false);
      delete process.env.SLACK_WEBHOOK_URL;
      delete process.env.SLACK_DEFAULT_CHANNEL;

      await expect(
        notificationService.executeAction('send_slack', { message: 'test' }, {})
      ).rejects.toThrow('Slack not configured');
    });
  });

  describe('Template Processing (processTemplate)', () => {
    it('should replace simple variables', async () => {
      process.env.TELEGRAM_BOT_TOKEN = 'test-token';
      process.env.TELEGRAM_CHAT_ID = '12345';

      await notificationService.executeAction(
        'send_telegram',
        { message: '{{zone}} is at {{temperature}} degrees' },
        { zone: 'Kitchen', temperature: 22 }
      );

      const callArgs = sendWebhook.mock.calls[0][0];
      expect(callArgs.body.text).toBe('Kitchen is at 22 degrees');
    });

    it('should handle multiple occurrences of same variable', async () => {
      process.env.TELEGRAM_BOT_TOKEN = 'test-token';
      process.env.TELEGRAM_CHAT_ID = '12345';

      await notificationService.executeAction(
        'send_telegram',
        { message: '{{zone}}: {{temperature}} (zone: {{zone}})' },
        { zone: 'Room', temperature: 20 }
      );

      const callArgs = sendWebhook.mock.calls[0][0];
      expect(callArgs.body.text).toBe('Room: 20 (zone: Room)');
    });

    it('should add timestamp to ingredients if not present', async () => {
      process.env.TELEGRAM_BOT_TOKEN = 'test-token';
      process.env.TELEGRAM_CHAT_ID = '12345';

      await notificationService.executeAction(
        'send_telegram',
        { message: 'At {{timestamp}}' },
        {}
      );

      const callArgs = sendWebhook.mock.calls[0][0];
      expect(callArgs.body.text).not.toBe('At {{timestamp}}');
      expect(callArgs.body.text).toMatch(/^At \d{4}-/);
    });
  });
});
