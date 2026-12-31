"""Django's Redis cache with one set of connections per process.

Behind ASGI every request gets its own cache object, and Django keeps the Redis connections on that object: each request
would open (and throw away) a new connection to Redis, and make a new client object for every single command. Here all of
them share one client. redis-py clients and pools are safe to share between threads and start fresh after a fork.
"""
from django.core.cache.backends.redis import RedisCache, RedisCacheClient

_SHARED = {}  # (servers, options) -> (connection pools, clients)


class SharedRedisCacheClient(RedisCacheClient):
    def __init__(self, servers, **options):
        super().__init__(servers, **options)
        self._pools, self._clients = _SHARED.setdefault((tuple(servers), repr(sorted(options.items()))), ({}, {}))

    def get_client(self, key=None, *, write=False):
        pool = self._get_connection_pool(write)
        client = self._clients.get(id(pool))
        if client is None:
            client = self._clients[id(pool)] = self._client(connection_pool=pool)
        return client


class SharedRedisCache(RedisCache):
    def __init__(self, server, params):
        super().__init__(server, params)
        self._class = SharedRedisCacheClient
