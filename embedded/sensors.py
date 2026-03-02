"""
Sensor Classes for ESP32
Handles temperature/humidity (SCD4x) and presence detection (PIR)
"""

from machine import Pin, SoftI2C
from lib.scd4x import SCD4X
import time

class TemperatureSensor:
    """
    Handles reading temperature and humidity from SCD4x sensor.
    SCD4x provides CO2, temperature, and humidity measurements.
    """

    def __init__(self, scl_pin=22, sda_pin=23, freq=400000):
        """
        Initialize SCD4x sensor.
        
        Args:
            scl_pin: I2C SCL pin (default: GPIO 22)
            sda_pin: I2C SDA pin (default: GPIO 23)
            freq: I2C frequency (default: 400kHz)
        """
        print("Initializing SCD4x sensor...")
        self.i2c = SoftI2C(scl=Pin(scl_pin), sda=Pin(sda_pin), freq=freq)
        self.sensor = SCD4X(self.i2c)
        self.sensor.start_periodic_measurement()
        
        # Warm-up time for accurate readings
        print("Warming up sensor (5 seconds)...")
        time.sleep(5)
        print("SCD4x ready!")

    def read_temperature(self):
        """
        Returns the current temperature in Celsius.
        Returns None if reading fails.
        """
        try:
            temp = self.sensor.temperature
            return temp if temp is not None else None
        except Exception as e:
            print(f"Error reading temperature: {e}")
            return None
    
    def read_humidity(self):
        """
        Returns the current humidity percentage.
        Returns None if reading fails or sensor doesn't support humidity.
        """
        try:
            if hasattr(self.sensor, 'humidity'):
                humidity = self.sensor.humidity
                return humidity if humidity is not None else None
            return None
        except Exception as e:
            print(f"Error reading humidity: {e}")
            return None
    
    def read_co2(self):
        """
        Returns the current CO2 level in ppm.
        Returns None if reading fails.
        """
        try:
            if hasattr(self.sensor, 'co2'):
                co2 = self.sensor.co2
                return co2 if co2 is not None else None
            return None
        except Exception as e:
            print(f"Error reading CO2: {e}")
            return None


class PIRSensor:
    """
    Handles PIR (Passive Infrared) motion sensor for presence detection.
    """
    
    def __init__(self, pin=14):
        """
        Initialize PIR sensor.
        
        Args:
            pin: GPIO pin number for PIR sensor (default: GPIO 14)
        """
        print(f"Initializing PIR sensor on GPIO {pin}...")
        self.pir = Pin(pin, Pin.IN)
        print("PIR sensor ready!")
    
    def is_detected(self):
        """
        Check if motion/presence is detected.
        
        Returns:
            bool: True if presence detected, False otherwise
        """
        try:
            return self.pir.value() == 1
        except Exception as e:
            print(f"Error reading PIR: {e}")
            return False
    
    def wait_for_motion(self, timeout_ms=5000):
        """
        Wait for motion detection (blocking).
        
        Args:
            timeout_ms: Maximum wait time in milliseconds
        
        Returns:
            bool: True if motion detected within timeout, False otherwise
        """
        start = time.ticks_ms()
        while time.ticks_diff(time.ticks_ms(), start) < timeout_ms:
            if self.is_detected():
                return True
            time.sleep_ms(100)
        return False
