# RuleX API Documentation

Base URL: `http://localhost:3000/api`

## Table of Contents

- [Overview](#overview)
- [Authentication](#authentication)
- [Response Format](#response-format)
- [Rules API](#rules-api)
- [Services API](#services-api)
- [Weather API](#weather-api)
- [Sensors API](#sensors-api)
- [Heating API](#heating-api)
- [Scheduler API](#scheduler-api)
- [Admin API](#admin-api)
- [WebSocket Events](#websocket-events)
- [Extending Services](#extending-services)
- [Error Handling](#error-handling)

---

## Overview

RuleX provides a RESTful API for managing IoT automation rules. The API follows standard HTTP conventions and returns JSON responses.

### API Versioning

Currently, all endpoints are unversioned. Future versions will use path-based versioning (e.g., `/api/v2/rules`).

---

## Authentication

Authentication is not currently implemented. All endpoints are publicly accessible. Future versions will support JWT-based authentication.

---

## Response Format

### Success Response

```json
{
  "success": true,
  "data": { ... },
  "message": "Optional success message"
}
```

### Error Response

```json
{
  "success": false,
  "error": {
    "message": "Error description",
    "code": "ERROR_CODE"
  }
}
```

### Paginated Response

```json
{
  "success": true,
  "data": [ ... ],
  "count": 10,
  "total": 100,
  "page": 1,
  "limit": 10,
  "totalPages": 10
}
```

---

## Rules API

Base path: `/api/rules`

### List All Rules

```
GET /api/rules
```

Query Parameters:
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| page | number | 1 | Page number |
| limit | number | 10 | Items per page (max: 100) |
| isActive | boolean | - | Filter by active status |
| search | string | - | Search by rule name |
| sortBy | string | createdAt | Sort field |
| sortOrder | string | desc | Sort order (asc/desc) |

Response:
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "ruleName": "Morning Weather Alert",
      "description": "Send weather report every morning",
      "isActive": true,
      "priority": 1,
      "createdAt": "2026-03-01T10:00:00Z",
      "updatedAt": "2026-03-01T10:00:00Z",
      "triggers": [...],
      "actions": [...]
    }
  ],
  "count": 10,
  "total": 50,
  "page": 1,
  "limit": 10,
  "totalPages": 5
}
```

### Get Rule by ID

```
GET /api/rules/:id
```

Response:
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "ruleName": "Morning Weather Alert",
    "description": "Send weather report every morning",
    "isActive": true,
    "priority": 1,
    "triggers": [
      {
        "triggerId": "uuid",
        "triggerConfig": { "time": "08:00" },
        "logicalOperator": "AND",
        "triggerOrder": 0,
        "trigger": {
          "id": "uuid",
          "triggerName": "daily",
          "triggerType": "SCHEDULED",
          "service": { "serviceName": "Time Service" }
        }
      }
    ],
    "actions": [
      {
        "actionId": "uuid",
        "actionConfig": { "to": "user@example.com", "subject": "Weather" },
        "executionOrder": 0,
        "action": {
          "id": "uuid",
          "actionName": "send_email",
          "actionType": "NOTIFY",
          "service": { "serviceName": "Notification Service" }
        }
      }
    ]
  }
}
```

### Create Rule

```
POST /api/rules
```

Request Body:
```json
{
  "ruleName": "Temperature Alert",
  "description": "Alert when temperature exceeds threshold",
  "isActive": true,
  "priority": 1,
  "triggers": [
    {
      "triggerId": "uuid",
      "triggerConfig": {
        "operator": "gt",
        "value": 30,
        "location": { "lat": 45.4397, "lon": 4.3872, "name": "Saint-Etienne" }
      },
      "logicalOperator": "AND",
      "triggerOrder": 0
    }
  ],
  "actions": [
    {
      "actionId": "uuid",
      "actionConfig": {
        "to": "admin@example.com",
        "subject": "High Temperature Alert",
        "body": "Temperature is {{temperature}} degrees in {{location}}"
      },
      "executionOrder": 0
    }
  ]
}
```

Validation Rules:
- `ruleName`: Required, 3-150 characters
- `triggers`: Required, at least one trigger
- `actions`: Required, at least one action
- `priority`: 0-5 (default: 0)

Response: `201 Created`
```json
{
  "success": true,
  "data": { ... },
  "message": "Rule created successfully"
}
```

### Update Rule

```
PUT /api/rules/:id
```

Request Body: Same as Create (all fields optional)

Response:
```json
{
  "success": true,
  "data": { ... },
  "message": "Rule updated successfully"
}
```

### Delete Rule

```
DELETE /api/rules/:id
```

Response: `204 No Content`

### Toggle Rule Status

```
PATCH /api/rules/:id/toggle
```

Response:
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "isActive": false
  },
  "message": "Rule disabled successfully"
}
```

### Execute Rule Manually

```
POST /api/rules/:id/execute
```

Immediately executes a rule regardless of trigger conditions.

Response:
```json
{
  "success": true,
  "data": {
    "ruleId": "uuid",
    "status": "SUCCESS",
    "executionTimeMs": 245,
    "triggerData": { ... },
    "actionResults": [
      { "actionId": "send_email", "success": true }
    ]
  }
}
```

### Test Rule (Dry Run)

```
POST /api/rules/:id/test
```

Gathers trigger data without executing actions. No request body is required; the rule's stored trigger configuration is used.

Response:
```json
{
  "success": true,
  "data": {
    "ruleId": "uuid",
    "triggerData": {
      "temperature": 25,
      "humidity": 60,
      "location": "Saint-Etienne"
    },
    "wouldExecute": true
  }
}
```

### Get Rule Statistics

```
GET /api/rules/stats
```

Response:
```json
{
  "success": true,
  "data": {
    "total": 15,
    "active": 12,
    "inactive": 3,
    "byService": {
      "weather": 5,
      "time": 7,
      "sensor": 3
    }
  }
}
```

### Get All Executions

```
GET /api/rules/executions
```

Query Parameters:
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| limit | number | 100 | Max results (max: 500) |
| status | string | - | Filter by status (SUCCESS/FAILED/PENDING) |

Response:
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "ruleId": "uuid",
      "status": "SUCCESS",
      "executedAt": "2026-03-04T10:30:00Z",
      "executionTimeMs": 150,
      "triggerData": { ... },
      "actionResults": [ ... ],
      "rule": {
        "ruleName": "Morning Alert"
      }
    }
  ],
  "count": 50
}
```

### Get Recent Failures

```
GET /api/rules/executions/failures
```

Query Parameters:
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| limit | number | 20 | Max results (max: 100) |

### Get Rule Executions

```
GET /api/rules/:id/executions
```

Query Parameters:
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| limit | number | 50 | Max results (max: 200) |

### Get Rule Execution Stats

```
GET /api/rules/:id/executions/stats
```

Query Parameters:
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| days | number | 7 | Number of days to analyze |

Response:
```json
{
  "success": true,
  "data": {
    "total": 100,
    "successful": 95,
    "failed": 5,
    "successRate": 0.95,
    "avgExecutionTime": 180
  }
}
```

---

## Services API

Base path: `/api/services`

### List All Services

```
GET /api/services
```

Response:
```json
{
  "success": true,
  "data": [
    {
      "id": "weather",
      "name": "Weather Service",
      "description": "Weather data and triggers from OpenWeatherMap API",
      "serviceType": "WEATHER",
      "protocol": "HTTP",
      "triggerCount": 16,
      "actionCount": 0
    },
    {
      "id": "notification",
      "name": "Notification Service",
      "description": "Sends notifications via Email, Telegram, Discord, and Slack",
      "serviceType": "NOTIFICATION",
      "protocol": "HTTP",
      "triggerCount": 0,
      "actionCount": 4
    }
  ],
  "count": 6
}
```

### Get Service by ID

```
GET /api/services/:id
```

Response:
```json
{
  "success": true,
  "data": {
    "id": "weather",
    "name": "Weather Service",
    "description": "Weather data and triggers from OpenWeatherMap API",
    "serviceType": "WEATHER",
    "protocol": "HTTP",
    "triggers": [
      {
        "id": "temperature",
        "name": "Temperature Condition",
        "description": "Triggers when temperature meets a condition",
        "triggerType": "CONDITION",
        "configSchema": { ... },
        "ingredients": ["temperature", "humidity", "location"]
      }
    ],
    "actions": []
  }
}
```

### Get All Triggers

```
GET /api/services/triggers
```

Returns all available triggers from all services, enriched with database UUIDs.

Response:
```json
{
  "success": true,
  "data": [
    {
      "id": "temperature",
      "name": "Temperature Condition",
      "triggerType": "CONDITION",
      "serviceId": "weather",
      "serviceName": "Weather Service",
      "dbId": "uuid",
      "configSchema": { ... }
    }
  ],
  "count": 15
}
```

### Get All Actions

```
GET /api/services/actions
```

Returns all available actions from all services, enriched with database UUIDs.

Response:
```json
{
  "success": true,
  "data": [
    {
      "id": "send_email",
      "name": "Send Email",
      "actionType": "NOTIFY",
      "serviceId": "notification",
      "serviceName": "Notification Service",
      "dbId": "uuid",
      "configSchema": { ... }
    }
  ],
  "count": 10
}
```

### Get Slack Channels

```
GET /api/services/slack/channels
```

Requires `SLACK_BOT_TOKEN` environment variable.

Response:
```json
{
  "success": true,
  "data": [
    {
      "id": "C1234567890",
      "name": "general"
    }
  ],
  "count": 5
}
```

### Get Discord Channels

```
GET /api/services/discord/channels
```

Requires `DISCORD_BOT_TOKEN` environment variable.

Response:
```json
{
  "success": true,
  "data": [
    {
      "id": "123456789012345678",
      "name": "general",
      "guildName": "My Server"
    }
  ],
  "count": 10
}
```

---

## Weather API

Base path: `/api/weather`

### Get Current Weather

```
GET /api/weather/current
```

Query Parameters:
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| location | string | Config default | City name or "lat,lon" |

Response:
```json
{
  "success": true,
  "data": {
    "temperature": {
      "current": 18.5,
      "feelsLike": 17.2,
      "min": 15.0,
      "max": 22.0
    },
    "atmosphere": {
      "humidity": 65,
      "pressure": 1013
    },
    "wind": {
      "speed": 5.2,
      "direction": 180
    },
    "condition": {
      "main": "Clouds",
      "description": "scattered clouds"
    },
    "location": {
      "name": "Saint-Etienne",
      "country": "FR"
    },
    "sun": {
      "sunrise": "2026-03-04T07:15:00Z",
      "sunset": "2026-03-04T18:45:00Z"
    }
  }
}
```

### Get Weather Triggers

```
GET /api/weather/triggers
```

Response:
```json
{
  "success": true,
  "data": [
    {
      "id": "temperature",
      "name": "Temperature Condition",
      "triggerType": "CONDITION",
      "field": "temp",
      "configSchema": {
        "properties": {
          "operator": { "enum": ["gt", "lt", "gte", "lte", "eq"] },
          "value": { "type": "number" },
          "location": { "type": "object" }
        }
      }
    }
  ],
  "count": 16
}
```

### Evaluate Weather Trigger

```
POST /api/weather/evaluate
```

Request Body:
```json
{
  "triggerId": "temperature",
  "config": {
    "operator": "gt",
    "value": 20
  },
  "location": "Paris,FR"
}
```

Response:
```json
{
  "success": true,
  "data": {
    "triggerId": "temperature",
    "config": { "operator": "gt", "value": 20 },
    "location": "Paris,FR",
    "currentValue": 22.5,
    "result": true,
    "weatherData": { ... }
  }
}
```

### Geocode Location

```
GET /api/weather/geocode
```

Query Parameters:
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| location | string | Yes | Location to geocode |

Response:
```json
{
  "success": true,
  "data": {
    "lat": 45.4397,
    "lon": 4.3872,
    "name": "Saint-Etienne",
    "country": "FR"
  }
}
```

> **Note:** The weather service accepts both `lon` and `lng` for longitude in trigger configs.

### Get Cache Stats

```
GET /api/weather/cache/stats
```

Response:
```json
{
  "success": true,
  "data": {
    "hits": 150,
    "misses": 30,
    "keys": 5,
    "hitRate": 0.83
  }
}
```

### Get Polling Status

```
GET /api/weather/polling/status
```

Response:
```json
{
  "success": true,
  "data": {
    "enabled": true,
    "running": true,
    "intervalMinutes": 15,
    "lastPollAt": "2026-03-04T10:15:00Z",
    "nextPollAt": "2026-03-04T10:30:00Z",
    "activeRulesCount": 3
  }
}
```

### Trigger Manual Poll

```
POST /api/weather/polling/trigger
```

Response:
```json
{
  "success": true,
  "message": "Weather condition poll triggered",
  "data": {
    "rulesEvaluated": 3,
    "rulesFired": 1
  }
}
```

---

## Sensors API

Base path: `/api/sensors`

### Send Presence Data

```
POST /api/sensors/presence
```

Request Body:
```json
{
  "device_id": "esp32_001",
  "zone": "living_room",
  "detected": true
}
```

Response:
```json
{
  "success": true,
  "message": "Presence data received",
  "data": {
    "device_id": "esp32_001",
    "zone": "living_room",
    "present": true,
    "timestamp": "2026-03-04T10:30:00Z"
  }
}
```

### Send Temperature Data

```
POST /api/sensors/temperature
```

Request Body:
```json
{
  "device_id": "esp32_001",
  "temperature": 22.5,
  "unit": "celsius",
  "zone": "living_room"
}
```

Response:
```json
{
  "success": true,
  "message": "Temperature data received",
  "data": {
    "device_id": "esp32_001",
    "zone": "living_room",
    "temperature": 22.5,
    "unit": "celsius",
    "timestamp": "2026-03-04T10:30:00Z"
  }
}
```

### Send Humidity Data

```
POST /api/sensors/humidity
```

Request Body:
```json
{
  "device_id": "esp32_001",
  "humidity": 65,
  "zone": "living_room"
}
```

Response:
```json
{
  "success": true,
  "message": "Humidity data received",
  "data": {
    "device_id": "esp32_001",
    "zone": "living_room",
    "humidity": 65,
    "timestamp": "2026-03-04T10:30:00Z"
  }
}
```

### Send Combined Sensor Data

```
POST /api/sensors/data
```

Preferred endpoint for ESP32 devices. Accepts temperature, humidity, and presence in a single request. Also supports the legacy `sensor_type`/`value` format for backward compatibility.

Request Body:
```json
{
  "device_id": "esp32_001",
  "zone": "living_room",
  "temperature": 22.5,
  "humidity": 65,
  "present": true
}
```

> **Note:** The field `presenence` (common ESP32 firmware typo) is also accepted and treated as `present`.

Response:
```json
{
  "success": true,
  "message": "Sensor data received and rules evaluated",
  "data": {
    "device_id": "esp32_001",
    "zone": "living_room",
    "temperature": 22.5,
    "humidity": 65,
    "present": true,
    "timestamp": "2026-03-04T10:30:00Z"
  }
}
```

### Get Sensor Data History

```
GET /api/sensors/data
```

Query Parameters:
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| sensor_type | string | - | Filter by type (temperature/humidity/presence) |
| device_id | string | - | Filter by device |
| zone | string | - | Filter by zone |
| limit | number | 100 | Max results (max: 1000) |

Response:
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "dataType": "temperature",
      "value": 22.5,
      "unit": "celsius",
      "timestamp": "2026-03-04T10:30:00Z",
      "rawPayload": {
        "device_id": "esp32_001",
        "zone": "living_room"
      }
    }
  ],
  "count": 50
}
```

---

## Heating API

Base path: `/api/heating`

### Get Configured Rooms

```
GET /api/heating/rooms
```

Response:
```json
{
  "success": true,
  "connected": true,
  "count": 2,
  "rooms": [
    {
      "id": "2ET/230",
      "storey": "2ET",
      "room": "230"
    },
    {
      "id": "2ET/232",
      "storey": "2ET",
      "room": "232"
    }
  ]
}
```

### Get Setpoint Levels

```
GET /api/heating/setpoint-levels
```

Response:
```json
{
  "success": true,
  "levels": [
    { "level": 1, "label": "Comfort", "description": "Comfortable temperature", "byte": 129 },
    { "level": 2, "label": "Standby", "description": "Slightly reduced", "byte": 130 },
    { "level": 3, "label": "Economy", "description": "Energy saving mode", "byte": 132 },
    { "level": 4, "label": "Building Protection", "description": "Frost protection", "byte": 133 },
    { "level": 5, "label": "Off", "description": "Heating off", "byte": 0 }
  ]
}
```

### Get EMSE Connection Status

```
GET /api/heating/emse-status
```

Response:
```json
{
  "success": true,
  "data": {
    "connected": true,
    "brokerUrl": "mqtt://emse-broker:1883",
    "roomCount": 5,
    "heaters": { ... }
  }
}
```

### Get Heater Status

```
GET /api/heating/status/:storey/:room
```

Response:
```json
{
  "success": true,
  "roomId": "2ET/230",
  "connected": true,
  "state": {
    "currentTemperature": 21.5,
    "currentSetpointLevel": 3,
    "lastTemperatureAt": "2026-03-04T10:30:00Z",
    "lastSetpointAt": "2026-03-04T10:25:00Z"
  }
}
```

### Get Room History

```
GET /api/heating/history/:storey/:room
```

Returns historical temperature or setpoint data from EMSE building system.

Query Parameters:
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| type | string | temperature | Data type: "temperature" or "setpoint" |
| limit | number | 200 | Max records to return (max: 5000) |

Response:
```json
{
  "success": true,
  "roomId": "2ET/230",
  "type": "temperature",
  "totalLines": 5000,
  "returned": 200,
  "data": [
    { "timestamp": "2026-03-04T10:00:00", "value": 21.5 },
    { "timestamp": "2026-03-04T10:15:00", "value": 21.7 }
  ]
}
```

### Set Heating Setpoint

```
POST /api/heating/setpoint
```

Request Body:
```json
{
  "room": "2ET/230",
  "level": 1
}
```

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| room | string | Yes | Room ID in format "storey/room" (e.g., "2ET/230") |
| level | number | Yes | Setpoint level 1-5 |

Response:
```json
{
  "success": true,
  "message": "Heating mode set to level 1 for room 2ET/230",
  "data": {
    "room": "2ET/230",
    "level": 1,
    "label": "Comfort",
    "byte": 129
  }
}
```

### Add Room

```
POST /api/heating/rooms
```

Request Body:
```json
{
  "room": "2ET/232"
}
```

Response:
```json
{
  "success": true,
  "message": "Room 2ET/232 added and subscribed",
  "room": {
    "id": "2ET/232",
    "storey": "2ET",
    "room": "232"
  }
}
```

### Remove Room

```
DELETE /api/heating/rooms/:storey/:room
```

---

## Scheduler API

Base path: `/api/scheduler`

Endpoints for managing and monitoring the rule scheduler.

### Get Scheduler Status

```
GET /api/scheduler/status
```

Response:
```json
{
  "status": "running",
  "queue": {
    "waiting": 0,
    "active": 0,
    "completed": 150,
    "failed": 2,
    "delayed": 5
  },
  "scheduledRules": 8,
  "rules": [
    {
      "id": "rule-uuid",
      "name": "Morning Alert",
      "nextRun": "2026-03-05T08:00:00Z"
    }
  ]
}
```

### Get Sun Times

```
GET /api/scheduler/sun-times
```

Query Parameters:
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| location | string | Yes | City name or "lat,lon" coordinates |

Response:
```json
{
  "location": "Saint-Etienne",
  "coords": { "lat": 45.4397, "lon": 4.3872 },
  "availableLocations": ["Saint-Etienne", "Paris", "Lyon"],
  "times": {
    "sunrise": "2026-03-04T07:15:00Z",
    "sunset": "2026-03-04T18:45:00Z",
    "solarNoon": "2026-03-04T13:00:00Z",
    "dawn": "2026-03-04T06:45:00Z",
    "dusk": "2026-03-04T19:15:00Z"
  }
}
```

### Test Schedule Configuration

```
POST /api/scheduler/test-schedule
```

Test a schedule configuration without actually scheduling it.

Request Body:
```json
{
  "triggerId": "interval",
  "config": { "minutes": 10 }
}
```

Response:
```json
{
  "trigger": "interval",
  "config": { "minutes": 10 },
  "schedule": {
    "scheduleType": "interval",
    "scheduleConfig": { "intervalMs": 600000 }
  }
}
```

### Pause Scheduler

```
POST /api/scheduler/pause
```

Pauses the scheduler queue. No new jobs will be processed.

Response:
```json
{
  "status": "paused",
  "message": "Scheduler paused. No new jobs will be processed."
}
```

### Resume Scheduler

```
POST /api/scheduler/resume
```

Resumes the scheduler queue.

Response:
```json
{
  "status": "resumed",
  "message": "Scheduler resumed. Jobs will be processed again."
}
```

---

## Admin API

Base path: `/admin`

System administration and monitoring endpoints.

### Get System Status

```
GET /admin/status
```

Returns comprehensive system status including worker, queue, Redis, and rule engine.

Response:
```json
{
  "status": "healthy",
  "redis": {
    "healthy": true,
    "latency": 2
  },
  "worker": {
    "running": true,
    "processed": 150,
    "failed": 2
  },
  "queue": {
    "waiting": 0,
    "active": 0,
    "completed": 150,
    "failed": 2
  },
  "ruleEngine": {
    "initialized": true,
    "ruleCount": 15,
    "metrics": {
      "totalExecutions": 200,
      "successfulExecutions": 195,
      "failedExecutions": 5
    }
  },
  "timestamp": "2026-03-04T10:30:00Z"
}
```

### Get Redis Status

```
GET /admin/redis
```

Response:
```json
{
  "healthy": true,
  "latency": 2,
  "connected": true,
  "host": "localhost",
  "port": 6379
}
```

### Reset Worker Metrics

```
POST /admin/metrics/reset
```

Resets worker execution metrics.

Response:
```json
{
  "message": "Worker metrics reset successfully"
}
```

### Bull Board Dashboard

```
GET /admin/queues
```

Web-based dashboard for monitoring and managing job queues. Accessible via browser.

### Health Check

```
GET /health
```

Simple health check endpoint.

Response:
```json
{
  "status": "ok",
  "timestamp": "2026-03-04T10:30:00Z"
}
```

---

## WebSocket Events

RuleX provides real-time updates via WebSocket (Socket.IO).

### Connection

```javascript
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000', {
  transports: ['websocket', 'polling']
});

socket.on('connect', () => {
  console.log('Connected to RuleX WebSocket');
});
```

### Events

#### execution:new

Emitted when a new rule execution completes.

```javascript
socket.on('execution:new', (event) => {
  console.log('New execution:', event);
  // {
  //   type: 'NEW_EXECUTION',
  //   data: {
  //     id: 'uuid',
  //     ruleId: 'uuid',
  //     status: 'SUCCESS',
  //     executedAt: '2026-03-04T10:30:00Z',
  //     executionTimeMs: 150,
  //     rule: { ruleName: 'Morning Alert' }
  //   },
  //   timestamp: '2026-03-04T10:30:00Z'
  // }
});
```

#### execution:update

Emitted when an execution status changes.

```javascript
socket.on('execution:update', (event) => {
  console.log('Execution updated:', event);
});
```

#### stats:update

Emitted when execution statistics are updated.

```javascript
socket.on('stats:update', (event) => {
  console.log('Stats updated:', event);
});
```

---

## Extending Services

RuleX supports a plugin-based architecture for adding new services. Services are automatically discovered from the `backend/src/services/` directory.

### Creating a New Service

#### Step 1: Create Service Directory

```bash
mkdir backend/src/services/myservice
touch backend/src/services/myservice/index.js
```

#### Step 2: Implement Service Class

Every service must extend `BaseService` and provide identity metadata:

```javascript
const BaseService = require('../../core/BaseService');
const logger = require('../../utils/logger');

class MyService extends BaseService {
  constructor() {
    super({
      id: 'myservice',           // Unique lowercase identifier (required)
      name: 'My Service',        // Display name (required)
      description: 'Service description',  // (required)
      serviceType: 'SENSOR',     // Enum: WEATHER, SENSOR, NOTIFICATION, HEATING, STORAGE, TIME
      protocol: 'HTTP',          // Enum: HTTP, MQTT, INTERNAL
    });

    // Define triggers (what can start a rule)
    this.triggers = [
      {
        id: 'my_trigger',
        name: 'My Trigger',
        description: 'Fires when something happens',
        triggerType: 'EVENT',    // SCHEDULED, EVENT, or CONDITION
        configSchema: {
          type: 'object',
          properties: {
            threshold: {
              type: 'number',
              description: 'Threshold value',
              default: 10,
            },
          },
          required: ['threshold'],
        },
        ingredients: ['timestamp', 'value'],  // Data available to actions
      },
    ];

    // Define actions (what can be executed)
    this.actions = [
      {
        id: 'my_action',
        name: 'My Action',
        description: 'Performs an operation',
        actionType: 'COMMAND',   // COMMAND, QUERY, WRITE, NOTIFY, WEBHOOK
        configSchema: {
          type: 'object',
          properties: {
            message: {
              type: 'string',
              description: 'Message content',
              format: 'template',  // Supports {{variable}} placeholders
            },
          },
          required: ['message'],
        },
      },
    ];
  }

  // Execute an action (required if service has actions)
  async executeAction(actionId, config, ingredients) {
    logger.info({ actionId, config }, 'Executing action');

    switch (actionId) {
      case 'my_action':
        // Process template placeholders (replace {{variable}} with values)
        let message = config.message;
        for (const [key, value] of Object.entries(ingredients)) {
          message = message.replace(new RegExp(`{{${key}}}`, 'g'), value);
        }
        return { success: true, message };
      default:
        throw new Error(`Unknown action: ${actionId}`);
    }
  }

  // Provide data when trigger fires (required if service has triggers)
  getTriggerData(trigger, config) {
    return {
      timestamp: new Date().toISOString(),
      value: 42,
      // Include all ingredients defined in the trigger
    };
  }

  // Check if a condition trigger should fire
  checkTrigger(trigger, config) {
    const currentValue = this.getCurrentValue();
    const conditionMet = currentValue > config.threshold;
    if (conditionMet) {
      return { fired: true, data: { value: currentValue, timestamp: new Date().toISOString() } };
    }
    return { fired: false };
  }

  // Return schedule configuration for SCHEDULED triggers
  getScheduleConfig(trigger, config) {
    return {
      scheduleType: 'cron',  // 'cron', 'interval', or 'once'
      scheduleConfig: {
        cron: '0 * * * *',   // Every hour
        timezone: 'Europe/Paris',
      },
    };
  }

  // Called once at system startup
  async initialize() {
    logger.info('My service initialized');
  }

  // Called at system shutdown
  async shutdown() {
    logger.info('My service shutdown');
  }
}

module.exports = new MyService();
```

### Trigger Types

| Type | Description | Required Methods |
|------|-------------|------------------|
| SCHEDULED | Runs on a schedule (cron, interval) | `getScheduleConfig()`, `getTriggerData()` |
| EVENT | Fires on external events | `getTriggerData()` |
| CONDITION | Fires when condition is met | `checkTrigger()`, `getTriggerData()` |

### Action Types

| Type | Description |
|------|-------------|
| COMMAND | Executes a command (e.g., turn on device) |
| QUERY | Retrieves data |
| WRITE | Writes data (e.g., to file, database) |
| NOTIFY | Sends a notification |
| WEBHOOK | Calls an external webhook |

### Config Schema Properties

The `configSchema` follows JSON Schema format with additional UI hints:

```javascript
configSchema: {
  type: 'object',
  properties: {
    // Text input
    name: {
      type: 'string',
      description: 'Display name',
      placeholder: 'Enter name',
      default: 'Default value',
    },
    // Number input
    threshold: {
      type: 'number',
      description: 'Threshold value',
      minimum: 0,
      maximum: 100,
      default: 50,
    },
    // Dropdown select
    operator: {
      type: 'string',
      enum: ['gt', 'lt', 'eq', 'gte', 'lte', 'neq'],
      enumLabels: ['Greater than', 'Less than', 'Equal to', 'Greater or equal', 'Less or equal', 'Not equal'],
      default: 'gt',
    },
    // Boolean toggle
    enabled: {
      type: 'boolean',
      description: 'Enable feature',
      default: true,
    },
    // Template text (supports {{variable}} placeholders)
    message: {
      type: 'string',
      format: 'template',
      description: 'Use {{temperature}} for current temp',
    },
    // Multiline template
    body: {
      type: 'string',
      format: 'template-multiline',
    },
    // Hidden field (set programmatically)
    internalId: {
      type: 'string',
      hidden: true,
    },
  },
  required: ['name', 'threshold'],
}
```

### Template Processing

For fields with `format: 'template'`, users can include `{{variable}}` placeholders that get replaced with ingredient values at runtime. To process templates in your action:

```javascript
// Simple template processing
function processTemplate(template, data) {
  if (!template) return '';
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    return data[key] !== undefined ? String(data[key]) : match;
  });
}

// Usage in executeAction
async executeAction(actionId, config, ingredients) {
  const message = processTemplate(config.message, ingredients);
  // ...
}
```

Alternatively, import the utility from the notification service:

```javascript
const { processTemplate } = require('../notification/webhookClient');
```

### Data Enrichment

Triggers can be configured to enrich action templates with data from other services. Enrichment is set per-trigger in the `triggerConfig.enrichment` object:

```json
{
  "triggerConfig": {
    "time": "08:00",
    "enrichment": {
      "weather": {
        "enabled": true,
        "location": { "lat": 45.4397, "lon": 4.3872, "name": "Saint-Etienne" }
      },
      "sensor": {
        "enabled": true,
        "zone": "Room 132"
      }
    }
  }
}
```

When enrichment is enabled, the rule executor injects additional ingredients into the template context:

| Source | Variables |
|--------|-----------|
| Sensor | `roomTemperature`, `roomHumidity`, `roomPresence`, `roomDeviceId`, `roomZone` |
| Weather | `temperature`, `humidity`, `weatherCondition`, `windSpeed`, `location`, etc. |

Sensor variables (`room*`) are also injected automatically for every rule execution regardless of enrichment config, using the latest available sensor readings.

### Adding New Service Types

The existing `ServiceType` enum values are: `WEATHER`, `HEATING`, `STORAGE`, `TIME`, `SENSOR`, `NOTIFICATION`. If none of these fit your service, add a new value to the Prisma schema:

```prisma
// prisma/schema.prisma
enum ServiceType {
  WEATHER
  HEATING
  STORAGE
  TIME
  SENSOR
  NOTIFICATION
  MY_TYPE       // Add your type here
}
```

Then run migrations:

```bash
npx prisma migrate dev --name add_my_service_type
```

### Service Interface Reference

| Property/Method | Required | Description |
|----------------|----------|-------------|
| `id` | Yes | Unique lowercase identifier |
| `name` | Yes | Human-readable display name |
| `description` | Yes | Service description |
| `serviceType` | Yes | Service category enum |
| `protocol` | Yes | Communication protocol |
| `triggers` | No | Array of trigger definitions |
| `actions` | No | Array of action definitions |
| `initialize()` | No | Called at startup |
| `shutdown()` | No | Called at shutdown |
| `executeAction()` | If actions | Execute an action |
| `getTriggerData()` | If triggers | Provide trigger data |
| `checkTrigger()` | For conditions | Check if trigger fires |
| `getScheduleConfig()` | For scheduled | Return schedule config |

### Auto-Discovery

Services are automatically discovered and registered when:

1. A directory exists under `backend/src/services/`
2. The directory contains an `index.js` file
3. The file exports a valid service instance (or array of instances)

No additional registration is required. Simply restart the backend server to load new services.

---

## Error Handling

### HTTP Status Codes

| Code | Description |
|------|-------------|
| 200 | Success |
| 201 | Created |
| 204 | No Content (successful delete) |
| 400 | Bad Request (validation error) |
| 404 | Not Found |
| 500 | Internal Server Error |

### Error Response Format

```json
{
  "success": false,
  "error": {
    "message": "Rule not found",
    "code": "NOT_FOUND"
  }
}
```

### Validation Errors

```json
{
  "success": false,
  "error": {
    "message": "Validation failed",
    "details": [
      { "field": "ruleName", "message": "Rule name is required" },
      { "field": "triggers", "message": "At least one trigger is required" }
    ]
  }
}
```

### Common Error Codes

| Code | Description |
|------|-------------|
| NOT_FOUND | Resource not found |
| VALIDATION_ERROR | Request validation failed |
| BAD_REQUEST | Invalid request format |
| SERVICE_UNAVAILABLE | External service unavailable |
| INTERNAL_ERROR | Unexpected server error |

---

## Rate Limiting

Rate limiting is not currently implemented. Future versions will include configurable rate limits per endpoint.

---

## Changelog

### v1.0.0 (2026-03-04)

- Initial API release
- Rules CRUD operations
- Service discovery and triggers/actions
- Weather service integration
- Sensor data endpoints
- Heating control via MQTT
- WebSocket real-time updates

