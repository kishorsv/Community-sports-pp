import asyncio
from collections import defaultdict
from datetime import datetime, timezone
import json
from typing import Any, Dict, Optional, Set
from fastapi import WebSocket

from app.core.config import get_settings

settings = get_settings()


class RealtimeManager:
    """Manages WebSocket connections, channel subscriptions, and optional Redis Pub/Sub fan-out."""

    def __init__(self):
        self.channels: Dict[str, Set[WebSocket]] = defaultdict(set)
        self.ws_meta: Dict[WebSocket, Dict[str, Any]] = {}
        self.loop: Optional[asyncio.AbstractEventLoop] = None
        self.redis_pub = None
        self.redis_task: Optional[asyncio.Task] = None

    async def startup(self):
        self.loop = asyncio.get_running_loop()
        if settings.REDIS_URL:
            try:
                import redis.asyncio as aioredis

                self.redis_pub = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
                pubsub = self.redis_pub.pubsub()
                await pubsub.subscribe("playora:events")
                self.redis_task = asyncio.create_task(self._redis_listener(pubsub))
            except Exception:
                self.redis_pub = None

    async def shutdown(self):
        if self.redis_task:
            self.redis_task.cancel()
        if self.redis_pub:
            await self.redis_pub.close()

    async def _redis_listener(self, pubsub):
        async for message in pubsub.listen():
            if message.get("type") == "message":
                try:
                    envelope = json.loads(message["data"])
                    await self._deliver_local(envelope["channels"], envelope["event"])
                except Exception:
                    pass

    async def connect(self, websocket: WebSocket, user_id: int, role: str):
        await websocket.accept()
        self.ws_meta[websocket] = {"user_id": user_id, "role": role, "channels": set()}
        self.subscribe(websocket, "global")
        self.subscribe(websocket, f"user:{user_id}")
        if role == "admin":
            self.subscribe(websocket, "admin:analytics")

    def disconnect(self, websocket: WebSocket):
        meta = self.ws_meta.pop(websocket, None)
        if meta:
            for ch in list(meta["channels"]):
                self.channels[ch].discard(websocket)
                if not self.channels[ch]:
                    self.channels.pop(ch, None)

    def subscribe(self, websocket: WebSocket, channel: str) -> bool:
        meta = self.ws_meta.get(websocket)
        if not meta:
            return False
        # Enforce channel permissions
        if channel == "admin:analytics" and meta["role"] != "admin":
            return False
        if channel.startswith("user:") and channel != f"user:{meta['user_id']}" and meta["role"] != "admin":
            return False
        self.channels[channel].add(websocket)
        meta["channels"].add(channel)
        return True

    def unsubscribe(self, websocket: WebSocket, channel: str):
        meta = self.ws_meta.get(websocket)
        if meta:
            meta["channels"].discard(channel)
        self.channels[channel].discard(websocket)

    async def _deliver_local(self, target_channels: list[str], event: dict):
        sent_sockets: Set[WebSocket] = set()
        dead_sockets: Set[WebSocket] = set()
        payload_text = json.dumps(event, default=str)

        for ch in target_channels:
            for ws in list(self.channels.get(ch, set())):
                if ws in sent_sockets:
                    continue
                sent_sockets.add(ws)
                try:
                    await ws.send_text(payload_text)
                except Exception:
                    dead_sockets.add(ws)

        for ws in dead_sockets:
            self.disconnect(ws)

    async def broadcast(self, event_type: str, channels: list[str], data: dict):
        event = {
            "type": event_type,
            "data": data,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        if self.redis_pub:
            try:
                await self.redis_pub.publish("playora:events", json.dumps({"channels": channels, "event": event}, default=str))
                return
            except Exception:
                pass
        await self._deliver_local(channels, event)

    def publish_sync(self, event_type: str, channels: list[str], data: dict, db=None, actor_id: int | None = None):
        """Called from synchronous FastAPI routes to persist EventLog and push over WebSockets."""
        if db is not None:
            try:
                from app.models import EventLog

                db.add(
                    EventLog(
                        event_type=event_type,
                        actor_id=actor_id,
                        channel=",".join(channels),
                        payload=data,
                    )
                )
            except Exception:
                pass

        if self.loop and self.loop.is_running():
            asyncio.run_coroutine_threadsafe(self.broadcast(event_type, channels, data), self.loop)


realtime_manager = RealtimeManager()
