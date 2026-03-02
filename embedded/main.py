"""
ESP32 Main Loop - Server-Side Rule Execution
Continuously reads sensors and POSTs data to backend.
Backend handles all rule evaluation and action execution.
"""

import uasyncio as asyncio
import urequests as requests
import ujson as json
import gc
import time
from machine import Pin
from wifi_connect import connect_wifi
from config import BACKEND_URL, DEVICE_ID, ZONE, RETRY_DELAY, POST_INTERVAL
from sensors import TemperatureSensor, PIRSensor

# Status LED
led = Pin(13, Pin.OUT)

def initialize_system():
    """Connects to Wi-Fi with retry."""
    print("Initializing system...")
    led.value(0)
    
    while not connect_wifi():
        print(f"Retrying Wi-Fi in {RETRY_DELAY} seconds...")
        led.value(1)
        time.sleep(0.5)
        led.value(0)
        time.sleep(RETRY_DELAY - 0.5)
    
    # Connected - blink LED 3 times
    for _ in range(3):
        led.value(1)
        time.sleep(0.1)
        led.value(0)
        time.sleep(0.1)
    
    print("System initialized!")

async def send_sensor_data(device_id, zone, temperature=None, humidity=None, present=None):
    """
    Send sensor data to backend.
    
    Args:
        device_id: Unique device identifier
        zone: Room/zone name
        temperature: Temperature in Celsius (optional)
        humidity: Humidity percentage (optional)
        present: Presence detection boolean (optional)
    
    Returns:
        bool: True if successful, False otherwise
    """
    try:
        # Build payload with all available sensor data
        payload = {
            'device_id': device_id,
            'zone': zone,
        }
        
        if temperature is not None:
            payload['temperature'] = round(temperature, 2)
        
        if humidity is not None:
            payload['humidity'] = round(humidity, 2)
        
        if present is not None:
            payload['present'] = present
        
        url = f"{BACKEND_URL}/api/sensors/data"
        
        response = requests.post(
            url,
            json=payload,
            headers={'Content-Type': 'application/json'},
            timeout=5
        )
        
        if response.status_code == 200:
            result = response.json()
            print(f"[OK] Sensors sent | T:{temperature}°C H:{humidity}% P:{present}")
            led.value(1)  # Brief flash on success
            await asyncio.sleep(0.05)
            led.value(0)
            response.close()
            return True
        else:
            print(f"[ERR] Backend returned {response.status_code}")
            response.close()
            return False
            
    except OSError as e:
        print(f"[ERR] Network error: {e}")
        return False
    except Exception as e:
        print(f"[ERR] Error sending data: {e}")
        return False

async def sensor_loop(temp_sensor, pir_sensor):
    """
    Main sensor loop - reads all sensors and POSTs to backend.
    Backend evaluates rules and executes actions automatically.
    """
    print(f"Starting sensor loop (POST every {POST_INTERVAL}s)")
    
    while True:
        try:
            # Read all sensors
            temp = temp_sensor.read_temperature()
            humidity = temp_sensor.read_humidity() if hasattr(temp_sensor.sensor, 'humidity') else None
            presence = pir_sensor.is_detected()
            
            # Send to backend
            success = await send_sensor_data(
                device_id=DEVICE_ID,
                zone=ZONE,
                temperature=temp,
                humidity=humidity,
                present=presence
            )
            
            if not success:
                # Flash LED on error
                for _ in range(2):
                    led.value(1)
                    await asyncio.sleep(0.1)
                    led.value(0)
                    await asyncio.sleep(0.1)
            
        except Exception as e:
            print(f"Error in sensor loop: {e}")
        
        # Wait before next reading
        await asyncio.sleep(POST_INTERVAL)

async def main_async():
    """Main async task manager."""
    print("Initializing sensors...")
    
    temp_sensor = TemperatureSensor()
    pir_sensor = PIRSensor()
    
    print("Sensors initialized!")
    
    # Start the sensor loop
    asyncio.create_task(sensor_loop(temp_sensor, pir_sensor))
    
    # Memory management loop
    while True:
        gc.collect()
        await asyncio.sleep(5)

def main():
    initialize_system()
    
    try:
        asyncio.run(main_async())
    except KeyboardInterrupt:
        print("\nSystem stopped by user.")
        led.value(0)
    except Exception as e:
        print(f"Critical Error: {e}")
        # Flash LED rapidly on critical error
        for _ in range(10):
            led.value(1)
            time.sleep(0.1)
            led.value(0)
            time.sleep(0.1)

if __name__ == "__main__":
    main()
