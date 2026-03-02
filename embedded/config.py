# ============================================
# ESP32 Configuration for RuleX System
# ============================================

# --- Wi-Fi Settings ---
WIFI_SSID = "HONOR 200"
WIFI_PASSWORD = "xxxx"

# Retry delay for Wi-Fi connection (seconds)
RETRY_DELAY = 5

# --- Backend API Settings ---
# Update this with your backend server IP address
# To find your IP: ipconfig (Windows) or ifconfig (Mac/Linux)
BACKEND_URL = "http://192.168.1.100:3000"  # TODO: Update with actual backend IP

# --- Device Settings ---
# Unique identifier for this ESP32 device
DEVICE_ID = "esp32-room-101"

# Room/zone name that this device monitors
# Must match the zone used in your RuleX rules
ZONE = "Living Room"

# --- Sensor Settings ---
# How often to read sensors and POST to backend (seconds)
POST_INTERVAL = 2

# Pin configurations
PIR_PIN = 14        # PIR motion sensor GPIO pin
LED_PIN = 13        # Status LED GPIO pin
I2C_SCL_PIN = 22    # I2C SCL for temperature sensor
I2C_SDA_PIN = 23    # I2C SDA for temperature sensor
I2C_FREQ = 400000   # I2C frequency

# ============================================
# SETUP INSTRUCTIONS:
# ============================================
# 1. Update WIFI_SSID and WIFI_PASSWORD with your network credentials
# 2. Update BACKEND_URL with your backend server IP
#    - Run backend and check terminal for "Server running on port 3000"
#    - Find your computer's local IP (ipconfig/ifconfig)
#    - Update URL: http://<YOUR_IP>:3000
# 3. Update DEVICE_ID to something unique (if you have multiple ESP32s)
# 4. Update ZONE to match your room name (used in RuleX rules)
# 5. Adjust POST_INTERVAL if needed (10s is recommended)
# ============================================
