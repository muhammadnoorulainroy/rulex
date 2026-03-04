# RuleX - IoT Rule Automation Platform

RuleX is a platform for IoT rule automation. Create rules that connect triggers to actions across multiple services including weather, sensors, heating, notifications, and time-based scheduling.

## Table of Contents

- [Features](#features)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Infrastructure Setup](#infrastructure-setup)
  - [Backend Setup](#backend-setup)
  - [Frontend Setup](#frontend-setup)
- [Configuration](#configuration)
- [Services](#services)
- [Adding New Services](#adding-new-services)
- [API Documentation](#api-documentation)
- [MQTT Topics](#mqtt-topics)
- [Development](#development)
- [Testing](#testing)

---

## Features

- Rule-based automation with trigger-action patterns
- Multiple service integrations (Weather, Sensors, Heating, Notifications, Time)
- Visual rule creation wizard with step-by-step configuration
- Real-time execution history via WebSocket
- Scheduled triggers (cron, interval, daily, weekly, sunrise/sunset)
- Condition-based triggers with comparison operators
- Event-driven sensor triggers (presence, temperature, humidity)
- Multi-channel notifications (Email, Slack, Discord, Telegram)
- EMSE building heating control via MQTT
- CSV data logging for trigger data
- Execution statistics and monitoring

---

## Architecture

![Architecture Diagram](docs/diagrams/Architecture_diagram.png)

### Components

- **Frontend**: React SPA with rule management UI
- **Backend**: Express.js API server with rule engine
- **Embedded**: ESP32 MicroPython firmware for sensors (PIR presence, SCD4x temperature/humidity)
- **PostgreSQL**: Persistent storage for rules, services, and execution logs
- **Redis**: Job queue for scheduled rule execution (BullMQ)
- **MQTT Broker**: Communication with IoT devices
- **EMSE MQTT**: Integration with building heating system
- **WebSocket**: Real-time updates to frontend

### Rule Engine Internals

- **ruleEngine.js** — Loads active rules from the database and schedules time-based triggers via BullMQ.
- **ruleExecutor.js** — Executes a rule: gathers ingredients (template variables), resolves data enrichment, expands templates, and dispatches actions.
- **sensorEventEvaluator.js** — Evaluates sensor-triggered rules in real time with edge detection (fires only on state transitions, not on every data point).
- **serviceRegistry.js** — Central registry where all services register themselves; used by the engine to discover triggers and actions at runtime.

### Database Schema

![Entity Relationship Diagram](docs/diagrams/ERD.png)

---

## Project Structure

```
rulex/
├── backend/                    # Express.js API server
│   ├── prisma/                 # Database schema and migrations
│   │   └── schema.prisma       # Prisma data model
│   ├── src/
│   │   ├── api/                # REST API layer
│   │   │   ├── controllers/    # Request handlers
│   │   │   ├── middlewares/    # Express middlewares (error handler, validation)
│   │   │   └── routes/         # Route definitions
│   │   ├── config/             # Configuration modules
│   │   ├── core/               # Rule engine core
│   │   │   ├── BaseService.js  # Abstract service class
│   │   │   ├── ruleEngine.js   # Rule loading and scheduling
│   │   │   ├── ruleExecutor.js # Rule execution logic
│   │   │   ├── serviceRegistry.js # Service discovery
│   │   │   └── interfaces/     # Service contracts
│   │   ├── mqtt/               # MQTT client modules
│   │   ├── queues/             # BullMQ job queues
│   │   ├── repositories/       # Database access layer
│   │   ├── services/           # Service implementations
│   │   │   ├── heating/        # EMSE heating control
│   │   │   ├── notification/   # Email, Slack, Discord, Telegram
│   │   │   ├── sensor/         # ESP32 sensor data
│   │   │   ├── storage/        # CSV file storage
│   │   │   ├── time/           # Time-based triggers
│   │   │   └── weather/        # OpenWeatherMap integration
│   │   ├── utils/              # Utility functions
│   │   ├── websocket/          # Socket.IO server
│   │   └── workers/            # Background job workers
│   └── tests/                  # Test suites
├── frontend/                   # React application
│   ├── src/
│   │   ├── app/                # App configuration
│   │   ├── features/           # Feature modules
│   │   │   ├── rules/          # Rule management
│   │   │   │   ├── components/ # Rule UI components
│   │   │   │   │   └── wizard/ # Multi-step rule creation
│   │   │   │   ├── hooks/      # React hooks
│   │   │   │   └── stores/     # Zustand stores
│   │   │   └── weather/        # Weather display
│   │   ├── pages/              # Page components
│   │   └── shared/             # Shared utilities
│   │       ├── api/            # API client
│   │       ├── components/     # UI components
│   │       ├── hooks/          # Shared hooks
│   │       ├── schemas/        # Zod validation schemas
│   │       ├── stores/         # Global UI stores
│   │       └── lib/            # Utilities
│   └── dist/                   # Production build
├── embedded/                   # ESP32 MicroPython code
├── mqtt/                       # MQTT broker configuration
│   └── config/
│       └── mosquitto.conf
├── docs/                       # Documentation
│   ├── API.md                  # API documentation
│   └── diagrams/               # Architecture diagrams
└── docker-compose.yml          # Infrastructure services
```

---

## Tech Stack

### Backend

| Technology | Purpose |
|------------|---------|
| Node.js | Runtime environment |
| Express.js | Web framework |
| Prisma | Database ORM |
| PostgreSQL | Relational database |
| Redis + BullMQ | Job queue for scheduling |
| Socket.IO | WebSocket communication |
| MQTT.js | MQTT client |
| Axios | HTTP client |
| Joi | Request validation |
| Pino | Structured logging |
| Nodemailer | Email delivery |
| SunCalc | Sunrise/sunset calculations |

### Frontend

| Technology | Purpose |
|------------|---------|
| React 19 | UI framework |
| Vite | Build tool |
| TailwindCSS | Styling |
| React Query | Data fetching and caching |
| React Router | Client-side routing |
| React Hook Form | Form management |
| Zod | Schema validation |
| Zustand | State management |
| Leaflet | Map components |
| Socket.IO Client | Real-time updates |

### Infrastructure

| Service | Purpose | Port |
|---------|---------|------|
| PostgreSQL | Database | 5432 |
| Redis | Job queue | 6379 |
| Mosquitto MQTT | IoT communication | 1883, 9001 |

---

## Getting Started

### Prerequisites

- Node.js v18 or higher
- Docker and Docker Compose (recommended)
- npm or yarn

### Infrastructure Setup

Start all infrastructure services with Docker Compose:

```bash
docker compose up -d
```

This starts:
- PostgreSQL (port 5432)
- Redis (port 6379)
- Mosquitto MQTT broker (ports 1883, 9001)

Verify containers are running:

```bash
docker ps
```

### Backend Setup

```bash
cd backend

# Install dependencies
npm install

# Copy environment file
cp .env.example .env
```

Configure `.env`:

```env
# Database
DATABASE_URL="postgresql://rulex:rulex_dev@localhost:5432/rulex?schema=public"

# Redis
REDIS_URL=redis://localhost:6379

# MQTT
MQTT_BROKER_URL=mqtt://localhost:1883

# Weather API (required)
OPENWEATHER_API_KEY=your_api_key_here

# Optional: Notification Services
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email@gmail.com
SMTP_PASS=your_app_password

SLACK_BOT_TOKEN=xoxb-your-token
DISCORD_BOT_TOKEN=your-discord-token
TELEGRAM_BOT_TOKEN=your-telegram-token
TELEGRAM_CHAT_ID=your-chat-id
```

Run database migrations:

```bash
npx prisma migrate deploy
npx prisma generate
```

Start the development server:

```bash
npm run dev
```

The API will be available at `http://localhost:3000`.

### Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Start development server
npm run dev
```

The frontend will be available at `http://localhost:5173`.

---

## Configuration

### Environment Variables

#### Required

| Variable | Description |
|----------|-------------|
| DATABASE_URL | PostgreSQL connection string |
| REDIS_URL | Redis connection string |
| OPENWEATHER_API_KEY | OpenWeatherMap API key |

#### Optional - MQTT

| Variable | Description | Default |
|----------|-------------|---------|
| MQTT_BROKER_URL | Local MQTT broker URL | mqtt://localhost:1883 |
| EMSE_MQTT_URL | EMSE building MQTT URL | - |
| EMSE_MQTT_USERNAME | EMSE MQTT username | - |
| EMSE_MQTT_PASSWORD | EMSE MQTT password | - |

#### Optional - Weather

| Variable | Description | Default |
|----------|-------------|---------|
| WEATHER_DEFAULT_LOCATION | Default location | Saint-Etienne,FR |
| WEATHER_CACHE_TTL | Cache TTL in seconds | 300 |
| WEATHER_POLLING_INTERVAL_MINUTES | Condition polling interval | 15 |

#### Optional - Notifications

| Variable | Description |
|----------|-------------|
| SMTP_HOST | SMTP server host |
| SMTP_PORT | SMTP server port |
| SMTP_USER | SMTP username |
| SMTP_PASS | SMTP password |
| SLACK_BOT_TOKEN | Slack Bot OAuth token |
| DISCORD_BOT_TOKEN | Discord Bot token |
| TELEGRAM_BOT_TOKEN | Telegram Bot token |
| TELEGRAM_CHAT_ID | Default Telegram chat ID |

---

## Services

RuleX includes the following services:

### Weather Service

Fetches weather data from OpenWeatherMap API.

**Triggers:**
- Temperature, feels-like, min/max temperature conditions
- Humidity, pressure (sea-level, ground-level) conditions
- Wind speed, wind direction, visibility, cloud coverage conditions
- Weather condition match (e.g., Rain, Snow)
- Sun position (altitude-based)
- Today's / tomorrow's weather report (scheduled)

**Configuration:** Requires `OPENWEATHER_API_KEY`

### Time Service

Schedule rules to run at specific times.

**Triggers:**
- Every X minutes (interval)
- Daily at specific time
- Weekly on specific days
- At sunrise/sunset
- Cron expression

### Sensor Service

Receives data from ESP32 sensors via HTTP (`POST /api/sensors/data`).

**Triggers:**
- Presence detected
- No presence for duration
- Room temperature condition
- Room humidity condition

### Heating Service

Controls EMSE building heating via MQTT.

**Actions:**
- Set heating setpoint level (Comfort, Standby, Economy, Building Protection, Off)
- Turn heater on
- Turn heater off

### Notification Service

Sends notifications through multiple channels.

**Actions:**
- Send email
- Send Telegram message
- Send Discord message
- Send Slack message

### Storage Service

Writes trigger data to CSV files.

**Actions:**
- Write to CSV (with column selection)

### Embedded (ESP32)

MicroPython firmware for the ESP32 microcontroller. Reads PIR (presence) and SCD4x (temperature, humidity, CO2) sensors and sends combined data to the backend via HTTP every N seconds (configurable).

See `embedded/README.md` for wiring, flashing, and configuration details.

---

## Data Enrichment

Rules can enrich their action templates with live data from other services. For example, a time-based rule can include current sensor readings (`{{roomTemperature}}`, `{{roomHumidity}}`, `{{roomPresence}}`) or weather data in its notification message. Enrichment is configured per-trigger in the rule creation wizard.

---

## Adding New Services

RuleX supports a plugin-based architecture for adding new services. For detailed instructions on creating custom services, see the [Extending Services](docs/API.md#extending-services) section in the API documentation.

---

## API Documentation

See [docs/API.md](docs/API.md) for complete API documentation.

### Quick Reference

| Endpoint | Method | Description |
|----------|--------|-------------|
| /api/rules | GET | List all rules |
| /api/rules | POST | Create a rule |
| /api/rules/:id | GET | Get rule details |
| /api/rules/:id | PUT | Update a rule |
| /api/rules/:id | DELETE | Delete a rule |
| /api/rules/:id/toggle | PATCH | Toggle rule status |
| /api/rules/:id/execute | POST | Execute rule manually |
| /api/rules/executions | GET | Get execution history |
| /api/services | GET | List all services |
| /api/services/triggers | GET | Get all triggers |
| /api/services/actions | GET | Get all actions |
| /api/weather/current | GET | Get current weather |
| /api/weather/polling/status | GET | Get weather polling status |
| /api/sensors/data | POST | Send sensor data |
| /api/heating/rooms | GET | List configured rooms |
| /api/heating/setpoint | POST | Set heating mode |
| /api/scheduler/status | GET | Get scheduler status |
| /admin/status | GET | Get system status |
| /health | GET | Health check |

---

## MQTT Topics

### Local Broker (IoT Devices)

```
rulex/heating/{zone}/command   - Commands to heaters
rulex/heating/{zone}/status    - Status from heaters
rulex/sensors/{deviceId}/presence - Presence detection
rulex/sensors/{deviceId}/status   - Sensor status updates
rulex/system/status            - System-wide status
rulex/system/heartbeat         - Heartbeat messages
```

### Testing MQTT

Subscribe to all topics:

```bash
docker exec rulex-mqtt mosquitto_sub -h localhost -t "rulex/#" -v
```

Publish a test message:

```bash
docker exec rulex-mqtt mosquitto_pub -h localhost \
  -t "rulex/sensors/esp32_001/presence" \
  -m '{"zone":"living_room","detected":true}'
```

---

## Development

### Available Scripts

#### Backend

```bash
npm run dev        # Start with hot reload
npm run start      # Start production server
npm run lint       # Run ESLint
npm run lint:fix   # Fix ESLint issues
npm run format     # Format with Prettier
npm run test       # Run tests
npm run db:studio  # Open Prisma Studio
npm run db:migrate # Run migrations
npm run db:seed    # Seed database
```

#### Frontend

```bash
npm run dev      # Start dev server
npm run build    # Build for production
npm run preview  # Preview production build
npm run lint     # Run ESLint
npm run format   # Format with Prettier
```

### Database Management

View database in browser:

```bash
cd backend
npx prisma studio
```

Reset database:

```bash
npx prisma migrate reset
```

### Logging

Backend uses Pino for structured logging. Set log level with `LOG_LEVEL` env var:

```bash
LOG_LEVEL=debug npm run dev
```

---

## Testing

### Backend Tests

```bash
cd backend

# Run all tests
npm test

# Run with coverage
npm run test:coverage

# Run in watch mode
npm run test:watch
```

### Test Structure

```
backend/tests/
├── unit/                    # Unit tests
│   ├── BaseService.test.js
│   ├── ruleExecutor.test.js
│   └── ...
├── integration/             # Integration tests
│   └── services.api.test.js
└── setup.js                 # Test configuration
```

---

## License

ISC

---

## Team

Group project for Integrative Development course at Ecole des Mines de Saint-Etienne.
