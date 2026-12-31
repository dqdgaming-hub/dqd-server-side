"""Is the API answering? Exit code 0 = yes. Run as `python -IS docker/healthcheck.py`: only the socket module is loaded, so
asking every 30 seconds costs almost nothing."""
import socket
import sys

with socket.create_connection(("127.0.0.1", 8000), timeout=4) as s:
    s.sendall(b"GET /api/health HTTP/1.0\r\nHost: localhost\r\n\r\n")
    sys.exit(0 if b" 200 " in s.recv(64) else 1)
