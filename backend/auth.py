import hashlib
import hmac
import os
import secrets
import time
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import Boolean, Column, ForeignKey, Integer, String, Table, select
from sqlalchemy.exc import IntegrityError
from starlette.concurrency import run_in_threadpool

from database import db, meta

router = APIRouter(prefix="/api")
users = Table("users", meta, Column("id", Integer, primary_key=True),
              Column("name", String, nullable=False), Column("username", String, unique=True),
              Column("password_hash", String, nullable=False),
              Column("admin", Boolean, default=False), Column("active", Boolean, default=True))
sessions = Table("sessions", meta, Column("digest", String, primary_key=True),
                 Column("user_id", ForeignKey("users.id")), Column("expires", Integer))
public = [users.c.id, users.c.name, users.c.username, users.c.admin, users.c.active]
TTL = 43200


def hashed(password, salt=None):
    salt = salt or secrets.token_hex(16)
    key = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 600000)
    return salt + ":" + key.hex()


async def seed_admin(conn):
    if await conn.scalar(select(users.c.id).where(users.c.admin.is_(True))):
        return
    password = os.getenv("ADMIN_PASSWORD")
    if not password:
        path = Path(__file__).resolve().parents[1] / ".env.admin"
        password = secrets.token_urlsafe(18)
        with path.open("x", encoding="utf8") as f:
            f.write(password + "\n")
    if len(password) < 10:
        raise ValueError("ADMIN_PASSWORD must have at least 10 characters")
    await conn.execute(users.insert().values(name="Main Admin", username="admin",
                       admin=True, password_hash=hashed(password)))


def digest(request):
    return hashlib.sha256(request.cookies.get("kn_session", "").encode()).hexdigest()


async def current(request: Request):
    async with db.connect() as conn:
        row = (await conn.execute(select(*public).join(sessions).where(
            sessions.c.digest == digest(request), sessions.c.expires > int(time.time()),
            users.c.active.is_(True)))).mappings().first()
    if not row:
        raise HTTPException(401, "Please sign in")
    return dict(row)


async def admin(user=Depends(current)):
    if not user["admin"]:
        raise HTTPException(403, "Main admin only")


class Login(BaseModel):
    username: str = Field(pattern=r"^[a-zA-Z0-9_.-]{3,48}$")
    password: SecretStr = Field(max_length=256)


class Account(Login):
    name: str = Field(min_length=1, max_length=80)
    active: bool = True


@router.post("/login")
async def login(body: Login, request: Request, response: Response):
    async with db.begin() as conn:
        row = (await conn.execute(select(users).where(
            users.c.username == body.username.lower()))).mappings().first()
        stored = row.password_hash if row else "00"*16 + ":"
        check = await run_in_threadpool(hashed, body.password.get_secret_value(), stored.split(":")[0])
        if not hmac.compare_digest(check, stored) or not row or not row.active:
            raise HTTPException(401, "Invalid username or password")
        token = secrets.token_urlsafe(32)
        await conn.execute(sessions.delete().where(
            (sessions.c.expires <= int(time.time())) | (sessions.c.digest == digest(request))))
        await conn.execute(sessions.insert().values(digest=hashlib.sha256(token.encode()).hexdigest(),
                           user_id=row.id, expires=int(time.time()) + TTL))
        response.set_cookie("kn_session", token, httponly=True, samesite="strict",
                            secure=os.getenv("COOKIE_SECURE") == "1", max_age=TTL, path="/api")
        return {c.name: row[c.name] for c in public}


@router.post("/logout")
async def logout(request: Request, response: Response):
    async with db.begin() as conn:
        await conn.execute(sessions.delete().where(sessions.c.digest == digest(request)))
    response.delete_cookie("kn_session", path="/api")


@router.get("/me")
async def me(user=Depends(current)):
    return user


@router.get("/users", dependencies=[Depends(admin)])
async def accounts():
    async with db.connect() as conn:
        return [dict(r) for r in (await conn.execute(select(*public).order_by(users.c.id))).mappings()]


@router.post("/users", dependencies=[Depends(admin)])
@router.put("/users/{key}", dependencies=[Depends(admin)])
async def manage(body: Account, key: int | None = None):
    values = dict(name=body.name.strip(), username=body.username.lower(), active=body.active)
    password = body.password.get_secret_value()
    if not values["name"] or ((password or key is None) and len(password) < 10):
        raise HTTPException(422, "Enter a name and at least 10 password characters")
    if password:
        values["password_hash"] = await run_in_threadpool(hashed, password)
    try:
        async with db.begin() as conn:
            if key is None:
                await conn.execute(users.insert().values(**values))
            else:
                if await conn.scalar(select(users.c.admin).where(users.c.id == key)):
                    values.update(active=True, username="admin")
                result = await conn.execute(users.update().where(users.c.id == key).values(**values))
                if not result.rowcount:
                    raise HTTPException(404, "User missing")
                if password or not body.active:
                    await conn.execute(sessions.delete().where(sessions.c.user_id == key))
    except IntegrityError:
        raise HTTPException(409, "Username already taken")
