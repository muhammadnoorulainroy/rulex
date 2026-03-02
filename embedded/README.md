# ESP32 Sensor Integration for RuleX

## Overview

This ESP32 code continuously reads sensors and sends data to the RuleX backend. The **backend handles all rule evaluation and action execution** - the ESP32 just sends raw sensor data.

## Architecture

```
┌─────────────────────────┐
│  ESP32 (This Code)      │
│  • Read temperature     │
│  • Read humidity        │
│  • Read PIR (presence)  │
│  • POST to backend      │
│  • Repeat every 10s     │
└─────────────────────────┘
           |
           | HTTP POST every 10s
           v
┌─────────────────────────┐
│  RuleX Backend          │
│  • Receive sensor data  │
│  • Find matching rules  │
│  • Evaluate conditions  │
│  • Execute actions      │
└─────────────────────────┘
```

## Hardware Requirements

- **ESP32** (any variant)
- **SCD4x Sensor** (temperature/humidity/CO2)
  - SCL → GPIO 22
  - SDA → GPIO 23
- **PIR Motion Sensor** (HC-SR501 or similar)
  - OUT → GPIO 14
  - VCC → 5V
  - GND → GND
- **LED** (optional, for status indication)
  - GPIO 13 → LED → 220Ω resistor → GND

## File Structure

```
embedded/
├── main.py           # Main loop - reads sensors and POSTs to backend
├── sensors.py        # Sensor classes (TemperatureSensor, PIRSensor)
├── config.py         # Configuration (Wi-Fi, backend URL, device ID)
├── wifi_connect.py   # Wi-Fi connection handler
├── shared.py         # Shared state (legacy, can be removed)
├── server.py         # HTTP server (legacy, can be removed)
├── rules.py          # Local rule evaluation (legacy, can be removed)
├── boot.py           # Boot script
└── lib/
    └── scd4x.py      # SCD4x sensor driver
```

## Setup Instructions

### 1. Update Configuration

Edit `config.py`:

```python
# Wi-Fi credentials
WIFI_SSID = "YourWiFiName"
WIFI_PASSWORD = "YourWiFiPassword"

# Backend API URL
# Find your computer's IP: ipconfig (Windows) or ifconfig (Mac/Linux)
BACKEND_URL = "http://192.168.1.100:3000"  # Update with your IP

# Device settings
DEVICE_ID = "esp32-room-101"  # Unique ID for this device
ZONE = "Living Room"          # Room name (must match RuleX rules)

# Sensor settings
POST_INTERVAL = 10  # Seconds between sensor readings
```

### 2. Upload to ESP32

Using **Thonny IDE** or **ampy**:

```bash
# Install ampy
pip install adafruit-ampy

# Upload all files
ampy --port COM3 put main.py
ampy --port COM3 put config.py
ampy --port COM3 put sensors.py
ampy --port COM3 put wifi_connect.py
ampy --port COM3 put boot.py
ampy --port COM3 put lib/scd4x.py lib/scd4x.py
```

### 3. Run

Press the **EN/RESET** button on ESP32, or:

```bash
ampy --port COM3 run main.py
```

## How It Works

### ESP32 Side (Simple)

1. Connect to Wi-Fi
2. Initialize sensors (SCD4x, PIR)
3. Every 10 seconds:
   - Read temperature
   - Read humidity (if available)
   - Read presence (PIR)
   - POST all data to backend
4. LED flashes on successful POST

### Backend Side (Automatic)

When backend receives sensor data at `POST /api/sensors/data`:

1. **Updates state** (stores in memory + database)
2. **Finds matching rules** (e.g., "If temperature < 20, turn on heating")
3. **Evaluates conditions** (checks operators: `<`, `>`, `<=`, `>=`, `==`)
4. **Executes actions** (turn on heating, send Slack message, etc.)
5. **Cooldown** (60s) prevents duplicate executions

## Payload Format

ESP32 sends this JSON:

```json
POST http://192.168.1.100:3000/api/sensors/data

{
  "device_id": "esp32-room-101",
  "zone": "Living Room",
  "temperature": 23.5,
  "humidity": 65.2,
  "present": true
}
```

Backend response:

```json
{
  "success": true,
  "message": "Sensor data received and rules evaluated",
  "data": {
    "device_id": "esp32-room-101",
    "zone": "Living Room",
    "temperature": 23.5,
    "humidity": 65.2,
    "present": true,
    "timestamp": "2026-02-26T21:50:00.000Z"
  }
}
```

## Example Rules

These rules are created in the **RuleX web UI**, not on the ESP32:

### Rule 1: Temperature Control
- **Trigger:** Room Temperature < 20°C
- **Action:** Turn Heater On (Comfort mode)

### Rule 2: Presence-Based Heating
- **Trigger:** Presence Detected
- **Action:** Set Heating Mode to Comfort

### Rule 3: High Humidity Alert
- **Trigger:** Room Humidity > 80%
- **Action:** Send Slack Message

## Status LED Indicators

| Pattern | Meaning |
|---------|---------|
| Slow blink during boot | Connecting to Wi-Fi |
| 3 quick blinks | Wi-Fi connected successfully |
| Brief flash every 10s | Sensor data sent successfully |
| 2 quick flashes | Failed to send data (network error) |
| Rapid flashing | Critical error (check serial monitor) |

## Troubleshooting

### ESP32 not connecting to Wi-Fi

- Check SSID and password in `config.py`
- Ensure 2.4GHz Wi-Fi (ESP32 doesn't support 5GHz)
- Check if network allows IoT devices

### Backend not receiving data

- Verify backend is running (`npm run dev`)
- Check backend URL in `config.py` matches your computer's IP
- Ping backend from another device: `curl http://<YOUR_IP>:3000/api/health`
- Check firewall isn't blocking port 3000

### Rules not firing

- Check rule is **active** in RuleX UI
- Verify **zone name** in `config.py` matches rule's zone
- Check backend logs for rule evaluation
- Wait 60s between tests (cooldown period)

### Sensor not reading

- Check I2C connections (SCL/SDA)
- Check PIR sensor power (5V)
- Run `sensors.py` standalone to test

## Testing

### 1. Test Sensor Reading (on ESP32)

```python
from sensors import TemperatureSensor, PIRSensor

temp = TemperatureSensor()
pir = PIRSensor()

print(f"Temperature: {temp.read_temperature()}°C")
print(f"Humidity: {temp.read_humidity()}%")
print(f"Presence: {pir.is_detected()}")
```

### 2. Test Backend Connection (from ESP32)

```python
import urequests as requests

response = requests.post(
    "http://192.168.1.100:3000/api/sensors/data",
    json={
        "device_id": "test",
        "zone": "test",
        "temperature": 25.0,
        "humidity": 50.0,
        "present": True
    }
)
print(response.json())
```

### 3. Test Rule Execution (in RuleX UI)

1. Create a test rule:
   - Trigger: Room Temperature > 0°C (will always fire)
   - Action: Send Slack Message "Test: Temp is {{temperature}}°C"
2. Wait for ESP32 to POST data (10s)
3. Check Slack for message
4. Check backend logs: `Rule execution completed`

## Migration Notes

### What Changed from Old Code

**Old Approach (Local Evaluation):**
- ESP32 downloaded rules from backend
- ESP32 evaluated rules locally
- ESP32 executed actions (LED only)
- Used `rules.py` and `server.py`

**New Approach (Server-Side):**
- ESP32 just sends sensor data
- Backend evaluates rules
- Backend executes actions (heating, notifications, etc.)
- Simplified ESP32 code (50 lines vs 200 lines)

### Files You Can Remove

If you're fully migrating to server-side evaluation:
- `server.py` (no longer needed)
- `rules.py` (no longer needed)
- `shared.py` (no longer needed)

Keep them if you want a fallback/offline mode.

## Advanced Configuration

### Adjust POST Interval

Edit `config.py`:

```python
POST_INTERVAL = 5   # More frequent (higher traffic, faster response)
POST_INTERVAL = 30  # Less frequent (lower traffic, battery friendly)
```

### Add More Sensors

1. Create sensor class in `sensors.py`
2. Read in `main.py` sensor loop
3. Add to POST payload
4. Backend automatically evaluates rules

Example (adding light sensor):

```python
# sensors.py
class LightSensor:
    def __init__(self, pin):
        self.adc = ADC(Pin(pin))
    
    def read_light_level(self):
        return self.adc.read()

# main.py
light_sensor = LightSensor(pin=34)
light = light_sensor.read_light_level()

await send_sensor_data(
    device_id=DEVICE_ID,
    zone=ZONE,
    temperature=temp,
    humidity=humidity,
    present=presence,
    light=light  # Add custom field
)
```

Backend will store it; you can add triggers for it in the backend service.

## Support

For issues or questions:
1. Check backend logs: `rulex/backend/` terminal
2. Check ESP32 serial monitor output
3. Test endpoints with curl/Postman
4. Verify rule configuration in RuleX UI
