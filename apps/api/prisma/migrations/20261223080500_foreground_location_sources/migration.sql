-- Add provenance without modifying existing location records or consent.
ALTER TYPE "LocationSource" ADD VALUE IF NOT EXISTS 'DEVICE_GPS';
ALTER TYPE "LocationSource" ADD VALUE IF NOT EXISTS 'DEVICE_REGION';
