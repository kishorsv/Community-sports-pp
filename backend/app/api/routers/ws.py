import json
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, status

from app.core.database import SessionLocal
from app.core.realtime import realtime_manager
from app.core.security import decode_access_token
from app.models import User

router = APIRouter(tags=["WebSockets"])


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    token = websocket.query_params.get("token")
    if not token:
        auth_header = websocket.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            token = auth_header[7:].strip()

    if not token:
        await websocket.close(code=4001, reason="Authentication token required")
        return

    try:
        payload = decode_access_token(token)
        user_id = int(payload["sub"])
    except Exception:
        await websocket.close(code=4001, reason="Invalid or expired token")
        return

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user or not user.is_active or user.is_suspended:
            await websocket.close(code=4003, reason="User account inactive or suspended")
            return
        role_name = user.role.name if user.role else "player"
    finally:
        db.close()

    await realtime_manager.connect(websocket, user_id=user_id, role=role_name)
    await websocket.send_text(
        json.dumps({"type": "connection.ready", "data": {"user_id": user_id, "role": role_name}})
    )

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except Exception:
                continue

            action = msg.get("action")
            channel = msg.get("channel")
            if action == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))
            elif action == "subscribe" and isinstance(channel, str):
                ok = realtime_manager.subscribe(websocket, channel)
                await websocket.send_text(json.dumps({"type": "subscribed", "channel": channel, "ok": ok}))
            elif action == "unsubscribe" and isinstance(channel, str):
                realtime_manager.unsubscribe(websocket, channel)
                await websocket.send_text(json.dumps({"type": "unsubscribed", "channel": channel}))
    except WebSocketDisconnect:
        realtime_manager.disconnect(websocket)
    except Exception:
        realtime_manager.disconnect(websocket)
