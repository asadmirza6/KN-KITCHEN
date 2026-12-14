import os
import ssl
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import MetaData
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
url = make_url(os.getenv("DATABASE_URL") or "sqlite+aiosqlite:///kitchen.db")
connect_args = {}
if url.drivername.startswith("postgres"):
    url = url.set(drivername="postgresql+asyncpg").difference_update_query(
        ["sslmode", "channel_binding", "ssl"]
    )
    connect_args["ssl"] = ssl.create_default_context()
db = create_async_engine(url, pool_pre_ping=True, connect_args=connect_args)
meta = MetaData()
