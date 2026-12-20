"""Encryption helpers: files at rest and backup archives (passphrase → key).

Files at rest use the "DQE1" envelope: AES-256-GCM over fixed-size plaintext chunks (the STREAM construction),
each chunk optionally compressed first (zstd, or zlib when zstandard isn't installed). Chunking means a file can be
decrypted piece by piece — the server streams large downloads and answers HTTP Range requests by fetching only the
chunks it needs from Postgres.

    magic "DQE1" | version 1B | algo 1B | key id 4B | chunk size 4B | plain size 8B | chunks 4B | nonce prefix 7B
    | index: per chunk 4B (bit 31 = compressed, low 31 bits = stored length incl. the 16-byte GCM tag)
    | chunk 0 | chunk 1 | …

Every chunk's associated data is the whole header plus the file id, so changing any header byte, swapping chunks,
truncating the file or moving a ciphertext to another row is detected. The nonce is prefix ‖ counter ‖ last-flag.

Keys: FILE_ENCRYPTION_KEY is the current key; FILE_ENCRYPTION_KEYS_OLD (comma separated) are still accepted for
reading, so keys can be rotated with `manage.py files_migrate --apply --rotate`. Older Fernet tokens ("gAAAA…",
the format before this envelope) are still read; `files_migrate` converts them.
"""
import base64
import hashlib
import hmac
import os
import struct
import zlib
from functools import lru_cache

from cryptography.exceptions import InvalidTag
from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.conf import settings

try:  # zstd: ~3x faster to decompress than zlib at a similar ratio
    import zstandard as _zstd
except ImportError:  # pragma: no cover - zlib fallback keeps everything working
    _zstd = None


def _derive(secret: str, salt: bytes) -> bytes:
    raw = hashlib.pbkdf2_hmac("sha256", secret.encode(), salt, 200_000)
    return base64.urlsafe_b64encode(raw)


# ───────────────────────── legacy Fernet (read + backups) ─────────────────────────
_file_fernets = {}


def file_fernet(secret: str | None = None) -> Fernet:
    secret = settings.FILE_ENCRYPTION_KEY if secret is None else secret
    if secret not in _file_fernets:
        if secret:
            try:
                _file_fernets[secret] = Fernet(secret.encode())
            except ValueError:
                _file_fernets[secret] = Fernet(_derive(secret, b"dqd-files"))
        else:
            _file_fernets[secret] = Fernet(_derive(settings.SECRET_KEY, b"dqd-files"))
    return _file_fernets[secret]


def backup_fernet(passphrase: str | None = None) -> Fernet:
    secret = passphrase or settings.BACKUP_PASSPHRASE or settings.SECRET_KEY
    return Fernet(_derive(secret, b"dqd-backup-v2"))


# ───────────────────────── key ring ─────────────────────────
@lru_cache(maxsize=16)
def _aes_key(secret: str) -> bytes:
    """32-byte AES key. A proper key (Fernet / 32 random bytes, base64) goes through HKDF; anything else is
    treated as a passphrase and stretched with PBKDF2 first."""
    material = secret or settings.SECRET_KEY
    try:
        raw = base64.urlsafe_b64decode(material.encode())
        if len(raw) < 32:
            raise ValueError
    except (ValueError, TypeError):
        raw = hashlib.pbkdf2_hmac("sha256", material.encode(), b"dqd-files-aesgcm", 200_000)
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=b"dqd-files-aesgcm-v1", info=b"file-encryption").derive(raw)


def _key_id(key: bytes) -> bytes:
    return hmac.new(key, b"dqd-key-id", hashlib.sha256).digest()[:4]


def _secrets():
    old = [x.strip() for x in str(getattr(settings, "FILE_ENCRYPTION_KEYS_OLD", "") or "").split(",") if x.strip()]
    return [settings.FILE_ENCRYPTION_KEY or ""] + old


def current_key():
    key = _aes_key(settings.FILE_ENCRYPTION_KEY or "")
    return _key_id(key), key


def key_for(key_id: bytes) -> bytes:
    for s in _secrets():
        k = _aes_key(s)
        if _key_id(k) == key_id:
            return k
    raise InvalidToken("No configured key matches this file (rotated away?).")


# ───────────────────────── DQE1 envelope ─────────────────────────
MAGIC = b"DQE1"
FIXED = struct.Struct(">4sBB4sIQI7s")  # 33 bytes
ALGO_NONE, ALGO_ZSTD, ALGO_ZLIB = 0, 1, 2
COMPRESSED = 0x8000_0000
TAG = 16
CHUNK = 64 * 1024
# Already-compressed formats: compressing them again wastes CPU for nothing.
INCOMPRESSIBLE = ("image/", "video/", "audio/", "application/zip", "application/gzip", "application/x-7z",
                  "application/vnd.openxmlformats", "application/x-rar", "application/zstd")


class Envelope:
    """Parsed header of a DQE1 blob."""

    __slots__ = ("algo", "key_id", "chunk_size", "plain_size", "n", "prefix", "lengths", "flags", "header", "offsets")

    def __init__(self, header: bytes):
        magic, version, self.algo, self.key_id, self.chunk_size, self.plain_size, self.n, self.prefix = FIXED.unpack_from(header)
        if magic != MAGIC or version != 1:
            raise InvalidToken("Not a DQE1 envelope.")
        if self.chunk_size <= 0 or self.n > 1_000_000:
            raise InvalidToken("Corrupt header.")
        need = FIXED.size + 4 * self.n
        if len(header) < need:
            raise InvalidToken("Truncated header.")
        self.header = bytes(header[:need])
        raw = struct.unpack_from(f">{self.n}I", header, FIXED.size)
        self.lengths = [x & ~COMPRESSED for x in raw]
        self.flags = [bool(x & COMPRESSED) for x in raw]
        self.offsets, pos = [], need
        for ln in self.lengths:
            self.offsets.append(pos)
            pos += ln

    @property
    def stored_size(self):
        return len(self.header) + sum(self.lengths)

    def chunks_for(self, start: int, end: int):
        """Chunk indexes covering plaintext bytes [start, end] (inclusive)."""
        if self.plain_size == 0:
            return range(0, 0)
        return range(start // self.chunk_size, min(end // self.chunk_size, self.n - 1) + 1)


def header_length(prefix: bytes) -> int:
    """Total header size, given at least the first 33 bytes."""
    return FIXED.size + 4 * FIXED.unpack_from(prefix)[6]


def _nonce(prefix: bytes, i: int, last: bool) -> bytes:
    return prefix + struct.pack(">IB", i, 1 if last else 0)


def _aad(header: bytes, file_id) -> bytes:
    return header + str(file_id or "").encode()


def _compress(data: bytes, algo: int) -> bytes:
    if algo == ALGO_ZSTD:
        return _zstd.ZstdCompressor(level=6).compress(data)
    return zlib.compress(data, 6)


def _decompress(data: bytes, algo: int, limit: int) -> bytes:
    if algo == ALGO_ZSTD:
        if _zstd is None:
            raise InvalidToken("This file is zstd-compressed but the zstandard package isn't installed.")
        return _zstd.ZstdDecompressor().decompress(data, max_output_size=limit)
    d = zlib.decompressobj()
    out = d.decompress(data, limit)
    if d.unconsumed_tail:
        raise InvalidToken("Chunk inflates past its declared size.")
    return out


def should_compress(content_type: str) -> bool:
    return not (content_type or "").startswith(INCOMPRESSIBLE)


def seal(plain: bytes, file_id, compress=True, chunk_size=CHUNK) -> bytes:
    """Encrypt (and optionally compress) bytes into a DQE1 blob bound to file_id."""
    key_id, key = current_key()
    algo = (ALGO_ZSTD if _zstd else ALGO_ZLIB) if compress else ALGO_NONE
    pieces = [plain[i:i + chunk_size] for i in range(0, len(plain), chunk_size)] or [b""]
    bodies, flags = [], []
    for p in pieces:
        if algo != ALGO_NONE and len(p) > 256:
            c = _compress(p, algo)
            if len(c) < len(p) * 0.95:  # keep it only when it really helps
                bodies.append(c)
                flags.append(True)
                continue
        bodies.append(p)
        flags.append(False)
    prefix = os.urandom(7)
    index = b"".join(struct.pack(">I", (len(b) + TAG) | (COMPRESSED if f else 0)) for b, f in zip(bodies, flags))
    header = FIXED.pack(MAGIC, 1, algo, key_id, chunk_size, len(plain), len(pieces), prefix) + index
    aes, aad = AESGCM(key), _aad(header, file_id)
    out = [header]
    for i, b in enumerate(bodies):
        out.append(aes.encrypt(_nonce(prefix, i, i == len(bodies) - 1), b, aad))
    return b"".join(out)


def open_chunk(env: Envelope, i: int, stored: bytes, file_id, key: bytes | None = None) -> bytes:
    """Decrypt (and decompress) chunk i. `stored` is exactly that chunk's stored bytes."""
    key = key or key_for(env.key_id)
    try:
        body = AESGCM(key).decrypt(_nonce(env.prefix, i, i == env.n - 1), bytes(stored), _aad(env.header, file_id))
    except InvalidTag as exc:
        raise InvalidToken("File failed its integrity check (tampered or wrong key).") from exc
    if env.flags[i]:
        body = _decompress(body, env.algo, env.chunk_size)
    expect = env.chunk_size if i < env.n - 1 else env.plain_size - env.chunk_size * (env.n - 1)
    if len(body) != expect:
        raise InvalidToken("Chunk has the wrong length.")
    return body


def is_envelope(blob) -> bool:
    return bytes(blob[:4]) == MAGIC


def unseal(blob, file_id) -> bytes:
    """Whole-file decrypt of a DQE1 blob or a legacy Fernet token."""
    blob = bytes(blob)
    if not is_envelope(blob):
        return decrypt_legacy(blob)
    env = Envelope(blob)
    if env.stored_size != len(blob):
        raise InvalidToken("File is truncated or has trailing bytes.")
    key = key_for(env.key_id)
    return b"".join(open_chunk(env, i, blob[env.offsets[i]:env.offsets[i] + env.lengths[i]], file_id, key) for i in range(env.n))


def decrypt_legacy(token: bytes) -> bytes:
    last = None
    for s in _secrets():
        try:
            return file_fernet(s).decrypt(bytes(token))
        except InvalidToken as exc:
            last = exc
    raise last or InvalidToken()


# Backwards-compatible names (older code and data migrations).
def encrypt_file(data: bytes) -> bytes:
    return file_fernet().encrypt(data)


def decrypt_file(token: bytes) -> bytes:
    return decrypt_legacy(token)


__all__ = ["seal", "unseal", "open_chunk", "Envelope", "header_length", "is_envelope", "should_compress",
           "encrypt_file", "decrypt_file", "backup_fernet", "InvalidToken", "current_key"]
