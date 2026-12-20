"""Encryption helpers: files at rest (Fernet) and backup archives (passphrase → key)."""
import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings


def _derive(secret: str, salt: bytes) -> bytes:
    raw = hashlib.pbkdf2_hmac("sha256", secret.encode(), salt, 200_000)
    return base64.urlsafe_b64encode(raw)


_file_fernet = None


def file_fernet() -> Fernet:
    global _file_fernet
    if _file_fernet is None:
        key = settings.FILE_ENCRYPTION_KEY
        if key:
            try:
                _file_fernet = Fernet(key.encode())
            except ValueError:
                _file_fernet = Fernet(_derive(key, b"dqd-files"))
        else:
            _file_fernet = Fernet(_derive(settings.SECRET_KEY, b"dqd-files"))
    return _file_fernet


def encrypt_file(data: bytes) -> bytes:
    return file_fernet().encrypt(data)


def decrypt_file(token: bytes) -> bytes:
    return file_fernet().decrypt(bytes(token))


def backup_fernet(passphrase: str | None = None) -> Fernet:
    secret = passphrase or settings.BACKUP_PASSPHRASE or settings.SECRET_KEY
    return Fernet(_derive(secret, b"dqd-backup-v2"))


__all__ = ["encrypt_file", "decrypt_file", "backup_fernet", "InvalidToken"]
