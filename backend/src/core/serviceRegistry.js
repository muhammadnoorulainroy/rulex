// Service registry: discovers and manages plugin services

const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');
const { validateService } = require('./interfaces');

class ServiceRegistry {
  constructor() {
    this.services = new Map();
    this.initialized = false;
    this.validationEnabled = true;
  }

  register(service, options = {}) {
    if (!service.id) {
      throw new Error('Service must have an id');
    }

    if (this.validationEnabled && !options.skipValidation) {
      const validation = validateService(service);

      for (const warning of validation.warnings) {
        logger.warn(warning);
      }

      if (!validation.valid) {
        const errorMsg = `Service validation failed:\n${validation.errors.join('\n')}`;
        logger.error(
          { serviceId: service.id, errors: validation.errors },
          'Service validation failed'
        );
        throw new Error(errorMsg);
      }
    }

    this.services.set(service.id, service);
    logger.info({ serviceId: service.id, name: service.name }, 'Service registered');
  }

  setValidationEnabled(enabled) {
    this.validationEnabled = enabled;
  }

  autoDiscover(servicesPath) {
    if (!fs.existsSync(servicesPath)) {
      logger.warn({ servicesPath }, 'Services directory not found');
      return;
    }

    const entries = fs.readdirSync(servicesPath, { withFileTypes: true });

    for (const entry of entries) {
      if (entry.isDirectory()) {
        const servicePath = path.join(servicesPath, entry.name, 'index.js');

        if (fs.existsSync(servicePath)) {
          try {
            const serviceExport = require(servicePath);
            // Support both single service and array of services
            const services = Array.isArray(serviceExport) ? serviceExport : [serviceExport];
            for (const service of services) {
              this.register(service);
            }
          } catch (error) {
            logger.error(
              {
                service: entry.name,
                error: error.message,
              },
              'Failed to load service'
            );
          }
        }
      }
    }

    logger.info({ count: this.services.size }, 'Service auto-discovery completed');
  }

  async initializeAll() {
    if (this.initialized) {
      return;
    }

    for (const [id, service] of this.services) {
      if (typeof service.initialize === 'function') {
        try {
          await service.initialize();
          logger.info({ serviceId: id }, 'Service initialized');
        } catch (error) {
          logger.error(
            {
              serviceId: id,
              error: error.message,
            },
            'Failed to initialize service'
          );
        }
      }
    }

    this.initialized = true;
  }

  async shutdownAll() {
    for (const [id, service] of this.services) {
      if (typeof service.shutdown === 'function') {
        try {
          await service.shutdown();
          logger.info({ serviceId: id }, 'Service shutdown');
        } catch (error) {
          logger.error(
            {
              serviceId: id,
              error: error.message,
            },
            'Failed to shutdown service'
          );
        }
      }
    }

    this.initialized = false;
  }

  getService(idOrName) {
    const byId = this.services.get(idOrName);
    if (byId) return byId;

    // DB service name may differ from registry id (e.g. "weather service" → "weather")
    const lower = idOrName.toLowerCase();
    for (const svc of this.services.values()) {
      if (svc.name && svc.name.toLowerCase() === lower) return svc;
    }
    return undefined;
  }

  getAllServices() {
    return Array.from(this.services.values());
  }

  getAllServicesForAPI() {
    return Array.from(this.services.values()).map((service) => ({
      id: service.id,
      name: service.name,
      description: service.description,
      serviceType: service.serviceType,
      protocol: service.protocol,
      triggerCount: service.triggers?.length || 0,
      actionCount: service.actions?.length || 0,
    }));
  }

  getAllTriggers() {
    const allTriggers = [];

    for (const service of this.services.values()) {
      if (service.triggers && Array.isArray(service.triggers)) {
        for (const trigger of service.triggers) {
          allTriggers.push({
            ...trigger,
            serviceId: service.id,
            serviceName: service.name,
          });
        }
      }
    }

    return allTriggers;
  }

  getAllActions() {
    const allActions = [];

    for (const service of this.services.values()) {
      if (service.actions && Array.isArray(service.actions)) {
        for (const action of service.actions) {
          allActions.push({
            ...action,
            serviceId: service.id,
            serviceName: service.name,
          });
        }
      }
    }

    return allActions;
  }

  getTrigger(serviceId, triggerId) {
    const service = this.services.get(serviceId);
    if (!service || !service.triggers) {
      return undefined;
    }
    return service.triggers.find((t) => t.id === triggerId);
  }

  getAction(serviceId, actionId) {
    const service = this.services.get(serviceId);
    if (!service || !service.actions) {
      return undefined;
    }
    return service.actions.find((a) => a.id === actionId);
  }
}

module.exports = new ServiceRegistry();
