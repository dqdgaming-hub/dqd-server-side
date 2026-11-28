"""Backend policy constants (configuration lives in .env / settings)."""

# Login protection
LOGIN_TIMEOUT_AFTER = 5        # wrong passwords in a row -> short timeout
LOGIN_TIMEOUT_MINUTES = 15
LOGIN_LOCK_AFTER = 15          # wrong passwords since last success -> account locked until reset / admin unlock

# OTP protection
OTP_MAX_FAILS = 3              # wrong codes -> 15-minute timeout for that email
OTP_TIMEOUT_MINUTES = 15
OTP_RESEND_COOLDOWN_SECONDS = 30
OTP_REQUEST_MAX_AGE_HOURS = 1

# Booking codes
BOOKING_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
BOOKING_CODE_LENGTH = 6


# WhatsApp booking popup
WHATSAPP_MAX_PEOPLE = 10
